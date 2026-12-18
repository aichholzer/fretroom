const classics = {
  C: 'x32010',
  Cm: 'x35543',
  C7: 'x32310',
  Cmaj7: 'x32000',
  Cm7: 'x35343',
  Cadd9: 'x32033',
  Csus2: 'x30013',
  C9: 'x32333',
  D: 'xx0232',
  Dm: 'xx0231',
  D7: 'xx0212',
  Dmaj7: 'xx0222',
  Dm7: 'xx0211',
  Dsus4: 'xx0233',
  Dsus2: 'xx0230',
  E: '022100',
  Em: '022000',
  E7: '020100',
  Emaj7: '021100',
  Em7: '020000',
  Esus4: '022200',
  Esus2: '024400',
  F: '133211',
  Fm: '133111',
  'F#m': '244222',
  F7: '131211',
  Fmaj7: 'xx3210',
  Fm7: '131111',
  G: '320003',
  Gm: '355333',
  G7: '320001',
  Gmaj7: '320002',
  Gm7: '353333',
  Gsus4: '330013',
  A: 'x02220',
  Am: 'x02210',
  A7: 'x02020',
  Amaj7: 'x02120',
  Am7: 'x02010',
  Asus4: 'x02230',
  Asus2: 'x02200',
  B: 'x24442',
  Bm: 'x24432',
  B7: 'x21202',
  Bmaj7: 'x24342',
  Bm7: 'x24232',
  Bb: 'x13331',
  'D/F#': '200232',
  'C/E': '032010',
  'G/B': 'x20033',
  'C/G': '332010',
  'Am/G': '302210'
};
const lastFret = 12;
const fingering = (shape) => shape.map((f) => (f < 0 ? 'x' : f)).join(' ');
const firstFret = (shape) => Math.min(...shape.filter((f) => f > 0), scaleLimit);
function shapeScore(shape, start, missing) {
  let fingers = 0,
    fretted = 0,
    trickyBarre = 0,
    gaps = 0,
    strings = 0,
    previous = -1,
    stretch = 0;
  for (const [i, f] of shape.entries()) {
    if (f < 0) {
      continue;
    }
    strings++;
    if (previous >= 0) {
      gaps += i - previous - 1;
    }
    previous = i;
    if (f === 0) {
      continue;
    }
    fretted++;
    stretch = Math.max(stretch, f - start);
    // A lower fret, open string or mute breaks a possible barre.
    let j = i - 1;
    while (j >= 0 && shape[j] > f) {
      j--;
    }
    if (shape[j] !== f) {
      fingers++;
    } else if (f > start && shape.slice(i + 1).some((n) => n >= 0 && n < f)) {
      trickyBarre += 3;
    }
  }
  if (fingers > 4 || gaps > 2) {
    return Infinity;
  }
  const open = strings - fretted;
  const barre = fretted > fingers ? 1.6 + trickyBarre : 0;
  return (
    missing * 10 +
    gaps * 5 +
    fingers * 1.2 +
    barre +
    stretch ** 2 * 0.7 -
    strings * 2.5 +
    start * 0.38 +
    (start > 4 ? open * 4 : -open * 0.6)
  );
}

function findShapes(c, tuning, range = null) {
  const low = range?.low ?? 0;
  const high = range?.high ?? lastFret;
  const standard = tuning.every((n, i) => n === tunings.Standard[i]);
  const preset = standard ? classics[c.symbol] : null;
  const candidates = [];
  const shape = Array(6);
  const valid = tuning.map((midi) =>
    Array.from({ length: high - low + 1 }, (_, i) => low + i).filter((f) => c.mask & (1 << pc(midi + f)))
  );

  // Search once per lowest fretted position. Skip branches that cannot supply a required tone.
  function search(start, span) {
    const options = valid.map((frets) => [-1, ...frets.filter((f) => !f || (f >= start && f < start + span))]);
    const remaining = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 5; i >= 0; i--) {
      remaining[i] = remaining[i + 1] | bits(options[i].slice(1).map((f) => pc(tuning[i] + f)));
    }
    function visit(i, mask, bass, lowest) {
      if (((mask | remaining[i]) & c.required) !== c.required) {
        return;
      }
      if (i === 6) {
        if (pc(bass) !== c.base || (lowest === Infinity ? start !== 1 : lowest !== start)) {
          return;
        }
        const missing = c.tones.reduce((sum, t) => {
          if (mask & (1 << t.key)) {
            return sum;
          }
          // A natural eleventh is the first note to leave out of a thirteenth.
          return sum + (t.degree === '11' ? 0.3 : 1);
        }, 0);
        const score = shapeScore(shape, start, missing);
        if (Number.isFinite(score)) {
          candidates.push({
            shape: [...shape],
            start,
            score: preset && shape.map((f) => (f < 0 ? 'x' : f)).join('') === preset ? -100 : score
          });
        }
        return;
      }
      for (const f of options[i]) {
        shape[i] = f;
        if (f < 0) {
          visit(i + 1, mask, bass, lowest);
        } else {
          const midi = tuning[i] + f;
          visit(i + 1, mask | (1 << pc(midi)), Math.min(midi, bass), f === 0 ? lowest : Math.min(lowest, f));
        }
      }
    }
    visit(0, 0, Infinity, Infinity);
  }

  for (const span of [4, 5]) {
    for (let start = Math.max(1, low); start <= high; start++) {
      search(start, span);
    }
    if (candidates.length) {
      break;
    }
  }
  const chosen = [];
  while (candidates.length && chosen.length < 6) {
    let best = 0;
    for (let i = 1; i < candidates.length; i++) {
      if (candidates[i].score < candidates[best].score) {
        best = i;
      }
    }
    const [next] = candidates.splice(best, 1);
    chosen.push(next.shape);
    for (const item of candidates) {
      const same = item.shape.filter((f, i) => f === next.shape[i] && f >= 0).length;
      item.score += (next.start === item.start ? 5 : 0) + Math.max(0, same - 1) * 3;
    }
  }
  return chosen;
}
