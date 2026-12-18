// Each input has its own amplifier, envelope follower and delay line.
class GuitarAmp extends AudioWorkletProcessor {
  constructor({ processorOptions: { module, settings } }) {
    super();
    this.amp = new WebAssembly.Instance(module).exports;
    this.buffer = new Float32Array(this.amp.memory.buffer, this.amp.init(sampleRate), 1024);
    this.amp.configure(...settings);
    this.tail = 0;
    this.port.onmessage = ({ data }) => {
      if (data) {
        this.amp.configure(...data);
      } else {
        this.amp = null;
        this.port.close();
      }
    };
  }

  process(inputs, outputs) {
    if (!this.amp) {
      return false;
    }
    const input = inputs[0][0];
    const output = outputs[0][0];
    if (input) {
      this.tail = sampleRate * 0.15;
    } else if (this.tail <= 0) {
      return true;
    } else {
      this.tail -= output.length;
    }

    // The render quantum can vary. Reuse the same block in WASM memory.
    const block = this.buffer;
    for (let start = 0; start < output.length; start += block.length) {
      const count = Math.min(block.length, output.length - start);
      for (let i = 0; i < count; i++) {
        block[i] = input ? input[start + i] : 0;
      }
      this.amp.process(count);
      for (let i = 0; i < count; i++) {
        output[start + i] = block[i];
      }
    }
    return true;
  }
}

registerProcessor('guitar-amp', GuitarAmp);
