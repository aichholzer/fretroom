import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = ['harmony', 'shapes', 'scales', 'songs', 'library', 'wheel-chords']
  .map((file) => readFileSync(new URL('../src/' + file + '.js', import.meta.url), 'utf8'))
  .join('\n');
const { wheelChords, wheelMinor, wheelSuggestions, parse, chord, pc, buildSong, validSong, storedChord } = Function(
  '$',
  'document',
  'signatures',
  "'use strict';\n" +
    source +
    '\nreturn { wheelChords, wheelMinor, wheelSuggestions, parse, chord, pc, buildSong, validSong, storedChord };'
)(() => ({}), { querySelectorAll: () => [] }, ['4/4']);

const symbols = (chords) => chords.map((c) => c.symbol);

test('the wheel pairs each major chord with its relative minor in fifths order', () => {
  assert.deepEqual(
    symbols(wheelChords),
    'C G D A E B F# Db Ab Eb Bb F Am Em Bm F#m C#m G#m D#m Bbm Fm Cm Gm Dm'.split(' ')
  );
  for (const [i, c] of wheelChords.entries()) {
    assert.equal(wheelMinor(c), i >= 12);
    const target = wheelChords[(i + 1) % 24];
    const { before, after, passing } = wheelSuggestions(c, target);
    const offsets = (choices) => choices.map((choice) => pc(choice.base - c.base));
    assert.deepEqual(offsets(before), i < 12 ? [7, 5, 5] : [7, 5, 10]);
    assert.deepEqual(offsets(after), i < 12 ? [9, 7, 2] : [8, 3, 5]);
    assert.deepEqual(passing.map((choice) => pc(choice.base - target.base)), [11, 7]);
  }
});

test('suggestions skip a neighbour already in the song or a passing chord already played', () => {
  const song = wheelSuggestions(parse('C'), parse('Dm'), parse('G7'), parse('Dm'));
  assert.deepEqual(symbols(song.before), ['F', 'Fm', 'Dm']);
  assert.deepEqual(symbols(song.after), ['Am', 'G', 'F']);
  assert.deepEqual(symbols(song.passing), ['C#dim7', 'A7']);
  assert.deepEqual(symbols(wheelSuggestions(parse('Dbdim7'), parse('Dm')).passing), ['A7']);
  assert.deepEqual(symbols(wheelSuggestions(parse('A7'), parse('Dm')).passing), ['C#dim7']);
  assert.deepEqual(symbols(wheelSuggestions(parse('D'), parse('Dm')).passing), ['C#dim7', 'A7']);
});

test('extensions and slash basses preserve the starting harmony and the destination root', () => {
  const major = wheelSuggestions(parse('Cmaj9/Eb'), parse('Dm7/F'));
  assert.deepEqual(symbols(major.before), ['G7', 'F', 'Fm']);
  assert.deepEqual(symbols(major.after), ['Am', 'G', 'Dm']);
  assert.deepEqual(symbols(major.passing), ['C#dim7', 'A7']);
  const minor = wheelSuggestions(parse('Am9/G'), parse('Dbmaj7/Ab'));
  assert.deepEqual(symbols(minor.before), ['E7', 'Dm', 'G']);
  assert.deepEqual(symbols(minor.after), ['F', 'C', 'Dm']);
  assert.deepEqual(symbols(minor.passing), ['Cdim7', 'Ab7']);
  assert.equal(wheelMinor(parse('Em7b5')), true);
  assert.equal(wheelMinor(parse('E7#9')), false);
  assert.equal(wheelMinor(chord('Ebb', 'm7', 'F#')), true);
});

test('wheel symbols have playable guitar shapes and round-trip through search and saved files', () => {
  assert.deepEqual(symbols(wheelSuggestions(parse('F#'), parse('G#m')).passing), ['Gdim7', 'D#7']);
  const starts = [...wheelChords, parse('B#'), chord('Ebb', 'm7')];
  const chords = starts.flatMap((c) => Object.values(wheelSuggestions(c, c)).flat());
  const names = [...new Set(symbols([...wheelChords, ...chords]))];
  for (const c of [...wheelChords, ...chords]) {
    assert.deepEqual(parse(c.symbol), c, c.symbol);
  }
  const song = buildSong({ title: 'Wheel', key: 'C', meter: '4/4', tempo: 90, sections: [['A', names.join(' ')]] });
  const file = JSON.parse(JSON.stringify(song));
  assert.ok(validSong(file));
  assert.deepEqual(symbols(file.steps.map(storedChord)), names);
});
