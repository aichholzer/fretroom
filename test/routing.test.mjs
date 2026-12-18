import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';

const read = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
let saved;
const {
  patchStages,
  standardRoute,
  validRoute,
  signalLanes,
  routeBytes,
  moveStage,
  patchLinks,
  patchJack,
  patchLayout,
  patchDrop,
  readTones,
  initialTone,
  toneParameters,
  sendTone
} = new Script(
  ['tones.js', 'routing.js', 'captures.js'].map(read).join('\n') +
    '\n({patchStages, standardRoute, validRoute,signalLanes,routeBytes,moveStage,patchLinks,patchJack,patchLayout,patchDrop,readTones,initialTone,toneParameters,sendTone})'
).runInNewContext({ $: () => ({}), localStorage: { getItem: () => JSON.stringify(saved) } });

const split = () => ({ ...standardRoute(), parallel: true });
test('Serial and parallel cables match the stage order and split points sent to WASM', () => {
  const standard = standardRoute();
  assert.deepEqual([...routeBytes(standard)], [...Array(17).keys(), 17, 17, 17, 50]);
  assert.deepEqual([...routeBytes(split())], [...Array(17).keys(), 5, 9, 13, 50]);
  for (const route of [standard, split()]) {
    for (const key of patchStages) {
      for (const { lane, slot } of patchLinks(route)) {
        const next = moveStage(route, key, lane, slot);
        assert.ok(validRoute(next));
        const cables = patchLinks(next);
        const path = signalLanes(next);
        const packed = routeBytes(next);
        assert.equal(cables.length, 17 + path.length);
        const ends = [...packed.slice(17, 20), 17];
        path.forEach((row, i) => {
          const ids = packed.slice(i ? ends[i - 1] : 0, ends[i]);
          const visible = cables.filter((c) => c.lane === i);
          assert.deepEqual(
            Array.from(ids, (id) => patchStages[id]),
            Array.from(visible.slice(1), (c) => c.from)
          );
          assert.deepEqual(
            Array.from(row),
            Array.from(visible.slice(0, -1), (c) => c.to)
          );
        });
      }
    }
  }
  assert.deepEqual([...routeBytes(standard)], [...Array(17).keys(), 17, 17, 17, 50]);
});

test('Repatching closes gaps, supports dry branches and cannot create feedback', () => {
  let route = split();
  for (const stage of [...route.lanes[1]]) {
    route = patchJack(route, stage, 'mixB');
  }
  assert.equal(route.lanes[1].length, 0);
  assert.ok(patchLinks(route).some((c) => c.from === 'splitA' && c.to === 'mixA'));
  route = patchJack(route, 'splitA', 'amp');
  assert.deepEqual([...route.lanes[1]], ['amp']);
  route = patchJack(route, 'amp', 'wah');
  assert.deepEqual([...route.lanes[1]], ['amp', 'wah']);
  assert.equal(patchJack(route, 'amp', 'amp'), route);
  assert.equal(patchJack(route, 'out', 'in'), route);
  assert.equal(patchJack(route, 'mix', 'split'), route);
  assert.equal(patchJack(route, 'unknown', 'wah'), route);
  assert.ok(validRoute(route));
});

test('Each pedal has an on-board drop target in both row directions and at narrow widths', () => {
  for (const width of [278, 365, 605, 825, 1060, 1200]) {
    for (const route of [standardRoute(), split(), { ...split(), lanes: [[], [], [...patchStages], []] }]) {
      const layout = patchLayout(route, width);
      for (const stage of patchStages) {
        const { x, y, lane } = layout.positions[stage];
        assert.ok(x > layout.size / 2 && x + layout.size / 2 < width);
        const drop = patchDrop(layout, stage, x, y);
        assert.equal(drop.lane, lane);
        assert.equal(moveStage(route, stage, drop.lane, drop.slot), route);
      }
      assert.equal(patchDrop(layout, 'amp', -4, 11), null);
    }
  }
});

test('Saved tones retain a parallel patch, blend and pedal order and reject broken routes', () => {
  const route = moveStage({ ...split(), blend: 72 }, 'grunge', 2, 1);
  saved = [
    { name: 'Original', values: initialTone },
    { name: 'Stereo', values: { ...initialTone, routing: route } }
  ];
  assert.equal(JSON.stringify(readTones()), JSON.stringify(saved));
  for (const changes of [
    { blend: 101 },
    { blend: -1 },
    { blend: null },
    { parallel: 1 },
    { lanes: [] },
    { lanes: [[], [], [], Array(17).fill('wah')] }
  ]) {
    saved[1].values.routing = { ...route, ...changes };
    assert.throws(readTones, /Invalid tone library/);
  }
});

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const bytes = (name) =>
  Buffer.from(
    page
      .match(new RegExp(`const ${name} = '([^']+)'`))[1]
      .split(',')
      .at(-1),
    'base64'
  );
const module = new WebAssembly.Module(bytes('ampBytes'));
let Processor;
new Script(bytes('ampWorklet').toString()).runInNewContext({
  sampleRate: 48000,
  AudioWorkletProcessor: class {
    port = {};
  },
  registerProcessor(name, cls) {
    Processor = cls;
  }
});
const guitar = Float32Array.from({ length: 8192 }, (_, i) => 0.11 * Math.sin(i * 0.049) + 0.07 * Math.sin(i * 0.02));
function makeAmp(tone, route) {
  const node = new Processor({
    processorOptions: { module, settings: toneParameters({ ...initialTone, ...tone }), routing: routeBytes(route) }
  });
  node.port.postMessage = (data) => node.port.onmessage({ data });
  return node;
}
function listen(node) {
  const output = new Float32Array(guitar.length);
  node.process([[guitar]], [[output, new Float32Array(guitar.length)]]);
  return output;
}

test('The embedded worklet processes the selected blend and accepts live cable moves', () => {
  const settings = { overdrive: 80, tremolo: 75 };
  const wave = (blend) => listen(makeAmp(settings, { ...split(), blend }));
  const a = wave(0),
    b = wave(100),
    both = wave(37);
  assert.deepEqual(a, listen(makeAmp({ overdrive: 80 }, standardRoute())));
  assert.deepEqual(b, listen(makeAmp({ tremolo: 75 }, standardRoute())));
  assert.ok(both.every((x, i) => Math.abs(x - (a[i] * 0.63 + b[i] * 0.37)) < 1e-6));
  const serial = standardRoute();
  const node = makeAmp(settings, serial);
  const before = listen(node);
  const after = moveStage(serial, 'tremolo', 0, 1);
  sendTone(node, toneParameters({ ...initialTone, ...settings }), null, after);
  const changed = listen(node);
  assert.ok(changed.slice(600).some((v, i) => Math.abs(v - before[i + 600]) > 0.02));
  node.port.onmessage({ data: 'reset' });
  assert.deepEqual(listen(node), listen(makeAmp(settings, after)));
  assert.notDeepEqual(before, listen(makeAmp(settings, after)));
});
