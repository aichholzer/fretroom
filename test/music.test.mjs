import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = ['harmony', 'shapes', 'scales', 'scale-chords']
  .map((file) => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8'))
  .join('\n');
const {
  parse,
  findShapes,
  pitches,
  identify,
  tunings,
  catalogue,
  pc,
  bits,
  scaleNotes,
  scaleChords,
  formulas,
  scalePositions,
  scaleRoots,
  pitch,
  compareScale
} = Function(
  "'use strict';\n" +
    source +
    '\nreturn {parse, findShapes, pitches, identify, tunings, catalogue, pc, bits, scaleNotes, scaleChords, formulas, scalePositions, scaleRoots, pitch, compareScale};'
)();

test('recognises fingerings, inversions and alternate chord spellings', () => {
  for (const [symbol, shape] of [
    ['C', [-1, 3, 2, 0, 1, 0]],
    ['Am', [-1, 0, 2, 2, 1, 0]],
    ['D/F#', [2, 0, 0, 2, 3, 2]],
    ['G7', [3, 2, 0, 0, 0, 1]]
  ]) {
    assert.deepEqual(findShapes(parse(symbol), tunings.Standard)[0], shape);
    assert.equal(identify(shape, tunings.Standard).symbol, symbol);
  }
  assert.equal(parse('B♭ major seventh').symbol, 'Bbmaj7');
  assert.equal(parse('Em(maj7)').symbol, 'EmMaj7');
  assert.equal(parse('not a chord'), null);
});

test('generated voicings use chord tones, required intervals and the requested bass in every preset tuning', () => {
  for (const tuning of Object.values(tunings)) {
    for (const c of catalogue) {
      const choices = findShapes(c, tuning);
      assert.ok(choices.length, c.symbol);
      for (const shape of choices) {
        const notes = pitches(shape, tuning);
        const mask = bits(notes.map(pc));
        assert.equal(mask & c.required, c.required);
        assert.equal(mask & ~c.mask, 0);
        assert.equal(pc(Math.min(...notes)), c.base);
      }
    }
  }
});

test('scale membership includes the bass and omitted fifth', () => {
  const tones = scaleNotes('C', formulas.Major);
  assert.equal(compareScale(parse('Am/C'), [], tones, false).degree, 'vi');
  assert.equal(compareScale(parse('C/F#'), [], tones, false).outside[0].name, 'F#');
  const wholeTone = scaleNotes('C', formulas['Whole tone']);
  assert.equal(compareScale(parse('C7'), [], wholeTone, false).outside[0].name, 'G');
  const sevenths = scaleChords(tones).flatMap((group) => group.sevenths.map((c) => c.symbol));
  assert.deepEqual(sevenths, ['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7b5']);
});

test('each scale position plays a complete ascending octave', () => {
  for (const tuning of Object.values(tunings)) {
    for (const root of scaleRoots) {
      for (const formula of Object.values(formulas)) {
        const tones = scaleNotes(root, formula);
        const offsets = tones.map((t) => pc(t.key - pitch(root))).concat(12);
        const positions = scalePositions(tones, tuning);
        assert.ok(positions.length);
        for (const { steps, low, high } of positions) {
          const midi = steps.map(({ i, f }) => tuning[i] + f);
          assert.ok(steps.every(({ f }) => f >= low && f <= high));
          assert.equal(pc(midi[0]), pitch(root));
          assert.deepEqual(
            midi.map((n) => n - midi[0]),
            offsets
          );
        }
      }
    }
  }
});
