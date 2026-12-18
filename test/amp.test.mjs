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
const tones = readFileSync(new URL('../src/tones.js', import.meta.url), 'utf8');
const { initialTone, toneParameters, ampVoices, matchedCab, pedalKeys, factoryTones, pedalGroups, cabinets } =
  new Script(
    tones + '\n({ initialTone, toneParameters, ampVoices, matchedCab, pedalKeys, factoryTones, pedalGroups, cabinets })'
  ).runInNewContext();
const settings = (values) => toneParameters({ ...initialTone, ...values });
const dry = settings({});
const wet = settings({ model: 2, wah: 80, grunge: 40, flanger: 70, tremolo: 30, delay: 60, time: 50, hall: 42 });

function amp(settings, sampleRate = 48000, impulse = undefined, neural = undefined) {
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
  return new Processor({ processorOptions: { module, settings, impulse, neural } });
}

function stereo(processor, input, size = 128, length = input.length) {
  const channels = [new Float32Array(length), new Float32Array(length)];
  for (let start = 0; start < length; start += size) {
    const end = start + size;
    const block = channels.map((channel) => channel.subarray(start, end));
    const source = input ? [input.subarray(start, end)] : [];
    assert.equal(processor.process([source], [block]), true);
  }
  return channels;
}
const render = (processor, input, size) => stereo(processor, input, size)[0];

const riff = Float32Array.from({ length: 8192 }, (_, i) => 0.15 * Math.sin(i * 0.046) + 0.08 * Math.sin(i * 0.11));

