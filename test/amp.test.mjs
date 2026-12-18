import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';

// Use the actual worklet and WASM embedded in the offline download.
const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const asset = (name) => {
  const value = page.match(new RegExp(`const ${name} = '([^']+)'`))[1];
  return Buffer.from(value.split(',').at(-1), 'base64');
};
const module = new WebAssembly.Module(asset('ampBytes'));
const worklet = new Script(asset('ampWorklet').toString());
const dry = [0, 0, 0, 0, 0, 0, 0];
const wet = [2, 0.4, 0.6, 0.8, 0.4, 0.7, 0.3];

function amp(settings, sampleRate = 48000) {
  let Processor;
  worklet.runInNewContext({
    sampleRate,
    AudioWorkletProcessor: class {
      port = { close() {} };
    },
    registerProcessor(name, type) {
      assert.equal(name, 'guitar-amp');
      Processor = type;
    }
  });
  return new Processor({ processorOptions: { module, settings } });
}

function render(processor, input, size = 128) {
  const output = new Float32Array(input.length);
  for (let start = 0; start < input.length; start += size) {
    const end = start + size;
    const block = output.subarray(start, end);
    assert.equal(processor.process([[input.subarray(start, end)]], [[block]]), true);
  }
  return output;
}

const riff = Float32Array.from({ length: 8192 }, (_, i) => 0.15 * Math.sin(i * 0.046) + 0.08 * Math.sin(i * 0.11));

test('The embedded amp keeps the original samples in Direct and changes the signal for every voice and pedal', () => {
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  assert.deepEqual(render(amp(dry), riff), riff);
  const sounds = [riff];
  for (const settings of [
    ...[1, 2, 3].map((model) => [model, 0.5, 0.5, 0, 0, 0, 0]),
    ...[3, 4, 5, 6].map((pedal) => dry.with(pedal, 0.8))
  ]) {
    const samples = render(amp(settings), riff);
    assert.ok(samples.every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
    for (const other of sounds) {
      const difference = samples.reduce((sum, x, i) => sum + Math.abs(x - other[i]), 0) / samples.length;
      assert.ok(difference > 0.005, settings.join(', '));
    }
    sounds.push(samples);
  }
});

test('Audio block size and interleaved playback leave the live guitar signal unchanged', () => {
  const live = amp(wet, 44100);
  const backing = amp(dry, 44100);
  const first = render(live, riff.subarray(0, 901), 75);
  assert.deepEqual(render(backing, riff), riff);
  const rest = render(live, riff.subarray(901), 2048);
  assert.deepEqual(new Float32Array([...first, ...rest]), render(amp(wet, 44100), riff));
});

test('Bypass settles to dry, idle processors stay usable, and disconnect releases the processor', () => {
  const processor = amp(wet);
  render(processor, riff);
  processor.port.onmessage({ data: dry });
  const output = render(processor, riff);
  assert.deepEqual(output.subarray(600), riff.subarray(600));
  for (let i = 0; i < 60; i++) {
    assert.equal(processor.process([[]], [[new Float32Array(128)]]), true);
  }
  assert.deepEqual(render(processor, riff), riff);
  processor.port.onmessage({ data: null });
  assert.equal(processor.process([[]], [[new Float32Array(128)]]), false);
});
