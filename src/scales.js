const scaleLimit = 24;
const scaleRoots = 'C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B'.split(' ');
const chromatic = '1 b2 2 b3 3 4 b5 5 b6 6 b7 7';
const formulas = {
  Major: '1 2 3 4 5 6 7',
  'Natural minor': '1 2 b3 4 5 b6 b7',
  'Major pentatonic': '1 2 3 5 6',
  'Minor pentatonic': '1 b3 4 5 b7',
  'Minor blues': '1 b3 4 b5 5 b7',
  'Major blues': '1 2 b3 3 5 6',
  'Harmonic minor': '1 2 b3 4 5 b6 7',
  'Melodic minor': '1 2 b3 4 5 6 7',
  Dorian: '1 2 b3 4 5 6 b7',
  Phrygian: '1 b2 b3 4 5 b6 b7',
  Lydian: '1 2 3 #4 5 6 7',
  Mixolydian: '1 2 3 4 5 6 b7',
  Locrian: '1 b2 b3 4 b5 b6 b7',
  'Phrygian dominant': '1 b2 3 4 5 b6 b7',
  'Lydian dominant': '1 2 3 #4 5 6 b7',
  'Harmonic major': '1 2 3 4 5 b6 7',
  Altered: '1 b2 #2 3 b5 b6 b7',
  'Whole tone': '1 2 3 #4 #5 b7',
  'Diminished W/H': '1 2 b3 4 b5 b6 6 7',
  'Diminished H/W': '1 b2 b3 3 b5 5 6 b7',
  Chromatic: chromatic,
  Custom: '1 2 3 4 5 6 7'
};

function scaleNotes(root, formula) {
  return formula.split(' ').map((d) => spell(root, d));
}

// A position must contain a complete ascending octave, including both tonics.
function scalePositions(tones, tuning) {
  const tonic = tones[0].key;
  const offsets = [...tones.map((t) => pc(t.key - tonic)), 12];
  const positions = [];
  function inRange(low, high) {
    const available = new Map();
    tuning.forEach((open, i) => {
      for (let f = low; f <= high; f++) {
        const midi = open + f;
        if (!available.has(midi)) {
          available.set(midi, { i, f });
        }
      }
    });
    const roots = [...available.keys()].filter((m) => pc(m) === tonic).sort((a, b) => a - b);
    for (const root of roots) {
      const steps = offsets.map((offset) => available.get(root + offset));
      if (steps.every(Boolean)) {
        return { low, high, steps };
      }
    }
  }
  // Prefer four-fret reaches and allow a fifth fret where a tuning needs it.
  for (let low = 0; low <= scaleLimit - 3; low++) {
    let position = inRange(low, low + 3);
    if (!position && low + 4 <= scaleLimit) {
      position = inRange(low + 1, low + 4) || inRange(low, low + 4);
    }
    if (low === 0) {
      const openString = inRange(0, 5);
      if (
        openString &&
        (!position ||
          tuning[openString.steps[0].i] + openString.steps[0].f < tuning[position.steps[0].i] + position.steps[0].f)
      ) {
        position = openString;
      }
    }
    if (!position) {
      continue;
    }
    const previous = positions.at(-1);
    if (previous && position.steps.every(({ i, f }, n) => i === previous.steps[n].i && f === previous.steps[n].f)) {
      continue;
    }
    positions.push(position);
    low = position.low + 1;
  }
  // A wide custom tuning can require shifting the hand along one string.
  if (!positions.length) {
    positions.push(inRange(0, scaleLimit));
  }
  return positions;
}

function degreeName(c, tones) {
  if (!c || tones.length !== 7 || tones.some((t, i) => degreeNumber(t.degree) !== i + 1)) {
    return '';
  }
  const n = tones.findIndex((t) => t.key === pitch(c.root));
  if (n < 0) {
    return '';
  }
  let numeral = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][n];
  if (c.tones.some((t) => t.degree === 'b3')) {
    numeral = numeral.toLowerCase();
  }
  const suffix = { dim: '°', dim7: '°7', m7b5: 'ø7', aug: '+' }[c.suffix] ?? c.suffix.replace(/^m(?!aj)/, '');
  return numeral + suffix;
}

function compareScale(c, keys, tones, manual) {
  const chordNotes =
    c && !manual ? c.tones : keys.map((key) => c?.tones.find((t) => t.key === key) ?? { key, name: notes[key] });
  const outside = chordNotes.filter((n) => !tones.some((t) => t.key === n.key));
  return { chordNotes, outside, degree: degreeName(c, tones) };
}
