import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';

const read = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const pickingOrder = new Script(read('picking.js') + '\npickingOrder').runInNewContext();
const pluck = new Script(read('pluck.js') + '\npluck').runInNewContext();
const backing = new Script(read('backing.js') + '\nstartBacking');
const standard = [40, 45, 50, 55, 59, 64];
const C = [-1, 3, 2, 0, 1, 0];
const E = [0, 2, 2, 1, 0, 0];
const D = [-1, -1, 0, 2, 3, 2];
const step = (shape, beats, picking) => ({ shape, beats, picking });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' ≠ ' + expected);

// Run the page's scheduler and synthesiser with a controllable audio clock.
function play(steps, { style, order, bpm = 120, signature = '4/4', arpeggio = true, onCount, output, onEnd } = {}) {
  const notes = [];
  const clicks = [];
  const cues = [];
  const ringing = new Set();
  let tick;
  const context = {
    currentTime: 0,
    outputLatency: 0.013,
    destination: {},
    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect(node) {
          this.destination = node;
        }
      };
    },
    createOscillator() {
      return {
        frequency: {},
        connect(channel) {
          this.channel = channel;
        },
        start(time) {
          const bus = this.channel.destination;
          assert.equal(bus.destination, context.destination);
          clicks.push(time);
        },
        stop() {}
      };
    },
    createBuffer(channels, size, rate) {
      const samples = new Float32Array(size);
      return { duration: size / rate, getChannelData: () => samples };
    },
    createBufferSource() {
      return {
        connect(channel) {
          this.level = channel.gain.value;
          const bus = channel.destination;
          this.route = bus.destination;
        },
        start(time) {
          this.startAt = time;
          this.endAt = time + this.buffer.duration;
          notes.push(this);
          ringing.add(this);
        },
        stop(time) {
          this.endAt = time;
        }
      };
    }
  };
  const startBacking = backing.runInNewContext({
    pickingOrder,
    pluck(ctx, channel, pitch, time, index) {
      const source = pluck(ctx, channel, pitch, time, index);
      Object.assign(source.buffer, { string: 6 - index, pitch });
      return source;
    },
    setInterval(fn) {
      tick = fn;
      return 1;
    },
    clearInterval() {
      tick = null;
    }
  });
  const onBeat = (...beat) => cues.push(beat);
  const player = startBacking(
    context,
    steps,
    standard,
    bpm,
    signature,
    arpeggio,
    onBeat,
    style,
    order,
    onCount,
    output,
    onEnd
  );
  function advance(until, interval = 0.02) {
    while (context.currentTime < until) {
      context.currentTime = Math.min(until, context.currentTime + interval);
      for (const source of ringing) {
        if (source.endAt <= context.currentTime) {
          ringing.delete(source);
          source.onended();
        }
      }
      tick?.();
    }
  }
  return { player, cues, notes, clicks, advance, strings: () => notes.map((source) => source.buffer.string) };
}

test('A preview plays once and waits for the final rest before releasing its strings', () => {
  let ends = 0;
  const song = play([step(C, 1), step(D, 1, { style: 'custom', order: [4, 6] })], { onEnd: () => ends++ });
  song.advance(1.08);
  assert.equal(ends, 0);
  assert.deepEqual(song.strings(), [5, 4, 4]);
  assert.deepEqual(song.cues, [[0, 0, 0], [1, 0, 1]]);
  song.advance(1.1);
  assert.equal(ends, 1);
  near(song.notes.at(-1).endAt, 1.115);
  song.advance(3);
  assert.equal(ends, 1);
  assert.equal(song.notes.length, 3);
});

test('A delayed timer cannot skip past the end of a preview and queue a repeat', () => {
  let ends = 0;
  const song = play([step(E, 1)], { signature: '6/8', onEnd: () => ends++ });
  song.advance(0.8, 0.8);
  assert.equal(ends, 1);
  assert.deepEqual(song.strings(), [6]);
  assert.deepEqual(song.cues, [[0, 0, 0]]);
});

test('Stopping a preview during its last beat cancels the completion callback', () => {
  const song = play([step(C, 1)], { onEnd: () => assert.fail('Cancelled preview ended naturally') });
  song.advance(0.5);
  song.player.stop();
  song.advance(1);
  assert.deepEqual(song.strings(), [5, 4]);
});

test('Only guitar voices reach the amp during a counted loop, including cached plucks', () => {
  const output = {};
  const run = play([step(C, 2)], { output, onCount() {}, arpeggio: false });
  run.advance(3);
  assert.equal(run.clicks.length, 4);
  assert.ok(run.notes.length >= 10);
  assert.ok(run.notes.every((note) => note.route === output));
  run.player.stop();
});

