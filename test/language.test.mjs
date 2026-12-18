import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { songbook } from '../src/catalogue.mjs';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const codes = ['es', 'de', 'it', 'fr', 'pt', 'nl'];
const page = read('src/page.html');
const messages = JSON.parse(read('index.html').match(/^const messages = (.+);$/m)[1]);
const localise = Function(
  'messages',
  'code',
  "'use strict';\n" +
    ['harmony', 'scales', 'language'].map((name) => read('src/' + name + '.js')).join('\n') +
    '\nlanguage = code; return {tr, chord, parse, chordLabel, chordQuery, scaleLabel, qualities, formulas, tunings};'
);

test('the offline page includes every language, with the same messages and placeholders', () => {
  const picker = page.match(/<select id="language".*?<\/select>/s)[0];
  assert.deepEqual(
    [...picker.matchAll(/<option value="(\w+)"/g)].map((m) => m[1]),
    ['en', ...codes]
  );
  const slots = (text) => (text.match(/\{\d+\}/g) || []).sort();
  for (const code of codes) {
    const locale = JSON.parse(read('src/locales/' + code + '.json'));
    assert.deepEqual(Object.keys(locale).sort(), Object.keys(messages).sort(), code);
    for (const [key, value] of Object.entries(locale)) {
      assert.ok(value.trim() && !/[<>]/.test(value), code + ' ' + key);
      assert.deepEqual(slots(value), slots(key), code + ' ' + key);
      assert.equal(messages[key][code], value);
    }
  }
});

test('the page, editor, musical vocabulary and song catalogue have translations', () => {
  const requireKey = (key) => assert.ok(Object.hasOwn(messages, key), 'Missing translation for ' + key);
  const markup = page
    .replace(/<style>.*?<\/style>|<script>.*?<\/script>|<option [^>]*lang="[^"]+">.*?<\/option>/gs, '')
    .replaceAll(/\{\{\w+\}\}/g, '')
    .replaceAll('&amp;', '&')
    .replaceAll('@VERSION@', '{0}');
  for (const [, text] of markup.matchAll(/>([^<]+)</g)) {
    const key = text.trim();
    if (/[A-Za-z]/.test(key) && !['EN', 'BPM', 'Fretroom', 'Stefan', 'v{0}', 'Esc'].includes(key)) {
      requireKey(key);
    }
  }
  for (const [, label] of markup.matchAll(/(?:aria-label|title|placeholder|name="description" content)="([^"]+)"/g)) {
    requireKey(label);
  }
  for (const [, label] of markup.matchAll(/<option value="([^"]+)"><\/option>/g)) {
    requireKey(label);
  }
  for (const file of readdirSync(new URL('../src/', import.meta.url)).filter((file) => file.endsWith('.js'))) {
    for (const [, key] of read('src/' + file).matchAll(/\b(?:tr|error|inputStatus)\(\s*'([^']+)'/g)) {
      requireKey(key);
    }
  }
  const { formulas, tunings, qualities } = localise(messages, 'en');
  Object.keys(formulas).forEach(requireKey);
  Object.keys(tunings).forEach(requireKey);
  Object.values(qualities).forEach(([name]) => requireKey(name));
  for (const song of songbook) {
    requireKey(song.group);
    requireKey(song.tip);
    song.sections.forEach(([section]) => requireKey(section));
    if (/Traditional|folk song/.test(song.credit)) {
      requireKey(song.credit);
    }
  }
});

test('translated chord descriptions and symbols resolve to the same notes', () => {
  for (const code of ['en', ...codes]) {
    const { chord, chordLabel, chordQuery, parse, qualities } = localise(messages, code);
    for (const root of ['C', 'A', 'D', 'F#', 'Bb']) {
      for (const suffix of Object.keys(qualities)) {
        const c = chord(root, suffix);
        const label = chordLabel(c);
        assert.equal(parse(chordQuery(label))?.symbol, c.symbol, code + ' ' + label);
        assert.equal(parse(chordQuery(c.symbol))?.symbol, c.symbol, code + ' ' + c.symbol);
      }
    }
  }
});

test('localised searches, inversions and interpolated titles preserve notation and literal input', () => {
  for (const [language, query, expected] of [
    ['en', 'F sharp minor seventh', 'F#m7'],
    ['es', 'La menor', 'Am'],
    ['de', 'B♭-Dur', 'Bb'],
    ['fr', 'Ré bémol mineur', 'Dbm'],
    ['it', 'Do minore/Sol', 'Cm/G'],
    ['pt', 'Fá sustenido menor', 'F#m'],
    ['nl', 'E majeur', 'E']
  ]) {
    const { tr, chordQuery, parse, chordLabel } = localise(messages, language);
    assert.equal(parse(chordQuery(query)).symbol, expected);
    assert.equal(chordLabel(parse('D/F#')), tr('{0} over {1}', chordLabel(parse('D')), 'F♯'));
    assert.equal(parse(chordQuery(chordLabel(parse('D/F#')))).symbol, 'D/F#');
    assert.ok(chordLabel(parse('G7add#11')).endsWith('add♯11'));
    assert.ok(tr('Saved {0}', 'Song {1} $&').includes('Song {1} $&'));
  }
});
