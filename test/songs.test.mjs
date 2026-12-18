import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = ['harmony', 'shapes', 'scales', 'picking', 'songs']
  .map((file) => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8'))
  .join('\n');
const { songbook, buildSong, songChords, parse, pitches, pc, bits, tunings, formulas, validPicking } = Function(
  "'use strict';\n" +
    source +
    '\nreturn {songbook, buildSong, songChords, parse, pitches, pc, bits, tunings, formulas, validPicking};'
)();

test('Every arrangement has playable chord shapes, a known key and complete bars', () => {
  assert.equal(new Set(songbook.map((song) => song.title)).size, songbook.length);
  for (const song of songbook) {
    const full = buildSong(song);
    assert.equal(full.name, song.title);
    assert.deepEqual(full.tuning, tunings.Standard);
    assert.ok(Object.hasOwn(formulas, full.scale.type));
    assert.equal(full.scale.root, song.key.replace(/m$/, ''));
    assert.equal(full.tempo, song.tempo);
    assert.ok(full.tempo >= 30 && full.tempo <= 240);
    assert.equal(full.meter, song.meter);
    const bar = parseInt(full.meter, 10);
    const all = [];
    for (const [label, chart, style = 'strum'] of song.sections) {
      const part = buildSong(song, label, 55);
      assert.equal(part.tempo, 55);
      assert.ok(part.name.includes(label));
      assert.ok(part.steps.length > 0);
      assert.equal(
        part.steps.reduce((total, step) => total + step.beats, 0),
        chart.split(' ').length * bar,
        song.title
      );
      assert.deepEqual([...new Set(part.steps.map((step) => step.root + step.suffix))], songChords(song, label));
      const expected = chart.split(' ').flatMap((token) => {
        const names = token.split(',');
        return names.flatMap((symbol) => Array(bar / names.length).fill(symbol));
      });
      const actual = [];
      for (const step of part.steps) {
        assert.equal(step.section, label);
        assert.ok(Number.isInteger(step.beats) && step.beats > 0 && step.beats <= 64);
        const symbol = step.root + step.suffix;
        const c = parse(symbol);
        const midi = pitches(step.shape, part.tuning);
        const mask = bits(midi.map(pc));
        assert.equal(pc(Math.min(...midi)), c.base, symbol);
        assert.equal(mask & ~c.mask, 0, symbol);
        assert.equal(mask & c.required, c.required, symbol);
        assert.equal((step.picking ?? part.picking)?.style ?? 'strum', style);
        actual.push(...Array(step.beats).fill(symbol));
        all.push({ ...step, style });
      }
      assert.deepEqual(actual, expected, part.name);
    }
    assert.equal(Boolean(full.picking), full.arpeggio);
    if (full.picking) {
      assert.ok(validPicking(full.picking));
    }
    assert.deepEqual(
      full.steps.map(({ picking, ...step }) => {
        if (picking) {
          assert.ok(validPicking(picking, true));
        }
        return { ...step, style: (picking ?? full.picking)?.style ?? 'strum' };
      }),
      all,
      full.name
    );
  }
});

test('Repeated chords merge within a section and keep separate techniques at the boundary', () => {
  const tune = {
    title: 'Study',
    key: 'D',
    meter: '4/4',
    tempo: 92,
    sections: [
      ['A', 'D D G,A7 D', 'travis'],
      ['B', 'D G D D']
    ]
  };
  const chart = buildSong(tune);
  assert.equal(chart.picking.style, 'travis');
  assert.deepEqual(
    chart.steps.map(({ beats }) => beats),
    [8, 2, 2, 4, 4, 4, 8]
  );
  assert.equal(chart.steps[4].picking.style, 'strum');
  const second = buildSong(tune, 'B');
  assert.equal(second.arpeggio, false);
  assert.deepEqual(
    second.steps.map(({ beats }) => beats),
    [4, 4, 8]
  );
});
