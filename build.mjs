import { readFileSync, writeFileSync } from 'node:fs';
import { songbook, songIndex } from './src/catalogue.mjs';

const read = (name, encoding = 'utf8') => readFileSync(new URL('./src/' + name, import.meta.url), encoding);
const changelog = readFileSync(new URL('./CHANGELOG.md', import.meta.url), 'utf8');
const version = changelog.match(/^## (\d+\.\d+\.\d+) /m)?.[1];
if (!version) {
  throw new Error('Missing release version in CHANGELOG.md');
}

const styles = ['style', 'map', 'scale-chords', 'practice', 'library', 'rows', 'performance', 'order', 'songbook'];
const scripts = [
  'harmony',
  'shapes',
  'scales',
  'pluck',
  'app',
  'scale-chords',
  'map',
  'picking',
  'backing',
  'practice',
  'rows',
  'library',
  'performance',
  'order',
  'patterns',
  'songs',
  'songbook',
  'controls'
];

const css = styles
  .map((name) => read(name + '.css'))
  .join('\n')
  .replace('@FONT@', read('assets/hanken-grotesk.woff2', 'base64'))
  .replace('@GRAIN@', read('assets/grain.webp', 'base64'));
// Embed the same catalogue for the hosted page and the standalone download.
const data = JSON.stringify(songbook).replaceAll('<', '\\u003c');
const js = 'const songbook = ' + data + ';\n' + scripts.map((name) => read(name + '.js')).join('\n');
const icons = read('assets/icons.svg').trim();
const brand = read('assets/favicon.svg').trim();
const notices = ['Lucide', 'Hanken-Grotesk'].map((name) => read('assets/' + name + '-LICENSE.txt')).join('\n');
const page = read('page.html')
  .replaceAll('@VERSION@', version)
  .replace('@FAVICON@', Buffer.from(brand).toString('base64'))
  .replace('<!--BRAND-->', () => brand)
  .replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!icons.includes('id="i-' + name + '"')) {
      throw new Error('Missing icon ' + name);
    }
    return '<svg class="icon i-' + name + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  })
  .replace('<!--ICONS-->', () => icons)
  .replace('/*STYLE*/', () => css)
  .replace('/*SCRIPT*/', () => js)
  .replace('<!--LICENSES-->', () => '<!--\n' + notices.replaceAll('--', '==') + '\n-->');

for (const [path, content] of [
  ['index.html', page],
  ['songs/README.md', songIndex()]
]) {
  const output = new URL(path, import.meta.url);
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== content) {
      throw new Error('Run node build.mjs to update ' + path);
    }
  } else {
    writeFileSync(output, content);
  }
}
