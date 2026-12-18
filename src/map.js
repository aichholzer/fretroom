let scale = null;
let previousScale = null;
const board = document.querySelector('.board');
let mapEditing = false;
function setMapEditing(on) {
  mapEditing = on;
  board.classList.toggle('editing', on);
  setPressed($('editMap'), on);
  $('editMap').innerHTML = icon(on ? 'Check' : 'Pencil');
  $('editMap').append(on ? tr('Done') : tr('Edit'));
  $('editMap').title = on ? tr('Return to playing notes') : tr('Edit the chord on the scale map');
}
$('editMap').onclick = () => {
  stopLoop();
  stop();
  setMapEditing(!mapEditing);
  renderMap();
};

function selectScaleForChord(c) {
  const root = c && scaleRoots.includes(c.root) ? c.root : c ? noteName(pitch(c.root)) : 'C';
  const minor = c?.tones.some((t) => t.degree === 'b3') && !c.tones.some((t) => t.degree === '3');
  const families = minor
    ? ['Natural minor', 'Dorian', 'Harmonic minor', 'Melodic minor', 'Locrian', 'Diminished W/H', 'Minor blues']
    : [
        'Major',
        'Mixolydian',
        'Lydian',
        'Lydian dominant',
        'Phrygian dominant',
        'Whole tone',
        'Altered',
        'Diminished H/W'
      ];
  // The note after a slash specifies the bass. Choose the scale from the chord itself.
  const mask = c?.bass ? (parse(c.root + c.suffix)?.mask ?? c.mask) : (c?.mask ?? 0);
  const family = families.find((type) => {
    const allowed = bits(scaleNotes(root, formulas[type]).map((t) => t.key));
    return (mask & ~allowed) === 0;
  });
  $('tonic').value = root;
  $('family').value = family || families[0];
}

function updateScale(preserveRange = false, low = scale?.range?.low) {
  stop();
  const root = $('tonic').value;
  const type = $('family').value;
  const tones = scaleNotes(root, formulas[type]);
  const ranges = scalePositions(tones, tuning);
  const range = preserveRange ? ranges.find((p) => p.low === low) : null;
  scale = { root, type, tones, ranges, range };
  $('customSteps').hidden = type !== 'Custom';
  if (type === 'Custom') {
    const active = formulas.Custom.split(' ');
    for (const button of $('customSteps').children) {
      setPressed(button, active.includes(button.dataset.degree));
    }
  }
  buildScaleChords();
  renderPositions();
  render();
  if (range || preserveRange) {
    focusRange(range);
  }
}

