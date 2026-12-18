import { readFileSync, writeFileSync } from 'node:fs';

const read = (name, encoding = 'utf8') => readFileSync(new URL('./src/' + name, import.meta.url), encoding);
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
const js = scripts.map((name) => read(name + '.js')).join('\n');
const icons = read('assets/icons.svg').trim();
const notices = ['Lucide', 'Hanken-Grotesk'].map((name) => read('assets/' + name + '-LICENSE.txt')).join('\n');
const page = read('page.html')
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

const output = new URL('index.html', import.meta.url);
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== page) {
    throw new Error('Run node build.mjs to update index.html.');
  }
} else {
  writeFileSync(output, page);
}
