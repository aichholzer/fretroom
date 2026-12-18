const $ = (id) => document.getElementById(id);
initialiseLanguage();

const icon = (name) => `<svg class="icon i-${name}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const setPressed = (button, value) => button.setAttribute('aria-pressed', String(value));
const strings = [5, 4, 3, 2, 1, 0];
const stringWeights = [4.5, 3.8, 3.2, 2.35, 1.8, 1.3];
let tuning = tunings.Standard;
let current = null;
let shape = Array(6).fill(-1);
let voicings = [];
let manual = false;
let intervals = false;

function buildNeck() {
  const frets = Array.from({ length: scaleLimit }, (_, i) => i + 1);
  $('neck').style.setProperty(
    '--columns',
    frets
      .slice(0, lastFret)
      .map((f) => `${2 ** (-f / 16)}fr`)
      .join(' ')
  );
  $('wires').innerHTML = frets
    .map((f) => {
      const count = f % 12 === 0 ? 2 : Number([3, 5, 7, 9].includes(f % 12));
      return `<div class="fret-wire">${'<i class="inlay"></i>'.repeat(count)}</div>`;
    })
    .join('');
  $('numbers').innerHTML = frets.map((f) => `<span>${f}</span>`).join('');
  for (const i of strings) {
    const head = document.createElement('button');
    head.className = 'head';
    head.id = `s${i}f0`;
    head.innerHTML = '<span class="label"></span><span class="indicator"></span>';
    $('heads').append(head);
    const row = document.createElement('div');
    row.id = `string${i}`;
    row.className = i < 3 ? 'course wound' : 'course';
    row.style.setProperty('--weight', stringWeights[i] + 'px');
    $('frets').append(row);
    for (let fret = 0; fret <= scaleLimit; fret++) {
      const button = fret === 0 ? head : document.createElement('button');
      if (fret) {
        button.className = 'cell';
        button.id = `s${i}f${fret}`;
        button.innerHTML = '<span class="marker"></span>';
        row.append(button);
      }
      button.onclick = () => (scale && !mapEditing ? play('note', { i, f: fret }) : edit(i, fret));
      button.onkeydown = (e) => {
        const delta = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
        if (delta) {
          e.preventDefault();
          $(`s${i + delta[0]}f${fret + delta[1]}`)?.focus();
        }
      };
    }
  }
}

function renderNeck() {
  board.classList.toggle('extended', !!scale || Math.max(...shape) > lastFret);
  const canLabel = !!current || !!scale;
  $('showDegrees').disabled = !canLabel;
  setPressed($('showNotes'), !intervals || !canLabel);
  setPressed($('showDegrees'), intervals && canLabel);
  $('editMap').hidden = !scale;
  $('clear').hidden = !!scale;
  if (scale) {
    renderMap();
    return;
  }
  for (const i of strings) {
    const position = shape[i];
    const head = $(`s${i}f0`);
    head.dataset.fret = position;
    head.firstElementChild.textContent = stringName(tuning, i);
    head.lastElementChild.innerHTML = position < 0 ? icon('X') : '';
    for (let f = 0; f <= scaleLimit; f++) {
      const cell = $(`s${i}f${f}`);
      const key = pc(tuning[i] + f);
      const tone = current?.tones.find((t) => t.key === key);
      const name = f === 0 ? stringName(tuning, i) : pretty(tone?.name ?? notes[key]);
      const label = intervals && tone ? pretty(tone.degree) : name;
      const active = f === position;
      const detail = f === 0 ? tr('Open') : tr('fret {0}', f);
      const action = active ? tr('tap to mute') : f === 0 && position < 0 ? tr('Muted') : '';
      cell.classList.toggle('is-root', active && tone?.degree === '1');
      cell.setAttribute('aria-label', [tr('String {0}', 6 - i), detail, name, action].filter(Boolean).join(', '));
      setPressed(cell, active);
      if (f === 0) {
        cell.title = tr('String {0}', 6 - i) + ' · ' + (active ? tr('Mute {0}', name) : tr('Open {0}', name));
        if (active && intervals && tone) {
          cell.lastElementChild.textContent = label;
        }
        cell.classList.toggle('interval', active && intervals && tone != null);
      } else {
        cell.firstElementChild.dataset.preview = name;
        cell.firstElementChild.textContent = active ? label : '';
        cell.firstElementChild.classList.toggle('compact', label.length >= 3);
        cell.tabIndex = f === Math.max(position, 1) ? 0 : -1;
      }
    }
  }
}

function diagram(frets, c, stringsTuning = tuning) {
  const max = Math.max(...frets);
  const base = max <= 4 ? 1 : firstFret(frets);
  const rows = Math.max(4, max - base + 1);
  const dy = 60 / rows;
  const x = (n) => 16 + n * 14;
  const y = (n) => 20 + n * dy;
  const root = pitch(c.root);
  let lines = '',
    dots = '';
  for (let j = 0; j <= rows; j++) {
    lines += `M16 ${y(j)}h70`;
  }
  frets.forEach((f, i) => {
    lines += `M${x(i)} 20v60`;
    const isRoot = pc(stringsTuning[i] + f) === root;
    const colour = isRoot ? 'var(--accent)' : 'currentColor';
    if (f < 0) {
      dots += `<path d="M${x(i) - 2.4} 6l4.8 5m0-5l-4.8 5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/>`;
    } else if (f === 0) {
      dots += `<circle cx="${x(i)}" cy="8.5" r="3" stroke="${colour}" stroke-width="1.5" fill="none"/>`;
    } else {
      dots += `<circle cx="${x(i)}" cy="${y(f - base + 0.5)}" r="5.1" fill="${colour}"/>`;
    }
  });
  const nut =
    base === 1
      ? '<path d="M15.5 20h71" stroke="currentColor" stroke-width="3"/>'
      : `<text x="8" y="${y(0.5) + 3.5}" fill="var(--muted)" font-size="10" font-weight="700" text-anchor="end">${base}</text>`;
  return `<svg class="diagram" viewBox="-3 0 108 84" aria-hidden="true"><path d="${lines}" stroke="currentColor" opacity=".45" stroke-width="1"/>${nut}${dots}</svg>`;
}