function renderPositions() {
  const positions = $('positions');
  positions.replaceChildren();
  function addRange(r) {
    const b = document.createElement('button');
    b.textContent = r ? `${r.low}–${r.high}` : tr('All frets');
    b.setAttribute('aria-label', r ? tr('Frets {0} to {1}', r.low, r.high) : tr('All frets'));
    b.onclick = () => {
      stop();
      scale.range = r;
      renderNeck();
      focusRange(r);
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    positions.append(b);
  }
  addRange(null);
  for (const r of scale.ranges) {
    if (r.high - r.low < scaleLimit) {
      addRange(r);
    }
  }
}

function focusRange(range) {
  const viewport = $('scroll');
  if (!range || range.low === 0) {
    viewport.scrollLeft = 0;
    return;
  }
  const left = $(`s0f${range.low}`).offsetLeft + 9;
  const right = $(`s0f${range.high}`);
  viewport.scrollLeft = Math.max(0, (left + right.offsetLeft + right.offsetWidth + 9 - viewport.clientWidth) / 2);
}

function relativeDegree(root, spelled, key) {
  const degree = (letters.indexOf(spelled[0]) - letters.indexOf(root[0]) + 7) % 7;
  const delta = pc(key - pitch(root) - majorSteps[degree] + 6) - 6;
  if (Math.abs(delta) > 1) {
    return chromatic.split(' ')[pc(key - pitch(root))];
  }
  return (delta < 0 ? 'b' : delta > 0 ? '#' : '') + (degree + 1);
}

function renderMap() {
  const { root, type, tones, range, ranges } = scale;
  selectChordButton();
  const keys = [...new Set(pitches(shape, tuning).map(pc))];
  const { chordNotes, outside, degree } = compareScale(current, keys, tones, manual);
  const chordKeys = chordNotes.map((t) => t.key);
  const scaleName = scaleLabel(root, type);
  const fit = $('fit');
  fit.classList.toggle('foreign', !!outside.length);
  if (!keys.length) {
    fit.textContent = mapEditing ? tr('Tap a fret to add a chord note') : scaleName;
  } else if (outside.length) {
    fit.textContent =
      tr('{0} outside {1}', outside.map((t) => pretty(t.name)).join(', '), scaleName) +
      (degree ? ` · ${pretty(degree)}` : '');
  } else {
    const match = current
      ? tr('{0} fits {1}', pretty(current.symbol), scaleName)
      : keys.length === 1
        ? tr('Note fits {0}', scaleName)
        : tr('Notes fit {0}', scaleName);
    fit.textContent = match + (degree ? ' · ' + pretty(degree) : '');
  }
  const row = $('scaleNotes');
  row.replaceChildren();
  tones.forEach((tone, index) => {
    const b = document.createElement('button');
    b.textContent = pretty(intervals ? tone.degree : tone.name);
    b.classList.toggle('tonic', tone.degree === '1');
    b.classList.toggle('shared', chordKeys.includes(tone.key));
    b.title =
      `${pretty(tone.name)} · ${pretty(tone.degree)}` + (chordKeys.includes(tone.key) ? ' · ' + tr('Chord tone') : '');
    b.setAttribute('aria-label', tr('Play {0}, interval {1}', pretty(tone.name), pretty(tone.degree)));
    b.onclick = () => play('note', (range || ranges[0]).steps[index]);
    if (playback?.mode === 'runScale' && playback.step % tones.length === index) {
      b.setAttribute('aria-current', 'step');
    }
    row.append(b);
  });
  [...$('positions').children].forEach((b, n) => setPressed(b, n === 0 ? !range : ranges[n - 1] === range));
  [...$('numbers').children].forEach((number, n) =>
    number.classList.toggle('emphasis', !!range && n + 1 >= range.low && n + 1 <= range.high)
  );
  for (const i of strings) {
    for (let f = 0; f <= scaleLimit; f++) {
      const b = $(`s${i}f${f}`);
      const key = pc(tuning[i] + f);
      const tone = tones.find((t) => t.key === key);
      const active = shape[i] === f;
      const shared = chordKeys.includes(key);
      const spelled = tone?.name ?? (active ? chordNotes.find((t) => t.key === key)?.name : null) ?? notes[key];
      const name = pretty(spelled);
      const degreeLabel = pretty(tone?.degree ?? relativeDegree(root, spelled, key));
      const label = intervals ? degreeLabel : name;
      const kind = !tone ? (mapEditing && active ? 'foreign' : '') : tone.degree === '1' ? 'tonic' : 'scale';
      b.classList.toggle('shared', !!tone && shared);
      b.classList.toggle('voiced', active && !!kind);
      const away = range && (f < range.low || f > range.high);
      b.dataset.kind = kind;
      b.classList.toggle('away', !!away);
      const mark = f === 0 ? b.lastElementChild : b.firstElementChild;
      if (f === 0) {
        b.dataset.fret = shape[i];
        b.classList.remove('interval', 'is-root');
        b.firstElementChild.textContent = intervals ? stringName(tuning, i) : String(6 - i);
      }
      mark.textContent = kind ? label : f === 0 ? name : '';
      mark.dataset.preview = label;
      mark.classList.toggle('compact', label.length >= 3);
      if (mapEditing) {
        setPressed(b, active);
      } else {
        b.removeAttribute('aria-pressed');
      }
      b.title = `${name} · ${tone ? tr('Scale degree {0}', degreeLabel) : tr('Outside scale')}${shared ? ' · ' + tr('Chord tone') : ''}`;
      const detail = f ? tr('fret {0}', f) : tr('Open');
      const action = mapEditing ? (active ? tr('tap to mute') : '') : tr('tap to play');
      b.setAttribute('aria-label', [tr('String {0}', 6 - i), detail, b.title, action].filter(Boolean).join(', '));
      if (f) {
        b.tabIndex = f === (range ? Math.max(1, range.low) : Math.max(shape[i], 1)) ? 0 : -1;
      }
    }
  }
}

function scaleSettings() {
  if (!scale) {
    return previousScale;
  }
  return {
    root: scale.root,
    type: scale.type,
    custom: scale.type === 'Custom' ? formulas.Custom : null,
    position: scale.range?.low ?? null
  };
}

function setScaleVisible(on) {
  stop();
  setMapEditing(false);
  if (on && !previousScale) {
    selectScaleForChord(current);
  }
  board.classList.toggle('mapping', on);
  $('scales').setAttribute('aria-expanded', String(on));
  $('scaleBar').hidden = $('scaleDetails').hidden = $('fit').hidden = !on;
  $('chordLegend').hidden = on;
  if (on) {
    board.classList.toggle('scale-only', !$('overlay').checked);
    updateScale(true, previousScale?.position);
  } else {
    previousScale = scaleSettings();
    scale = null;
    board.classList.remove('scale-only');
    board.querySelectorAll('[data-kind]').forEach((b) => {
      delete b.dataset.kind;
      b.classList.remove('away', 'voiced', 'shared');
      if (b.classList.contains('cell')) {
        b.removeAttribute('title');
      }
    });
    render();
  }
  if (!scale?.range) {
    showShape();
  }
}

for (const note of scaleRoots) {
  $('tonic').add(new Option(pretty(note), note));
}
for (const name of Object.keys(formulas)) {
  $('family').add(new Option(scaleType(name), name));
}
const allDegrees = chromatic.split(' ');
for (const degree of allDegrees) {
  const b = document.createElement('button');
  b.textContent = pretty(degree);
  b.dataset.degree = degree;
  b.disabled = degree === '1';
  b.onclick = () => {
    const active = formulas.Custom.split(' ');
    formulas.Custom = allDegrees.filter((d) => (d === degree ? !active.includes(d) : active.includes(d))).join(' ');
    updateScale(true);
  };
  $('customSteps').append(b);
}
$('overlay').onchange = () => board.classList.toggle('scale-only', !$('overlay').checked);
$('scales').onclick = () => setScaleVisible(!scale);
$('tonic').onchange = $('family').onchange = () => updateScale(true);
$('runScale').onclick = () => play('runScale');
