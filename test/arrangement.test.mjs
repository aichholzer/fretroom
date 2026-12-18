import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { songbook } from '../src/catalogue.mjs';

const source = ['harmony', 'shapes', 'scales', 'picking', 'songs', 'arrangement']
  .map((file) => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8'))
  .join('\n');
const { Arrangement, validSections, buildSong } = Function(
  "'use strict';\n" + source + '\nreturn { Arrangement, validSections, buildSong };'
)();

const step = (symbol, beats = 0) => ({
  chord: { symbol },
  beats,
  voice: 1,
  shapes: [
    [-1, 3, 2, 0, 1, 0],
    [-1, 3, 5, 5, 5, 3]
  ],
  picking: null
});

const symbols = (song) => song.sections.map(({ steps }) => steps.map((s) => s.chord.symbol));

test('the wheel inserts around the selected occurrence without changing its neighbours or their sections', () => {
  const anchor = step('C', 2);
  anchor.picking = { style: 'custom', order: [5, 3, 2, 3] };
  const verse = { name: 'Verse', steps: [anchor, step('Dm')] };
  const end = { name: 'Outro', steps: [step('C')] };
  const song = new Arrangement([{ name: 'Intro', steps: [step('C')] }, verse, end]);
  const original = structuredClone(verse.steps);
  const passing = step('C#dim7', 1);
  assert.equal(song.place(passing, end, anchor), 2);
  assert.equal(song.place(step('G7'), end, anchor, true), 1);
  assert.equal(song.place(step('G'), end, verse.steps.at(-1)), 5);
  assert.deepEqual(symbols(song), [['C'], ['G7', 'C', 'C#dim7', 'Dm', 'G'], ['C']]);
  assert.equal(verse.steps[2].beats, 1);
  assert.deepEqual([verse.steps[1], verse.steps[3]], original);
  assert.deepEqual(song.layout().map(({ length }) => length), [1, 5, 1]);
});

test('adding an unanchored chord uses the open empty section or the end of the full progression', () => {
  const song = new Arrangement([{ name: 'Intro', steps: [step('C')] }, { name: 'Verse', steps: [step('Dm')] }]);
  song.insert('Break');
  assert.equal(song.place(step('G7'), song.current), 1);
  assert.equal(song.place(step('F'), song.sections.at(-1)), 3);
  assert.deepEqual(symbols(song), [['C'], ['G7'], ['Dm', 'F']]);
});

test('a single chord can be pasted repeatedly with its voicing, duration, and picking intact', () => {
  const chord = step('C', 3);
  chord.picking = { name: 'Reverse', style: 'custom', order: [1, 2, 3, 2] };
  const song = new Arrangement([{ name: 'Intro', steps: [chord] }]);
  const clip = song.copy([0]);
  chord.picking.order.reverse();
  chord.voice = 0;
  song.insert('Verse');
  song.paste(clip);
  song.paste(clip);
  const [a, b] = song.current.steps;
  a.beats = 1;
  a.picking.order[0] = 6;
  a.shapes[1][0] = 3;
  assert.deepEqual(b, { ...step('C', 3), picking: { name: 'Reverse', style: 'custom', order: [1, 2, 3, 2] } });
  assert.equal(chord.voice, 0);
  assert.deepEqual(chord.picking.order, [2, 3, 2, 1]);
  assert.deepEqual(clip.steps[0], b);
});

test('paste a selection between two chords, then split and reorder the sections', () => {
  const song = new Arrangement([{ name: 'A', steps: [step('C'), step('D'), step('G', 2)] }]);
  const clip = song.copy([0, 2]);
  song.insert('B', [step('F'), step('Am')]);
  song.paste(clip, 0);
  assert.deepEqual(symbols(song), [
    ['C', 'D', 'G'],
    ['F', 'C', 'G', 'Am']
  ]);
  assert.equal(song.current.steps[1].picking, null);
  assert.equal(song.current.steps[1].beats, 0);
  song.insert('Break', song.current.steps.splice(2));
  song.move(0);
  assert.deepEqual(symbols(song), [
    ['G', 'Am'],
    ['C', 'D', 'G'],
    ['F', 'C']
  ]);
  assert.equal(song.current.name, 'Break');
  song.remove();
  assert.equal(song.current.name, 'A');
  song.moveStep(0, 3);
  assert.deepEqual(symbols(song), [
    ['D', 'G'],
    ['F', 'C', 'C']
  ]);
  song.moveStep(4, 1);
  assert.deepEqual(symbols(song), [
    ['D', 'C', 'G'],
    ['F', 'C']
  ]);
});

test('section copies and empty sections retain their boundaries on a file round trip', () => {
  const song = new Arrangement([{ name: 'Middle eight', steps: [step('C'), step('G', 2)] }]);
  const clip = song.copy([]);
  song.paste(clip);
  song.current.steps[0].beats = 5;
  song.insert('Solo');
  song.paste(clip);
  assert.equal(song.start, 4);
  const steps = song.sections.flatMap(({ name, steps }) => steps.map((s) => ({ ...s, section: name })));
  const file = JSON.parse(JSON.stringify({ steps, sections: song.layout() }));
  assert.ok(validSections(file.sections, file.steps));
  const restored = Arrangement.restore(file, file.steps);
  assert.deepEqual(restored.layout(), song.layout());
  assert.deepEqual(
    restored.sections.map(({ steps }) => steps[0]?.beats),
    [0, 5, undefined, 0]
  );
  assert.equal(restored.locate(2).section, restored.sections[1]);
  assert.equal(restored.locate(2).offset, 0);
  assert.equal(restored.locate(5).section, restored.sections[3]);
  restored.move(3);
  restored.remove();
  assert.equal(restored.index, 2);
});

test('invalid layouts cannot drop, relabel, or double-count saved steps', () => {
  const steps = [{ section: 'Intro' }, { section: 'Intro' }];
  const section = { name: 'Intro', length: 2 };
  for (const bad of [null, [], {}, [null], [section, section], [{ ...section, name: 'Verse' }]]) {
    assert.equal(validSections(bad, steps), false);
  }
  for (const length of [-1, 0, 1, 1.5, 3, '2']) {
    assert.equal(validSections([{ ...section, length }], steps), false);
  }
  for (const name of ['', '   ', null, 'a'.repeat(49)]) {
    assert.equal(validSections([{ name, length: 1 }], [{ section: name }]), false);
  }
});

test('legacy files preserve simple progressions, unlabelled steps, and catalogue sections', () => {
  const steps = [step('C'), step('G')];
  const plain = Arrangement.restore({ steps }, steps);
  assert.equal(plain.named, false);
  assert.deepEqual(plain.current.steps, steps);
  const mixed = Arrangement.restore({ steps: [{}, { section: 'Outro' }] }, steps);
  assert.deepEqual(mixed.layout(), [
    { name: 'Section 1', length: 1 },
    { name: 'Outro', length: 1 }
  ]);
  for (const item of songbook) {
    const file = buildSong(item);
    const song = Arrangement.restore(file, file.steps);
    assert.deepEqual(
      song.sections.map((part) => part.name),
      item.sections.map(([name]) => name)
    );
    assert.deepEqual(
      song.sections.flatMap((part) => part.steps),
      file.steps
    );
    assert.ok(validSections(song.layout(), file.steps));
  }
});
