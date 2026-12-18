const tunings = {
  Standard: [40, 45, 50, 55, 59, 64],
  'Drop D': [38, 45, 50, 55, 59, 64],
  'Double drop D': [38, 45, 50, 55, 59, 62],
  DADGAD: [38, 45, 50, 55, 57, 62],
  'Open G': [38, 43, 50, 55, 59, 62],
  'Open D': [38, 45, 50, 54, 57, 62],
  'Open E': [40, 47, 52, 56, 59, 64],
  'Open C': [36, 43, 48, 55, 60, 64],
  'Half step down': [39, 44, 49, 54, 58, 63],
  'Whole step down': [38, 43, 48, 53, 57, 62],
  'Drop C': [36, 43, 48, 53, 57, 62]
};
const notes = 'C C# D Eb E F F# G Ab A Bb B'.split(' ');
const letters = 'CDEFGAB';
const majorSteps = [0, 2, 4, 5, 7, 9, 11];
const pc = (n) => (n + 120) % 12;
const noteName = (midi) => notes[pc(midi)];
function stringName(values, i) {
  if (values.every((n, j) => n === tunings['Half step down'][j])) {
    return ['E♭', 'A♭', 'D♭', 'G♭', 'B♭', 'E♭'][i];
  }
  if (i === 3 && values[i] === 56) {
    return 'G♯';
  }
  return pretty(noteName(values[i]));
}
const pitch = (s) => pc(majorSteps[letters.indexOf(s[0])] + (s[1] === 'b' ? 1 - s.length : s.length - 1));
const pretty = (s) => s.replace(/#/g, '♯').replace(/b(?=[b\d]|$|[a-z/\s])/g, '♭');
const bits = (classes) => classes.reduce((mask, n) => mask | (1 << n), 0);
const degreeNumber = (degree) => Number(degree.replace(/[b#]/g, ''));

const qualities = {
  '': ['major', '1 3 5'],
  m: ['minor', '1 b3 5'],
  7: ['dominant seventh', '1 3 5 b7'],
  maj7: ['major seventh', '1 3 5 7'],
  m7: ['minor seventh', '1 b3 5 b7'],
  dim: ['diminished', '1 b3 b5'],
  aug: ['augmented', '1 3 #5'],
  sus2: ['suspended second', '1 2 5'],
  sus4: ['suspended fourth', '1 4 5'],
  6: ['major sixth', '1 3 5 6'],
  m6: ['minor sixth', '1 b3 5 6'],
  dim7: ['diminished seventh', '1 b3 b5 bb7'],
  m7b5: ['half-diminished seventh', '1 b3 b5 b7'],
  mMaj7: ['minor major seventh', '1 b3 5 7'],
  5: ['power chord', '1 5'],
  add9: ['added ninth', '1 3 5 9'],
  madd9: ['minor added ninth', '1 b3 5 9'],
  '7sus4': ['dominant seventh sus4', '1 4 5 b7'],
  '7sus2': ['dominant seventh sus2', '1 2 5 b7'],
  9: ['dominant ninth', '1 3 5 b7 9'],
  maj9: ['major ninth', '1 3 5 7 9'],
  m9: ['minor ninth', '1 b3 5 b7 9'],
  '6/9': ['sixth with added ninth', '1 3 5 6 9'],
  'm6/9': ['minor sixth with added ninth', '1 b3 5 6 9'],
  11: ['dominant eleventh', '1 3 5 b7 9 11'],
  m11: ['minor eleventh', '1 b3 5 b7 9 11'],
  maj11: ['major eleventh', '1 3 5 7 9 11'],
  13: ['dominant thirteenth', '1 3 5 b7 9 11 13'],
  m13: ['minor thirteenth', '1 b3 5 b7 9 11 13'],
  maj13: ['major thirteenth', '1 3 5 7 9 11 13'],
  '7b5': ['dominant seventh flat five', '1 3 b5 b7'],
  '7#5': ['augmented seventh', '1 3 #5 b7'],
  '7b9': ['dominant seventh flat nine', '1 3 5 b7 b9'],
  '7#9': ['dominant seventh sharp nine', '1 3 5 b7 #9'],
  '7#11': ['dominant seventh sharp eleven', '1 3 5 b7 #11'],
  '7b13': ['dominant seventh flat thirteen', '1 3 5 b7 b13'],
  '9sus4': ['ninth sus4', '1 4 5 b7 9'],
  '9#11': ['ninth sharp eleven', '1 3 5 b7 9 #11'],
  'maj7#11': ['major seventh sharp eleven', '1 3 5 7 #11'],
  'maj7#5': ['augmented major seventh', '1 3 #5 7'],
  mMaj9: ['minor major ninth', '1 b3 5 7 9'],
  add11: ['added eleventh', '1 3 5 11'],
  madd11: ['minor added eleventh', '1 b3 5 11'],
  '7no3': ['seventh without third', '1 5 b7'],
  '7b5b9': ['seventh flat five flat nine', '1 3 b5 b7 b9'],
  '7b5#9': ['seventh flat five sharp nine', '1 3 b5 b7 #9'],
  '7#5b9': ['seventh sharp five flat nine', '1 3 #5 b7 b9'],
  '7#5#9': ['seventh sharp five sharp nine', '1 3 #5 b7 #9'],
  '7sus4b9': ['seventh sus4 flat nine', '1 4 5 b7 b9'],
  '7b9#11': ['seventh flat nine sharp eleven', '1 3 5 b7 b9 #11'],
  '7#9#11': ['seventh sharp nine sharp eleven', '1 3 5 b7 #9 #11'],
  '7b9b13': ['seventh flat nine flat thirteen', '1 3 5 b7 b9 b13'],
  '9b5': ['ninth flat five', '1 3 b5 b7 9'],
  '9#5': ['ninth sharp five', '1 3 #5 b7 9'],
  '13b9': ['thirteenth flat nine', '1 3 5 b7 b9 11 13'],
  '13#9': ['thirteenth sharp nine', '1 3 5 b7 #9 11 13'],
  '13#11': ['thirteenth sharp eleven', '1 3 5 b7 9 #11 13'],
  '13sus4': ['thirteenth sus4', '1 4 5 b7 9 13'],
  maj7b5: ['major seventh flat five', '1 3 b5 7'],
  maj7sus4: ['major seventh sus4', '1 4 5 7'],
  maj9b5: ['major ninth flat five', '1 3 b5 7 9'],
  'maj9#11': ['major ninth sharp eleven', '1 3 5 7 9 #11'],
  'maj13#11': ['major thirteenth sharp eleven', '1 3 5 7 9 #11 13'],
  m9b5: ['minor ninth flat five', '1 b3 b5 b7 9'],
  m11b5: ['minor eleventh flat five', '1 b3 b5 b7 9 11'],
  maddb9: ['minor added flat ninth', '1 b3 5 b9'],
  'add#11': ['added sharp eleventh', '1 3 5 #11'],
  mMaj11: ['minor major eleventh', '1 b3 5 7 9 11'],
  dimMaj7: ['diminished major seventh', '1 b3 b5 7']
};

function spell(root, degree) {
  const index = (degreeNumber(degree) - 1) % 7;
  const letter = (letters.indexOf(root[0]) + index) % 7;
  const alteration = degree.startsWith('b')
    ? -(degree.length - String(degreeNumber(degree)).length)
    : Number(degree.startsWith('#'));
  const key = pc(pitch(root) + majorSteps[index] + alteration);
  const offset = pc(key - majorSteps[letter] + 6) - 6;
  return { key, degree, name: letters[letter] + (offset < 0 ? 'b' : '#').repeat(Math.abs(offset)) };
}

function chord(root, suffix, bass = '', [quality, pattern, alterations = ''] = qualities[suffix]) {
  const degrees = pattern.split(' ');
  const tones = degrees.map((degree) => spell(root, degree));
  const base = pitch(bass || root);
  const bassNote = tones.find((t) => t.key === base);
  if (!bassNote) {
    const degree = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'][pc(base - pitch(root))];
    tones.push({ key: base, name: bass, degree });
  }
  const symbol = root + suffix + (bass ? `/${bass}` : '');
  // The perfect fifth and inner extensions can be omitted in dense guitar voicings.
  const optional = (tone) =>
    tone.key !== base &&
    ((tone.degree === '5' && degrees.length >= 4) ||
      (tone.degree === '9' && degrees.some((d) => degreeNumber(d) > 9)) ||
      (tone.degree === '11' && degrees.includes('13')));
  return {
    root,
    suffix,
    base,
    bass,
    tones,
    symbol,
    quality,
    alterations,
    mask: bits(tones.map((t) => t.key)),
    required: bits(tones.filter((t) => !optional(t)).map((t) => t.key))
  };
}

function parse(input) {
  const clean = input
    .trim()
    .replace(/♭/g, 'b')
    .replace(/♯/g, '#')
    .replace(/flat/gi, 'b')
    .replace(/sharp/gi, '#')
    .replace(/[\s(),]/g, '')
    .replace(/\/([a-g])([#b]?)$/i, (_, n, a) => '/' + n.toUpperCase() + a);
  const parts = clean.match(/^([A-Ga-g])([#b]?)(.*?)(?:\/([A-Ga-g][#b]?))?$/);
  if (!parts) {
    return null;
  }
  const root = parts[1].toUpperCase() + parts[2];
  const bass = parts[4] || '';
  const suffix = parts[3]
    .replace(/^M(?=\d|$)/, 'maj')
    .replace(/^mM(?=\d)/, 'mmaj')
    .toLowerCase()
    .replace(/seventh/, '7')
    .replace(/ninth/, '9')
    .replace(/eleventh/, '11')
    .replace(/thirteenth/, '13')
    .replace(/sixth/, '6')
    .replace(/fifth/, '5')
    .replace(/fourth/, '4')
    .replace(/second/, '2')
    .replace(/[δ△]$/, 'maj7')
    .replace(/major|[δ△]/g, 'maj')
    .replace(/^minor|^min|^-/, 'm')
    .replace(/^(dominant|dom)$/, '7')
    .replace(/^dominant|^dom/, '')
    .replace(/^(half-?diminished|hdim|ø)7?$/, 'm7b5')
    .replace(/diminished|[°º]|^o(?=7|$)/, 'dim')
    .replace(/^augmented|^\+/, 'aug')
    .replace(/^aug7$|^7\+$/, '7#5')
    .replace(/^augmaj7$/, 'maj7#5')
    .replace(/\+(?=\d)/g, '#')
    .replace(/-(?=\d)/g, 'b')
    .replace(/added/, 'add')
    .replace(/omit/g, 'no')
    .replace(/suspended/, 'sus')
    .replace(/sus$/, 'sus4')
    .replace(/^sus([24])7$/, '7sus$1')
    .replace(/^(m|dim)maj/, '$1Maj')
    .replace(/^maj(?=$|6|add)/, '')
    .replace(/6(add)?9$/, '6/9')
    .replace(/^7alt$/, '7#5#9');
  if (Object.hasOwn(qualities, suffix)) {
    return chord(root, suffix, bass);
  }
  // Apply each written alteration to the corresponding degree of the base chord.
  const prefix = Object.keys(qualities)
    .filter((q) => suffix.startsWith(q))
    .sort((a, b) => b.length - a.length)[0];
  let rest = suffix.slice(prefix.length);
  const [title, formula] = qualities[prefix];
  let alterations = '';
  let degrees = formula.split(' ');
  while (rest) {
    const mod = rest.match(/^(add[b#]?|no|b|#)(13|11|[2345679])/);
    if (!mod) {
      return null;
    }
    const [, op, number] = mod;
    const value = op.replace('add', '') + number;
    if (!op.startsWith('add')) {
      degrees = degrees.filter((d) => degreeNumber(d) !== Number(number));
    }
    if (op !== 'no' && !degrees.includes(value)) {
      degrees.push(value);
    }
    alterations += ' ' + mod[0];
    rest = rest.slice(mod[0].length);
  }
  if (degrees.length < 2 || degrees.length > 9) {
    return null;
  }
  degrees.sort((a, b) => degreeNumber(a) - degreeNumber(b));
  return chord(root, suffix, bass, [title, degrees.join(' '), alterations]);
}

const pitches = (shape, tuning) => shape.flatMap((f, i) => (f < 0 ? [] : [tuning[i] + f]));
const catalogue = notes.flatMap((root) => Object.keys(qualities).map((q) => chord(root, q)));
function identify(shape, tuning) {
  const sounding = pitches(shape, tuning);
  const bass = pc(Math.min(...sounding));
  const keys = [...new Set(sounding.map(pc))];
  const mask = bits(keys);
  if (keys.length < 2) {
    return null;
  }
  const matches = [];
  for (const c of catalogue) {
    if (!(mask & (1 << pitch(c.root))) || (mask & c.required) !== c.required) {
      continue;
    }
    const foreignBass = !(c.mask & (1 << bass));
    if (foreignBass && keys.length < 4) {
      continue;
    }
    if (mask & ~(1 << bass) & ~c.mask) {
      continue;
    }
    const omitted = c.tones.filter((t) => !(mask & (1 << t.key))).length;
    if (omitted > 0 && (keys.length < 3 || foreignBass)) {
      continue;
    }
    const inverted = c.base !== bass;
    const cost =
      omitted * (keys.length === 6 ? 1 : 4) +
      (foreignBass ? 10 : inverted ? 2 : 0) +
      (inverted && ['6', 'm6'].includes(c.suffix) ? 0.5 : 0);
    matches.push({ c, cost });
  }
  const match = matches.sort((a, b) => a.cost - b.cost)[0]?.c;
  if (!match || match.base === bass) {
    return match || null;
  }
  return chord(match.root, match.suffix, match.tones.find((t) => t.key === bass)?.name || noteName(bass));
}