function voicingButton(c, frets, i, select) {
  const b = document.createElement('button');
  b.className = 'voicing';
  b.innerHTML = diagram(frets, c) + `<span class="pattern">${fingering(frets)}</span>` + icon('Check');
  b.title = tr('Voicing {0}, {1}', i + 1, fingering(frets));
  b.onclick = () => select(i);
  return b;
}

function renderChoices() {
  $('choices').replaceChildren(...voicings.map((frets, i) => voicingButton(current, frets, i, choose)));
  $('empty').textContent = tr(
    'Tap a fret to select a note. Tap a string name to play it open. Tap either again to mute it.'
  );
  updateVoicingView();
}

function render() {
  const sounding = pitches(shape, tuning);
  const keys = [...new Set(sounding.map(pc))];
  let name, description;
  if (current) {
    name = pretty(current.symbol);
    description = chordLabel(current);
  } else if (keys.length === 0) {
    name = tr('New chord');
    description = scale ? tr('Choose a scale chord') : tr('Tap a fret or a string name');
  } else if (keys.length === 1) {
    name = pretty(notes[keys[0]]);
    description = tr('Single note');
  } else if (keys.length === 2) {
    const bass = pc(Math.min(...sounding));
    const diff = pc(keys.find((k) => k !== bass) - bass);
    name = [
      '',
      tr('Minor 2nd'),
      tr('Major 2nd'),
      tr('Minor 3rd'),
      tr('Major 3rd'),
      tr('Perfect 4th'),
      tr('Tritone'),
      tr('Perfect 5th'),
      tr('Minor 6th'),
      tr('Major 6th'),
      tr('Minor 7th'),
      tr('Major 7th')
    ][diff];
    description = tr('Two-note interval');
  } else {
    name = language === 'en' ? 'Custom' : tr('Custom chord');
    description = tr('No exact chord match');
  }
  $('addCurrent').disabled = !current;
  $('addCurrent').querySelector('span').textContent =
    current && name.length <= 10 ? tr('Add {0}', name) : tr('Add chord');
  $('addCurrent').title = current
    ? tr('Add this fingering to the progression')
    : tr('Choose a recognised chord to add it');
  $('addHint').textContent = scale
    ? tr('Or use + beside a scale chord.')
    : current
      ? $('addCurrent').title
      : tr('Find a chord or select notes on the fretboard.');
  $('name').textContent = name;
  $('name').className = name.length >= 9 ? 'small' : name.length > 6 ? 'long' : '';
  $('fullName').textContent = description;
  const tones = current?.tones.filter((t) => keys.includes(t.key)) || keys.map((key) => ({ name: notes[key] }));
  $('tones').replaceChildren(
    ...tones.map((t) => {
      const span = document.createElement('span');
      span.textContent = pretty(t.name);
      if (t.degree === '1') {
        span.className = 'is-root';
      }
      if (t.degree) {
        span.title = pretty(t.degree);
      }
      return span;
    })
  );
  renderNeck();
  if (arpeggioMode) {
    showPickingOrder();
  }
  $('arpeggio').disabled = $('together').disabled = !sounding.length;
  $('clear').disabled = !sounding.length;
  const selected = voicings.indexOf(shape);
  $('voiceCount').textContent = selected < 0 ? '' : `${selected + 1} / ${voicings.length}`;
  [...$('choices').children].forEach((b, i) => setPressed(b, i === selected));
}