test('Play along counts one bar in the selected meter and loops without a second count', () => {
  for (const signature of ['3/4', '4/4', '6/8']) {
    const [beats, unit] = signature.split('/').map(Number);
    const counts = [];
    const run = play([step(C, beats)], { signature, onCount: (n) => counts.push(n) });
    const bar = (beats * 2) / unit;
    run.advance(bar - 0.1);
    assert.deepEqual(
      counts,
      Array.from({ length: beats }, (_, i) => i + 1)
    );
    assert.deepEqual(run.cues, []);
    assert.deepEqual(run.notes, []);
    run.advance(2 * bar + 0.15);
    assert.equal(run.clicks.length, beats);
    run.clicks.forEach((time, i) => near(time, 0.08 + (i * 2) / unit));
    near(run.notes[0].startAt, 0.08 + bar);
    assert.deepEqual(run.cues[0], [0, 0, 0]);
    assert.deepEqual(run.cues[beats], [0, 0, 0]);
    assert.equal(counts.length, beats);
    run.player.stop();
  }
});

test('Stopping the count-in cancels later clicks and the first chord', () => {
  const counts = [];
  const run = play([step(C, 4)], { onCount: (n) => counts.push(n) });
  run.advance(0.2);
  run.player.stop();
  run.advance(4);
  assert.deepEqual(counts, [1]);
  assert.equal(run.clicks.length, 1);
  assert.deepEqual(run.notes, []);
  assert.deepEqual(run.cues, []);
});

test('Automatic patterns use sounding pitch and omit muted strings', () => {
  assert.deepEqual([...pickingOrder(C, standard)], [5, 4, 3, 2, 1, 2, 3, 4]);
  assert.deepEqual([...pickingOrder(D, standard, 'down')], [1, 2, 3, 4]);
  const crossed = [12, 0, -1, -1, -1, -1];
  assert.deepEqual([...pickingOrder(crossed, standard, 'up')], [5, 6]);
  assert.deepEqual([...pickingOrder(crossed, [28, 45, 50, 55, 59, 64], 'up')], [6, 5]);
});

test('Travis picking alternates bass strings and adapts to sparse shapes', () => {
  const travis = (shape) => [...pickingOrder(shape, standard, 'travis')];
  assert.deepEqual(travis(C), [5, 3, 4, 2, 5, 1, 4, 2]);
  assert.deepEqual(travis(E), [6, 3, 4, 2, 6, 1, 4, 2]);
  assert.deepEqual(travis(D), [4, 2, 3, 1, 4, 2, 3, 1]);
  assert.deepEqual(travis([0, -1, -1, 0, 0, -1]), [6, 2, 3, 2, 6, 2, 3, 2]);
  assert.deepEqual(travis([-1, 0, -1, -1, 0, -1]), [5, 2, 5, 2, 5, 2, 5, 2]);
  assert.deepEqual(travis([0, -1, -1, -1, -1, -1]), Array(8).fill(6));
  assert.deepEqual(travis(Array(6).fill(-1)), []);
});

test('Custom sequences preserve repeated picks, rests and beat callbacks', () => {
  const order = [6, 5, 5, 1];
  assert.deepEqual([...pickingOrder(C, standard, 'custom', order)], order);
  const song = play([step(C, 3), step(E, 1)], { style: 'custom', order });
  song.advance(1.9);
  assert.deepEqual(song.strings(), [5, 5, 1, 5, 6, 5]);
  [0.33, 0.58, 0.83, 1.33, 1.58, 1.83].forEach((t, i) => near(song.notes[i].startAt, t));
  near(song.notes[0].endAt, 0.595);
  assert.equal(song.notes[0].buffer, song.notes[1].buffer);
  assert.deepEqual(song.cues, [
    [0, 0, 0],
    [0, 1, 1],
    [0, 2, 2],
    [1, 0, 3]
  ]);
  song.player.stop();
});

test('Long steps repeat the pattern and every new step starts on its bass', () => {
  const song = play([step(C, 5), step(E, 1), step(D, 2)], { style: 'travis' });
  song.advance(3.9);
  assert.deepEqual(song.strings(), [5, 3, 4, 2, 5, 1, 4, 2, 5, 3, 6, 3, 4, 2, 3, 1]);
  song.notes.forEach((note, i) => near(note.startAt, 0.08 + i * 0.25));
  song.player.stop();
});

test('Live voicing edits keep the pulse, release the old chord and respect queued picks', () => {
  const song = play([step(C, 4)], { style: 'travis' });
  song.advance(0.22);
  song.player.setShape(0, D);
  song.advance(0.9);
  assert.deepEqual(song.strings(), [5, 3, 3, 1]);
  assert.deepEqual(
    song.notes.map((n) => n.buffer.pitch),
    [48, 55, 57, 66]
  );
  near(song.notes[0].endAt, 0.595);
  near(song.notes[1].endAt, 0.595);
  near(song.notes[2].startAt, 0.58);
  song.player.stop();
});

