import { readFileSync, readdirSync } from 'node:fs';

const directory = new URL('../songs/', import.meta.url);
export const songbook = readdirSync(directory)
  .filter((file) => file.endsWith('.json'))
  .sort()
  .map((file) => {
    const id = file.slice(0, -5);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
      throw new Error('Use lowercase words separated by hyphens for ' + file);
    }
    const song = JSON.parse(readFileSync(new URL(file, directory), 'utf8'));
    if (
      song.study &&
      (!/^[\w-]{11}$/.test(song.study.video) || new URL(song.study.chart).origin !== 'https://www.musicnotes.com')
    ) {
      throw new Error('Invalid recording or chart link in ' + file);
    }
    return { ...song, id };
  });

export function songIndex() {
  const base = 'https://fretroom.randombits.cc/#songs';
  const rows = songbook.map(({ title, id, key, meter, tempo, sections, study }) => {
    const url = base + '/' + id;
    const parts = sections.map(([label]) => '[' + label + '](' + url + '?part=' + encodeURIComponent(label) + ')');
    const name = '[' + title + '](' + url + ')' + (study ? ' (study)' : '');
    return '| ' + [name, key, meter, tempo, parts.join(' · '), '[JSON](' + id + '.json)'].join(' | ') + ' |';
  });
  return [
    '# Fretroom songs',
    '',
    '[Open the catalogue](' +
      base +
      ') or choose a title or section below. Set the tempo, then press **Play along**. Use **Copy link** to share the same section and tempo.',
    '',
    'Song studies pair an original chord exercise with links to the official recording and a published chart.',
    '',
    '| Song | Key | Time | BPM | Practise a section | Data |',
    '| --- | --- | --- | ---: | --- | --- |',
    ...rows,
    '',
    'See [song sources and contribution notes](../SONGS.md). Edit the JSON files and run `node build.mjs` to update this list and the app.',
    ''
  ].join('\n');
}