function choose(i) {
  stopLoop();
  stop();
  manual = false;
  shape = voicings[i];
  render();
  showShape();
}

function showShape() {
  if (scale?.range && shape.every((f) => f <= 0 || (f >= scale.range.low && f <= scale.range.high))) {
    focusRange(scale.range);
    return;
  }
  // Keep the entire fingering visible on a narrow screen.
  const last = Math.max(...shape);
  const viewport = $('scroll');
  const end = last > 0 ? $(`s0f${last}`) : null;
  const edge = end ? end.offsetLeft + end.offsetWidth + 9 : 0;
  if (!end || edge <= viewport.clientWidth) {
    viewport.scrollLeft = 0;
  } else {
    const first = $(`s0f${firstFret(shape)}`).offsetLeft + 9;
    viewport.scrollLeft = Math.min(first, Math.max(0, (first + edge - viewport.clientWidth) / 2));
  }
}

function shapesFor(c, fromScale = false) {
  const found = findShapes(c, tuning);
  if (fromScale && scale?.range) {
    const { low, high } = scale.range;
    let local = findShapes(c, tuning, scale.range);
    if (!local.length) {
      local = findShapes(c, tuning, { low: Math.max(0, low - 1), high: Math.min(scaleLimit, high + 1) });
    }
    if (local.length) {
      const preferred = local[0];
      const index = found.findIndex((s) => fingering(s) === fingering(preferred));
      if (index >= 0) {
        found.splice(index, 1);
      }
      found.unshift(preferred);
      if (found.length > 6) {
        found.pop();
      }
    }
  }
  return found;
}

function displayChord(c, found, index = 0) {
  current = c;
  voicings = found;
  shape = found[index];
  manual = false;
  renderChoices();
  render();
}

function lookup(c, fromScale = false) {
  const found = shapesFor(c, fromScale);
  if (!found.length) {
    error('No playable shape for {0} within 12 frets. Try another tuning or a simpler chord.', pretty(c.symbol));
    return false;
  }
  error('');
  stopLoop();
  stop();
  if (scale) {
    setMapEditing(false);
  }
  displayChord(c, found);
  showShape();
  return true;
}

function readShape() {
  current = identify(shape, tuning);
  manual = true;
  voicings = [];
  if (current) {
    const alternatives = findShapes(current, tuning).filter((s) => fingering(s) !== fingering(shape));
    voicings = [shape, ...alternatives.slice(0, 5)];
  }
  renderChoices();
  render();
}

function edit(i, f) {
  stopLoop();
  stop();
  error('');
  shape = [...shape];
  shape[i] = shape[i] === f ? -1 : f;
  readShape();
  if (shape[i] >= 0) {
    play('note', { i, f });
  }
}

let errorText = [''];
function error(key, ...args) {
  errorText = [key, ...args];
  const message = tr(key, ...args);
  $('error').textContent = message;
  $('error').hidden = !message;
  $('stageError').textContent = message;
  $('stageError').hidden = !message;
}
$('showNotes').onclick = () => {
  intervals = false;
  renderNeck();
};
$('showDegrees').onclick = () => {
  intervals = true;
  renderNeck();
};
$('clear').onclick = () => {
  stopLoop();
  stop();
  error('');
  shape = Array(6).fill(-1);
  focusRange(scale?.range);
  readShape();
};
$('next').onclick = () => choose((voicings.indexOf(shape) + 1) % voicings.length);
$('prev').onclick = () => choose((voicings.indexOf(shape) + voicings.length - 1) % voicings.length);
