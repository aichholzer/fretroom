const wheelRoots = 'C G D A E B F# Db Ab Eb Bb F'.split(' ');
const wheelChords = [
  ...wheelRoots.map((root) => chord(root, '')),
  ...wheelRoots.map((root) => chord(spell(root, '6').name, 'm'))
];

function wheelMinor(c) {
  // A slash bass can add a third to the sounding notes.
  const harmony = c.bass ? parse(c.root + c.suffix) ?? chord(c.root, c.suffix) : c;
  return harmony.tones.some((t) => t.degree === 'b3') && !harmony.tones.some((t) => t.degree === '3');
}

function sameWheelChord(c, other) {
  return c.base === other?.base && c.mask === other.mask;
}

function wheelSuggestions(from, to, previous, next) {
  function on(c, degree, suffix = '') {
    const { name, key } = spell(c.root, degree);
    // Chord search accepts a single accidental on the root.
    return chord(name.length > 2 ? notes[key] : name, suffix);
  }
  const minor = wheelMinor(from);
  const dominant = on(from, '5', '7');
  const iv = on(from, '4', 'm');
  const before = minor
    ? [dominant, iv, on(from, 'b7'), on(from, 'b6')]
    : [dominant, on(from, '4'), iv, on(from, '2', 'm')];
  const after = minor
    ? [on(from, 'b6'), on(from, 'b3'), iv, on(from, 'b7')]
    : [on(from, '6', 'm'), on(from, '5'), on(from, '2', 'm'), on(from, '4')];
  return {
    before: before.filter((c) => !sameWheelChord(c, previous)).slice(0, 3),
    after: after.filter((c) => !sameWheelChord(c, next)).slice(0, 3),
    passing: [on(to, '7', 'dim7'), on(to, '5', '7')].filter((c) => !sameWheelChord(c, from))
  };
}
