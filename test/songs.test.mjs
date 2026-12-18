import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { songbook, songIndex } from '../src/catalogue.mjs';

const source = ['harmony', 'shapes', 'scales', 'picking', 'songs']
  .map((file) => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8'))
  .join('\n');
const { readSongLink, songHash, buildSong, songChords, parse, pitches, pc, bits, tunings, formulas, validPicking } =
  Function(
    "'use strict';\n" +
      source +
      '\nreturn {readSongLink, songHash, buildSong, songChords, parse, pitches, pc, bits, tunings, formulas, validPicking};'
  )();

test('All public song and section links open the matching rehearsal without stored data', () => {
  const index = songIndex();
  assert.equal(new Set(songbook.map((s) => s.id)).size, songbook.length);
  for (const song of songbook) {
    const full = '#songs/' + song.id;
    assert.equal(songHash(song), full);
    assert.ok(index.includes('(https://fretroom.randombits.cc/' + full + ')'));
    assert.ok(index.includes('[JSON](' + song.id + '.json)'));
    assert.deepEqual(readSongLink(full, songbook), { song, part: 'all', tempo: song.tempo });
    for (const [label] of song.sections) {
      const part = song.sections.length > 1 ? label : 'all';
      const hash = full + '?part=' + encodeURIComponent(label);
      assert.ok(index.includes(hash + ')'));
      assert.deepEqual(readSongLink(hash, songbook), { song, part, tempo: song.tempo });
      const link = songHash(song, part, 53);
      assert.deepEqual(readSongLink(link, songbook), { song, part, tempo: 53 });
    }
  }
});

test('Only a known song, section and valid practice tempo are accepted from a URL', () => {
  assert.equal(readSongLink('#other', songbook), null);
  assert.deepEqual(readSongLink('#songs', songbook), { missing: false });
  assert.deepEqual(readSongLink('#songs/not-a-song', songbook), { missing: true });
  const song = songbook.find((s) => s.id === 'the-wild-rover');
  const path = '#songs/the-wild-rover';
  assert.equal(songHash(song, 'Chorus', 90), path + '?part=Chorus&bpm=90');
  for (const bpm of ['29', '241', 'invalid', '81.5', '']) {
    const parsed = readSongLink(path + '?part=unknown&bpm=' + bpm + '&autoplay=1', songbook);
    assert.deepEqual(parsed, { song, part: 'all', tempo: song.tempo });
  }
});

test('The Wild Rover has two playable sections and Hallelujah loads as an independent drill', () => {
  const rover = songbook.find((s) => s.id === 'the-wild-rover');
  assert.deepEqual(songChords(rover), ['G', 'C', 'D']);
  assert.equal(rover.meter, '3/4');
  for (const section of ['Verse', 'Chorus']) {
    assert.equal(
      buildSong(rover, section).steps.reduce((n, s) => n + s.beats, 0),
      48
    );
  }
  const study = songbook.find((s) => s.id === 'hallelujah');
  assert.equal(study.credit, 'Leonard Cohen');
  assert.equal(study.meter, '6/8');
  assert.equal(study.sections.length, 1);
  assert.equal(buildSong(study).name, 'Hallelujah · Chord drill');
  assert.equal(new URL(study.study.chart).origin, 'https://www.musicnotes.com');
  assert.equal(study.study.video, 'ttEMYvpoR-k');
});

test('Every arrangement has playable chord shapes, a known key and complete bars', () => {
  assert.equal(new Set(songbook.map((song) => song.title)).size, songbook.length);
  for (const song of songbook) {
    const full = buildSong(song);
    assert.equal(full.name, song.study ? song.title + ' · ' + song.sections[0][0] : song.title);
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
