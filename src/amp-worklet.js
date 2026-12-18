// Each input has its own amplifier, envelope follower and delay line.
class GuitarAmp extends AudioWorkletProcessor {
  constructor({ processorOptions: { module, settings, impulse, routing, neural } }) {
    super();
    this.amp = new WebAssembly.Instance(module).exports;
    const audio = this.amp.init(sampleRate);
    const params = this.amp.params();
    const memory = this.amp.memory.buffer;
    this.left = new Float32Array(memory, audio, 1024);
    this.right = new Float32Array(memory, audio + this.left.byteLength, 1024);
    this.params = new Float32Array(memory, params, 28);
    this.impulse = new Float32Array(memory, this.amp.impulse(), 8192);
    this.route = new Uint8Array(memory, this.amp.route(), 20);
    this.weights = new Float32Array(memory, this.amp.neural(), 1871);
    this.configure(settings, impulse, routing, neural);
    this.tail = 0;
    this.port.onmessage = ({ data }) => {
      if (data === 'reset') {
        this.amp.reset();
        this.tail = 0;
      } else if (data?.settings) {
        this.configure(data.settings, data.impulse, data.routing, data.neural);
      } else if (data) {
        this.configure(data);
      } else {
        this.amp = null;
        this.port.close();
      }
    };
  }

  configure(settings, impulse, routing, neural) {
    if (neural !== undefined) {
      if (neural) {
        this.weights.set(neural.weights);
      }
      this.amp.set_neural(neural?.weights.length ?? 0, neural?.input ?? 1, neural?.output ?? 1);
    }
    if (impulse !== undefined) {
      if (impulse) {
        this.impulse.set(impulse);
      }
      this.amp.set_impulse(impulse?.length ?? 0);
    }
    this.params.set(settings);
    this.amp.configure();
    if (routing) {
      this.route.set(routing.subarray(0, 20));
      this.amp.set_route(routing[20] / 100);
    }
    const [slap, delay, room, hall] = settings.slice(18, 22);
    this.release = sampleRate * (delay || hall ? 14 : room ? 4 : slap || settings[0] === 10 ? 0.5 : 0.2);
  }

  process(inputs, outputs) {
    if (!this.amp) {
      return false;
    }
    const input = inputs[0][0];
    const left = outputs[0][0];
    const right = outputs[0][1];
    if (input) {
      this.tail = this.release;
    } else if (this.tail <= 0) {
      return true;
    } else {
      this.tail -= left.length;
    }

    // The render quantum can vary. Reuse the same block in WASM memory.
    const block = this.left;
    for (let start = 0; start < left.length; start += block.length) {
      const count = Math.min(block.length, left.length - start);
      for (let i = 0; i < count; i++) {
        block[i] = input ? input[start + i] : 0;
      }
      this.amp.process(count);
      for (let i = 0; i < count; i++) {
        left[start + i] = block[i];
        if (right) {
          right[start + i] = this.right[i];
        }
      }
    }
    if (this.tail <= 0) {
      this.amp.reset();
    }
    return true;
  }
}

registerProcessor('guitar-amp', GuitarAmp);