test('Changing tempo preserves rests, compound metre and the bar across a short loop', () => {
  const song = play([step(C, 5)], { style: 'custom', order: [6, 5, 4], bpm: 60, signature: '6/8' });
  song.advance(0.33);
  song.player.setTempo(120);
  song.advance(1.8);
  assert.deepEqual(song.strings(), [5, 4, 5, 5]);
  [0.455, 0.705, 1.205, 1.705].forEach((t, i) => near(song.notes[i].startAt, t));
  assert.deepEqual(
    song.cues.map((cue) => cue[2]),
    [0, 1, 2, 3, 4, 5, 0]
  );
  assert.ok(song.notes[3].level > song.notes[0].level);
  song.player.stop();
  song.advance(3);
  assert.equal(song.cues.length, 7);
});

test('Strums ignore picking style, play every voiced string and cancel pending strikes', () => {
  const song = play([step(C, 2)], { arpeggio: false, style: 'custom', order: [6] });
  song.advance(0.5);
  assert.deepEqual(song.strings(), [5, 4, 3, 2, 1, 5, 4, 3, 2, 1]);
  near(song.notes[5].startAt, 0.58);
  song.player.stop();
  near(song.notes[5].endAt, 0.515);
  song.advance(2);
  assert.deepEqual(song.cues, [[0, 0, 0]]);
});

test('Mixed rows share one eighth-note grid across metres and loop boundaries', () => {
  const rows = [
    step(C, 1),
    step(D, 2, { style: 'custom', order: [4, 2, 2, 6] }),
    step(C, 1, null),
    step(E, 1, { style: 'down' })
  ];
  for (const signature of ['2/2', '4/4', '6/8']) {
    const [meter, unit] = signature.split('/').map(Number);
    const parts = 8 / unit;
    const beat = parts * 0.25;
    const song = play(rows, { signature, arpeggio: false });
    song.advance(0.14 + 5 * beat);
    const strum = [5, 4, 3, 2, 1];
    const picks = [4, 2, 2, 6, 4, 2, 2, 6].slice(0, parts * 2).filter((s) => s !== 6);
    const down = [1, 2, 3, 4].slice(0, parts);
    assert.deepEqual(song.strings(), [...strum, ...picks, ...strum, ...down, ...strum]);
    song.notes.slice(0, 5).forEach((note) => near(note.endAt, 0.095 + beat));
    near(song.notes[5].startAt, 0.08 + beat);
    near(song.notes[5 + picks.length].startAt, 0.08 + 3 * beat);
    near(song.notes[5 + picks.length].level, unit === 8 ? 0.68 : 0.54);
    near(song.notes.at(-5).startAt, 0.08 + 5 * beat);
    const indices = [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 0],
      [3, 0],
      [0, 0]
    ];
    assert.deepEqual(
      song.cues,
      indices.map(([row, position], i) => [row, position, i % meter])
    );
    song.player.stop();
  }
});

test('Live edits retain the latest shape and pattern even when their audible notes coincide', () => {
  const song = play([step(E, 4)], { style: 'custom', order: [1] });
  song.advance(0.1);
  song.player.setShape(0, C);
  song.player.setPicking(0, { style: 'up' });
  song.advance(0.36);
  song.player.setPicking(0, { style: 'custom', order: [5, 4, 3, 2, 1] });
  song.player.setShape(0, E);
  song.advance(0.62);
  song.player.setPicking(0, { style: 'strum' });
  song.advance(1.15);
  song.player.setPicking(0, null);
  song.advance(1.4);
  assert.deepEqual(song.strings(), [1, 4, 3, 6, 5, 4, 3, 2, 1, 1]);
  near(song.notes[2].endAt, 1.095);
  near(song.notes[3].startAt, 1.08);
  near(song.notes[9].startAt, 1.33);
  song.player.stop();
});

test('A live tempo change preserves full strums and picked eighths in cut time', () => {
  const song = play([step(C, 1, { style: 'strum' }), step(D, 1)], { signature: '2/2', bpm: 60, style: 'up' });
  song.advance(0.33);
  song.player.setTempo(120);
  song.advance(2.35);
  assert.deepEqual(song.strings(), [5, 4, 3, 2, 1, 4, 3, 2, 1, 5, 4, 3, 2, 1]);
  near(song.notes[0].endAt, 1.22);
  song.notes.slice(5, 10).forEach((note, i) => near(note.startAt, 1.205 + i * 0.25));
  song.player.stop();
});