const cabinetFiles = JSON.parse(page.match(/^const cabinetFiles = (.+);$/m)[1]);
const cabinetCode = ['ir', 'captures']
  .map((name) => readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8'))
  .join('\n');
const { prepareImpulse, measuredCabs, sendTone } = new Script(
  cabinetCode + '\n({prepareImpulse, measuredCabs, sendTone})'
).runInNewContext({ atob, btoa, cabinetFiles, $: () => ({}) });

test('Every measured cabinet reproduces the selected recording in the offline worklet', () => {
  const ids = Array.from(measuredCabs).flatMap((bank) => Array.from(bank.captures, ([id]) => id));
  assert.deepEqual(ids.sort(), Object.keys(cabinetFiles).sort());
  assert.equal(new Set(Object.values(cabinetFiles)).size, ids.length);
  for (const id of ids) {
    const packed = readFileSync(new URL('../src/assets/cabinets/' + id + '.pcm', import.meta.url), 'base64');
    assert.equal(cabinetFiles[id], packed);
    const kernel = prepareImpulse(packed, 48000);
    const input = new Float32Array(kernel.length + 128);
    input[0] = 0.1;
    for (const channel of stereo(amp(settings({ cab: 1 }), 48000, kernel), input, 177)) {
      assert.ok(
        channel.every((x, i) => Math.abs(x - 0.1 * (kernel[i] ?? 0)) < 1e-6),
        id
      );
    }
  }
});

test('Cabinet changes keep both paths independent, clear on reset and restore dry playback', () => {
  const rate = 44100;
  const signal = settings({ cab: 1 });
  const taps = prepareImpulse(cabinetFiles['emerald-1'], rate);
  const next = prepareImpulse(cabinetFiles['mesa-edge-1'], rate);
  const live = amp(signal, rate, taps);
  const loop = amp(signal, rate, taps);
  const messages = [];
  for (const p of [live, loop]) {
    p.port.postMessage = (data) => {
      messages.push(data);
      p.port.onmessage({ data });
    };
    render(p, riff);
  }
  sendTone(live, signal, next);
  sendTone(live, signal, next);
  assert.equal(messages[0].impulse, next);
  assert.equal(messages[1], signal);
  sendTone(loop, dry, null);
  assert.deepEqual(render(loop, riff).subarray(600), riff.subarray(600));
  assert.notDeepEqual(render(live, riff), riff);
  live.port.onmessage({ data: 'reset' });
  assert.ok(render(live, new Float32Array(4096)).every((x) => x === 0));
  assert.deepEqual(render(live, riff, 61), render(amp(signal, rate, next), riff));
});

test('Saved tones retain built-in and custom IRs alongside older modelled cabinets', () => {
  const entries = [
    { name: 'Model', values: { ...initialTone, cab: 3 } },
    { name: 'Studio', values: { ...initialTone, cab: 1, ir: 'brutal-1' } },
    { name: 'My cab', values: { ...initialTone, cab: 1, ir: { name: 'Test', data: cabinetFiles['emerald-4'] } } }
  ];
  const read = new Script(tones + '\n' + cabinetCode + '\nreadTones').runInNewContext({
    atob,
    btoa,
    cabinetFiles,
    $: () => ({}),
    localStorage: { getItem: () => JSON.stringify(entries) }
  });
  assert.equal(JSON.stringify(read()), JSON.stringify(entries));
  for (const invalid of ['unknown', {}, { name: 'Silent', data: 'AAAA' }, { name: 'Malformed', data: '!!!!' }]) {
    entries[2].values.ir = invalid;
    assert.throws(read, /Invalid tone library/);
  }
});

test('All amp models have distinct responses and a matching speaker cabinet', () => {
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  assert.deepEqual(stereo(amp(dry), riff), [riff, riff]);
  const sounds = [riff];
  for (let model = 1; model < ampVoices.length; model++) {
    const samples = render(amp(settings({ model })), riff);
    assert.ok(samples.every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
    assert.deepEqual(samples, render(amp(settings({ model, cab: matchedCab[model] })), riff));
    for (const other of sounds) {
      const difference = samples.reduce((sum, x, i) => sum + Math.abs(x - other[i]), 0) / samples.length;
      assert.ok(difference > 0.002, ampVoices[model]);
    }
    sounds.push(samples);
  }
  const boxes = cabinets.slice(1).map((_, i) => render(amp(settings({ model: 2, cab: i + 1 })), riff));
  boxes.forEach((box, i) => boxes.slice(0, i).forEach((other) => assert.notDeepEqual(box, other)));
});

test('Each pedal affects its own signal and all presets have finite stereo output', () => {
  const impulse = new Float32Array(24000);
  impulse.set(riff);
  for (const key of pedalKeys) {
    const input = key === 'gate' ? impulse.map((x) => x / 500) : impulse;
    const [left, right] = stereo(amp(settings({ [key]: 80 })), input);
    assert.ok(
      left.some((x, i) => Math.abs(input[i] - x) > 0.0001),
      key
    );
    if (['delay', 'room', 'hall'].includes(key)) {
      assert.ok(
        right.some((x, i) => Math.abs(left[i] - x) > 0.0001),
        key
      );
    }
  }
  for (const { name, values } of factoryTones) {
    const parameters = toneParameters(values);
    assert.equal(parameters.length, 28);
    assert.ok(parameters.every(Number.isFinite), name);
    for (const channel of stereo(amp(parameters), impulse)) {
      assert.ok(channel.every((x) => Math.abs(x) < 1) && channel.some((x) => Math.abs(x) > 0.01), name);
    }
  }
});

test('The stereo delay alternates after input stops and channel reset discards the tail', () => {
  const processor = amp(settings({ delay: 100, feedback: 80, time: 250 }));
  render(processor, Float32Array.of(1));
  const [left, right] = stereo(processor, null, 128, 24000);
  assert.ok(left[11999] > 0.01 && right[11999] === 0);
  assert.ok(right[23999] > 0.01);
  processor.port.onmessage({ data: 'reset' });
  for (const channel of stereo(processor, new Float32Array(32000))) {
    assert.ok(channel.every((x) => x === 0));
  }
});

test('The offline tone menu and pedal names are translated in every language', () => {
  const messages = JSON.parse(page.match(/^const messages = (.+);$/m)[1]);
  const labels = [
    ...ampVoices,
    ...cabinets.slice(0, 2),
    ...factoryTones.map((t) => t.name),
    ...pedalGroups.flatMap(([group, pedals]) => [group, ...Object.values(pedals)])
  ];
  for (const label of labels) {
    assert.equal(Object.keys(messages[label] ?? {}).length, 6, label);
  }
});

test('Saved tones round-trip every sound control and reject incomplete entries', () => {
  let data = null;
  const readTones = new Script(tones + '\nreadTones').runInNewContext({
    localStorage: { getItem: () => data }
  });
  assert.equal(readTones().length, 0);
  const values = { ...initialTone, model: 8, cab: 3, delay: 58, time: 570, feedback: 70, phaserRate: 1.2 };
  data = JSON.stringify([{ name: 'Lead', values }]);
  const [tone] = readTones();
  assert.equal(tone.name, 'Lead');
  assert.deepEqual(toneParameters(tone.values), toneParameters(values));
  for (const change of [{ cab: 99 }, { model: -1 }, { time: '500' }, { bass: null }, { chorusRate: undefined }]) {
    data = JSON.stringify([{ name: 'Lead', values: { ...values, ...change } }]);
    assert.throws(readTones, /Invalid tone library/);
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
  for (let i = 0; i < 90; i++) {
    assert.equal(processor.process([[]], [[new Float32Array(128)]]), true);
  }
  assert.deepEqual(render(processor, riff), riff);
  processor.port.onmessage({ data: null });
  assert.equal(processor.process([[]], [[new Float32Array(128)]]), false);
});

const neuralFiles = JSON.parse(page.match(/^const neuralFiles = (.+);$/m)[1]);
const namLayers = JSON.parse(page.match(/^const namLayers = (.+);$/m)[1]);
const neuralSource = readFileSync(new URL('../src/nam.js', import.meta.url), 'utf8');
const neuralApi = new Script(
  neuralSource +
    '\n' +
    tones +
    '\n({neuralProfiles,neuralModel,validNeural,liteCapture,importCapture,toneParameters,readTones})'
);
let savedNeural;
const neural = neuralApi.runInNewContext({
  neuralFiles,
  namLayers,
  atob,
  btoa,
  localStorage: { getItem: () => JSON.stringify(savedNeural) }
});
const readCapture = (id) => JSON.parse(readFileSync(new URL('../src/assets/neural/' + id + '.nam', import.meta.url)));
const captureSettings = (id, values = {}) =>
  neural.toneParameters({ ...initialTone, gain: 50, treble: 50, model: 10, neural: id, ...values });

// NeuralAmpModelerCore 98e6836298529c130241c3a54fc990a2c841f3ec, NAM_SAMPLE_FLOAT,
// prewarmed at 48 kHz with 128-frame blocks. The fixture stores raw output at
// the following indices. The first sample measures the model's idle offset.
test('All bundled captures reproduce the official NAM reference at unity trim', () => {
  const reference = JSON.parse(readFileSync(new URL('./fixtures/nam-reference.json', import.meta.url)));
  assert.deepEqual(Object.keys(neuralFiles).sort(), Object.keys(reference).sort());
  assert.deepEqual(Object.keys(neural.neuralProfiles).sort(), Object.keys(reference).sort());
  const input = Float32Array.from({ length: 24576 }, (_, i) => {
    if (i === 512) {
      return 0.28;
    }
    if (i < 1024 || i >= 22000) {
      return 0;
    }
    return (0.045 + (0.22 * (i % 6200)) / 6200) * (Math.sin(i * 0.053) + 0.36 * Math.cos(i * 0.127));
  });
  const indices = [
    0,
    511,
    512,
    513,
    515,
    517,
    519,
    523,
    531,
    547,
    596,
    620,
    800,
    1000,
    1023,
    1024,
    ...Array.from({ length: 98 }, (_, i) => 1025 + i * 242),
    24575
  ];
  for (const [id, samples] of Object.entries(reference)) {
    const file = readCapture(id);
    const model = neural.neuralModel(id);
    assert.equal(neural.liteCapture(file), file);
    assert.deepEqual([...model.weights], file.weights.map(Math.fround));
    const processor = amp(captureSettings(id, { cab: 1 }), 48000, undefined, { ...model, input: 1, output: 1 });
    const [left, right] = stereo(processor, input, 317);
    assert.deepEqual(left, right);
    assert.equal(indices.length, samples.length);
    const error = Math.max(...indices.map((index, i) => Math.abs(left[index] - (samples[i] - samples[0]))));
    assert.ok(error < 0.00001, id + ' peak error ' + error);
  }
});

test('NAM import chooses the compatible submodel and rejects invalid architectures, rates, and weights', () => {
  const model = readCapture('jvm');
  const container = {
    version: '0.7.0',
    architecture: 'SlimmableContainer',
    sample_rate: 48000,
    config: { submodels: [{ model: { ...model, architecture: 'LSTM' } }, { model }] }
  };
  assert.equal(neural.liteCapture(container), model);
  const wrong = structuredClone(model);
  wrong.config.layers[0].dilations[1] = 7;
  for (const file of [
    null,
    {},
    wrong,
    { ...container, sample_rate: 96000 },
    { ...model, version: '0.6.0' },
    { ...model, sample_rate: 44100 },
    { ...model, architecture: 'Linear' },
    ...[
      [],
      [Infinity],
      [17],
      Array(1871).fill(0),
      model.weights.with(1, Infinity),
      model.weights.with(1, 17),
      model.weights.with(-1, 0)
    ].map((weights) => ({ ...model, weights }))
  ]) {
    assert.equal(neural.liteCapture(file), null);
  }
  const unknown = structuredClone(model);
  unknown.weights[0] *= 0.99;
  const custom = neural.importCapture(unknown, unknown, 'User.nam', module);
  assert.equal(custom.name, 'User');
  assert.equal(custom.cab, 1);
  assert.ok(neural.validNeural(custom));
  assert.ok(neural.neuralModel(custom).weights[0] === Math.fround(unknown.weights[0]));
  savedNeural = [{ name: 'Local', values: { ...initialTone, model: 10, neural: custom } }];
  assert.equal(JSON.stringify(neural.readTones()), JSON.stringify(savedNeural));
  for (const invalid of ['missing', null, { ...custom, data: 'abc' }, { ...custom, output: 1024 }]) {
    savedNeural[0].values.neural = invalid;
    assert.throws(neural.readTones, /Invalid tone library/);
  }
});

test('Matched cabinets, model switches, bypass, and resets keep both processors independent', () => {
  assert.equal(captureSettings('ampete-rig')[7], 1);
  assert.equal(captureSettings('ampete')[7], 5);
  for (const rate of [44100, 48000, 96000]) {
    const a = amp(captureSettings('supro'), rate, undefined, neural.neuralModel('supro'));
    const b = amp(captureSettings('ampete-rig'), rate, undefined, neural.neuralModel('ampete-rig'));
    const base = render(a, riff);
    const other = render(b, riff);
    assert.notDeepEqual(other, base);
    assert.ok(base.every((x) => Math.abs(x) <= 1) && base.some((x) => Math.abs(x) > 0.01));
    a.port.onmessage({ data: { settings: captureSettings('recto'), neural: neural.neuralModel('recto') } });
    assert.notDeepEqual(render(a, riff), base);
    a.port.onmessage({ data: { settings: dry, neural: null } });
    assert.deepEqual(render(a, riff).subarray(1200), riff.subarray(1200));
    b.port.onmessage({ data: 'reset' });
    assert.deepEqual(render(b, riff, 97), other);
  }
});
