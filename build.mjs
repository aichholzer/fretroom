import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { songbook, songIndex } from './src/catalogue.mjs';

const read = (name, encoding = 'utf8') => readFileSync(new URL('./src/' + name, import.meta.url), encoding);
const changelog = readFileSync(new URL('./CHANGELOG.md', import.meta.url), 'utf8');
const version = changelog.match(/^## (\d+\.\d+\.\d+) /m)?.[1];
if (!version) {
  throw new Error('Missing release version in CHANGELOG.md');
}

// Only changes to the signal processor need a Rust toolchain.
if (process.argv.includes('--wasm')) {
  const compiled = execFileSync(
    'rustc',
    [
      '--edition=2021',
      '--crate-type=cdylib',
      '--target=wasm32-unknown-unknown',
      '-C',
      'opt-level=3',
      '-C',
      'panic=abort',
      '-C',
      'strip=symbols',
      'amp.rs',
      '-o',
      '-'
    ],
    { cwd: new URL('./src/', import.meta.url) }
  );
  if (process.argv.includes('--check')) {
    if (!compiled.equals(read('assets/amp.wasm', null))) {
      throw new Error('Run node build.mjs --wasm to update the amp');
    }
  } else {
    writeFileSync(new URL('./src/assets/amp.wasm', import.meta.url), compiled);
  }
}

const styles = [
  'style',
  'map',
  'scale-chords',
  'wheel',
  'practice',
  'library',
  'rows',
  'performance',
  'order',
  'songbook',
  'amp',
  'pedalboard',
  'songwriter'
];
const scripts = [
  'harmony',
  'wheel-chords',
  'shapes',
  'scales',
  'pluck',
  'language',
  'app',
  'scale-chords',
  'map',
  'picking',
  'backing',
  'arrangement',
  'practice',
  'songwriter',
  'wheel',
  'rows',
  'library',
  'performance',
  'order',
  'patterns',
  'songs',
  'songbook',
  'nam',
  'tones',
  'routing',
  'ir',
  'captures',
  'neural-amps',
  'amp',
  'input',
  'pedalboard',
  'controls'
];

const css = styles
  .map((name) => read(name + '.css'))
  .join('\n')
  .replace('@FONT@', read('assets/hanken-grotesk.woff2', 'base64'))
  .replace('@GRAIN@', read('assets/grain.webp', 'base64'));
// Embed the same catalogue for the hosted page and the standalone download.
const data = JSON.stringify(songbook).replaceAll('<', '\\u003c');
// Store each English message once, including the longer guide and song text.
const messages = {};
for (const code of ['es', 'de', 'it', 'fr', 'pt', 'nl']) {
  const locale = JSON.parse(read('locales/' + code + '.json'));
  for (const [key, text] of Object.entries(locale)) {
    (messages[key] ??= {})[code] = text;
  }
}
const cabinetFiles = {};
for (const file of readdirSync(new URL('./src/assets/cabinets/', import.meta.url)).sort()) {
  if (file.endsWith('.pcm')) {
    cabinetFiles[file.slice(0, -4)] = read('assets/cabinets/' + file, 'base64');
  }
}
// Store the shared A2-Lite architecture once and pack only the coefficients per capture.
const neuralFiles = {};
const namLayers = JSON.parse(read('assets/neural/jvm.nam')).config.layers;
for (const file of readdirSync(new URL('./src/assets/neural/', import.meta.url)).sort()) {
  if (!file.endsWith('.nam')) {
    continue;
  }
  const model = JSON.parse(read('assets/neural/' + file));
  if (
    model.sample_rate !== 48000 ||
    model.architecture !== 'WaveNet' ||
    model.version !== '0.7.0' ||
    model.config.head !== null ||
    !isDeepStrictEqual(model.config.layers, namLayers) ||
    model.weights.length !== 1871 ||
    !model.weights.every((n) => Number.isFinite(n) && Math.abs(n) <= 16)
  ) {
    throw new Error('Unsupported neural capture ' + file);
  }
  const bytes = Buffer.alloc(model.weights.length * 4);
  model.weights.forEach((x, i) => bytes.writeFloatLE(x, 4 * i));
  neuralFiles[file.slice(0, -4)] = bytes.toString('base64');
}
const js = [
  'const messages = ' + JSON.stringify(messages).replaceAll('<', '\\u003c') + ';',
  'const songbook = ' + data + ';',
  'const namLayers = ' + JSON.stringify(namLayers).replaceAll('<', '\\u003c') + ';',
  'const neuralFiles = ' + JSON.stringify(neuralFiles).replaceAll('<', '\\u003c') + ';',
  'const cabinetFiles = ' + JSON.stringify(cabinetFiles).replaceAll('<', '\\u003c') + ';',
  "const ampBytes = '" + read('assets/amp.wasm', 'base64') + "';",
  "const ampWorklet = 'data:text/javascript;base64," + read('amp-worklet.js', 'base64') + "';",
  ...scripts.map((name) => read(name + '.js'))
].join('\n');
const icons = read('assets/icons.svg').trim();
const brand = read('assets/favicon.svg').trim();
const notices = [
  'Lucide-LICENSE.txt',
  'Hanken-Grotesk-LICENSE.txt',
  'cabinets/SOURCES.md',
  'neural/SOURCES.md',
  'neural/VoLum-LICENSE.txt'
]
  .map((name) => read('assets/' + name))
  .join('\n');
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
