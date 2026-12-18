let context;
let playback = null;
const audioLabels = {
  together: 'Play chord',
  ampPreview: 'Play chord',
  ampRiff: 'Play riff',
  arpeggio: 'Arpeggiate',
  runScale: 'Play scale',
  previewOrder: 'Preview'
};

function labelAudio(mode) {
  if (!audioLabels[mode]) {
    return;
  }
  const active = playback?.mode === mode && !!playback.stopLabel;
  const button = $(mode);
  const symbol = active ? 'Square' : mode === 'arpeggio' ? 'AudioLines' : 'Play';
  button.innerHTML = icon(symbol) + '<span></span>';
  button.lastElementChild.textContent = active ? tr('Stop') : tr(audioLabels[mode]);
  if (active) {
    button.setAttribute('aria-label', tr(playback.stopLabel));
  } else {
    button.removeAttribute('aria-label');
  }
}

function stop() {
  if (!playback) {
    return;
  }
  const { timers, output, sources, mode } = playback;
  if (mode === 'runScale') {
    cancelAnimationFrame(playback.frame);
    board.classList.remove('playing-scale');
    $('scaleNotes').querySelector('[aria-current]')?.removeAttribute('aria-current');
  }
  playback = null;
  timers.forEach(clearTimeout);
  document.querySelectorAll('.playing,.vibrating').forEach((node) => node.classList.remove('playing', 'vibrating'));
  if (output) {
    output.gain.setTargetAtTime(0, context.currentTime, 0.007);
    sources.forEach((s) => s.stop(context.currentTime + 0.04));
  }
  labelAudio(mode);
}

// The Web Audio clock decides which one fret is sounding, even after a delayed frame.
function followScale(run, sequence, start, spacing) {
  if (run !== playback) {
    return;
  }
  const elapsed = context.currentTime - start;
  if (elapsed >= (sequence.length + 1) * spacing) {
    stop();
    return;
  }
  const index = Math.min(sequence.length - 1, Math.floor(elapsed / spacing));
  if (index >= 0 && index !== run.step) {
    const { i, f } = sequence[index];
    run.picked?.classList.remove('playing');
    run.picked = $(`s${i}f${f}`);
    run.picked.classList.add('playing');
    run.step = index;
    const strip = $('scaleNotes');
    strip.querySelector('[aria-current]')?.removeAttribute('aria-current');
    strip.children[index % strip.children.length].setAttribute('aria-current', 'step');
  }
  run.frame = requestAnimationFrame(() => followScale(run, sequence, start, spacing));
}

async function audioReady() {
  context ??= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  if (context.state !== 'running') {
    await context.resume();
  }
}

async function play(mode, selection) {
  const riff = mode === 'ampRiff';
  if (mode === 'together' || mode === 'arpeggio' || mode === 'ampPreview' || riff) {
    stopLoop();
  }
  const preview = mode === 'songChord';
  const toggle = mode !== 'note' && !preview && playback?.mode === mode;
  stop();
  if (toggle) {
    return;
  }
  let sequence;
  const pattern = mode === 'arpeggio' ? (selection ?? (arpeggioMode ? picking : null)) : null;
  const ordered = mode === 'previewOrder' || !!pattern;
  if (mode === 'previewOrder') {
    sequence = selection;
  } else if (ordered) {
    sequence = pickingOrder(shape, tuning, pattern.style, pattern.order).map((n) => ({ i: 6 - n, f: shape[6 - n] }));
  } else if (mode === 'runScale') {
    const position = scale.range || scale.ranges[0];
    focusRange(position);
    document.querySelector('.instrument').scrollIntoView({ block: 'nearest' });
    sequence = position.steps;
  } else if (mode === 'note') {
    sequence = [selection];
  } else {
    sequence = (preview ? selection : shape).flatMap((f, i) => (f < 0 ? [] : [{ i, f }]));
  }
  if (!riff && !sequence.length) {
    return;
  }
  const run = (playback = { mode, timers: [], sources: [] });
  try {
    await audioReady();
    if (run !== playback) {
      return;
    }
    const output = (run.output = context.createGain());
    output.connect(guitarOutput());
    if (riff) {
      run.stopLabel = 'Stop riff';
      labelAudio(mode);
      const buffer = await ampRiffBuffer();
      if (run !== playback) {
        return;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(output);
      run.sources.push(source);
      source.start();
      return;
    }
    const start = context.currentTime + 0.045;
    const spacing = ordered ? 30 / tempo : mode === 'runScale' ? 0.32 : mode === 'arpeggio' ? 0.24 : 0;
    run.stopLabel =
      mode === 'runScale' ? 'Stop scale' : ordered || mode === 'arpeggio' ? 'Stop arpeggio' : 'Stop chord';
    labelAudio(mode);
    const buffers = new Map();
    sequence.forEach(({ i, f }, n) => {
      const at = start + n * spacing;
      if (f >= 0) {
        const key = i + 6 * f;
        let source;
        if (buffers.has(key)) {
          source = context.createBufferSource();
          source.buffer = buffers.get(key);
          source.connect(output);
          source.start(at);
        } else {
          source = pluck(context, output, (preview ? tunings.Standard : tuning)[i] + f, at, i);
          buffers.set(key, source.buffer);
        }
        run.sources.push(source);
      }
      if (preview || mode === 'runScale' || (f < 0 && mode !== 'previewOrder')) {
        return;
      }
      const cell = mode === 'previewOrder' ? $('pickList').children[n] : $(`s${i}f${f}`);
      const wire = mode === 'previewOrder' ? $('wire' + i) : $(`string${i}`);
      const delay = (at - context.currentTime) * 1000;
      const light = (on) => {
        cell.classList.toggle('playing', on);
        if (mode === 'previewOrder') {
          lightPick(n, on);
        }
        wire.classList.toggle('vibrating', on);
      };
      run.timers.push(
        setTimeout(() => light(true), delay),
        setTimeout(() => light(false), delay + (ordered ? spacing * 900 : 420))
      );
    });
    if (mode === 'runScale') {
      board.classList.add('playing-scale');
      followScale(run, sequence, start, spacing);
    }
    if (ordered) {
      run.timers.push(
        setTimeout(
          () => {
            if (playback === run) {
              stop();
            }
          },
          (start - context.currentTime + sequence.length * spacing + 0.32) * 1000
        )
      );
      return;
    }
    run.sources.at(-1).onended = () => {
      output.disconnect();
      if (playback === run) {
        stop();
      }
    };
  } catch {
    if (run !== playback) {
      return;
    }
    stop();
    error('Audio is unavailable. Open this page in a browser with Web Audio enabled.');
  }
}
$('together').onclick = () => play('together');
$('arpeggio').onclick = () => {
  const mode = currentPicking();
  play('arpeggio', mode.style === 'strum' ? undefined : mode);
};

function closeMenus() {
  $('tuningMenu').hidden = $('searchMenu').hidden = true;
  $('tuning').setAttribute('aria-expanded', 'false');
  $('search').setAttribute('aria-expanded', 'false');
  $('search').removeAttribute('aria-activedescendant');
}

function tuningName(values) {
  const preset = Object.keys(tunings).find((key) => tunings[key].every((n, i) => n === values[i]));
  return preset === 'Standard' ? tr('Standard tuning') : preset ? tr(preset) : tr('Custom tuning');
}

function applyTuning(values) {
  stopLoop();
  stop();
  error('');
  tuning = values;
  if (manual || !current) {
    readShape();
  } else if (!lookup(current)) {
    const previous = pretty(current.symbol);
    readShape();
    error('No shape found for {0} in this tuning. Kept your fingering and updated the notes.', previous);
  }
  if (scale) {
    updateScale(true);
  }
  renderProgressionRows();
  labelTuning();
  closeMenus();
  $('tuning').focus();
}

function labelTuning() {
  const name = tuningName(tuning);
  $('tuningName').textContent = name;
  $('compactTuning').textContent = name === tr('Standard tuning') ? tr('Standard') : name;
  $('tuning').title = name;
  $('tuning').setAttribute('aria-label', name);
}
labelTuning();
for (const [name, values] of Object.entries(tunings)) {
  const b = document.createElement('button');
  b.className = 'option';
  b.innerHTML = `<span>${values.map((_, i) => stringName(values, i)).join(' ')}</span>${icon('Check')}`;
  b.prepend(tr(name));
  b.onclick = () => applyTuning(values);
  $('presets').append(b);
}
for (let i = 0; i < 6; i++) {
  const select = document.createElement('select');
  select.setAttribute('aria-label', tr('String {0} pitch', 6 - i));
  for (let n = 28; n <= 76; n++) {
    select.add(new Option(pretty(noteName(n)) + (Math.floor(n / 12) - 1), n));
  }
  $('strings').append(select);
}
$('customForm').onsubmit = (e) => {
  e.preventDefault();
  applyTuning([...$('strings').children].map((select) => Number(select.value)));
};
$('tuning').onclick = () => {
  const open = $('tuningMenu').hidden;
  closeMenus();
  if (!open) {
    return;
  }
  $('tuningMenu').hidden = false;
  $('tuningMenu').scrollTop = 0;
  $('tuning').setAttribute('aria-expanded', 'true');
  [...$('strings').children].forEach((select, i) => {
    select.value = tuning[i];
    for (const option of select.options) {
      const midi = Number(option.value);
      const note = midi === tuning[i] ? stringName(tuning, i) : pretty(noteName(midi));
      option.text = note + (Math.floor(midi / 12) - 1);
    }
  });
  [...$('presets').children].forEach((b, i) =>
    setPressed(
      b,
      Object.values(tunings)[i].every((n, j) => n === tuning[j])
    )
  );
};
$('help').onclick = () => {
  closeMenus();
  $('guide').showModal();
};
$('closeGuide').onclick = () => $('guide').close();
$('guide').onclick = (e) => {
  const rect = $('guide').getBoundingClientRect();
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
    $('guide').close();
  }
};

const input = $('search');
function searchPlaceholder() {
  const width = input.clientWidth;
  input.placeholder = width < 160 ? tr('Search') : width < 240 ? tr('Find chord') : tr('Find a chord, e.g. Am7');
}
new ResizeObserver(searchPlaceholder).observe(input);
let results = [],
  highlight = -1;
function activate(index) {
  highlight = index;
  [...$('suggestions').children].forEach((b, i) => b.setAttribute('aria-selected', String(i === highlight)));
  if (index >= 0) {
    input.setAttribute('aria-activedescendant', `option${index}`);
    $('suggestions').children[index].scrollIntoView({ block: 'nearest' });
  } else {
    input.removeAttribute('aria-activedescendant');
  }
}

function suggest() {
  closeMenus();
  const value = chordQuery(input.value);
  const exact = parse(value);
  const root = value.match(/^([a-gA-G])([#b♯♭]?)/);
  results = [];
  if (!value) {
    results = ['C', 'Am', 'G', 'D', 'Em7', 'Fmaj7'].map(parse);
  } else if (root) {
    const tonic = root[1].toUpperCase() + root[2].replace('♭', 'b').replace('♯', '#');
    const search = value
      .slice(root[0].length)
      .toLowerCase()
      .replaceAll(' ', '')
      .replaceAll('♯', '#')
      .replaceAll('♭', 'b');
    const localSearch = searchText(search);
    if (exact) {
      results.push(exact);
    }
    for (const q of ['', 'm', '7', 'maj7', 'm7', 'sus4', 'add9', ...Object.keys(qualities)]) {
      if (results.length >= 6) {
        break;
      }
      if (search === 'm') {
        const family = exact?.suffix === 'm' ? 'minor' : 'major';
        if (!qualities[q][0].startsWith(family)) {
          continue;
        }
      } else if (
        !q.toLowerCase().startsWith(search) &&
        !qualities[q][0].replaceAll(' ', '').startsWith(search) &&
        !searchText(tr(qualities[q][0])).startsWith(localSearch)
      ) {
        continue;
      }
      if (!results.some((r) => r.suffix === q)) {
        results.push(chord(tonic, q));
      }
    }
  }
  $('suggestions').replaceChildren();
  $('searchHint').textContent = !results.length
    ? tr('Try C, F#m7, B♭maj9, or D/F#')
    : !value
      ? tr('Common chords')
      : tr('Matching chords');
  results.forEach((c, i) => {
    const b = document.createElement('div');
    b.className = 'option';
    b.setAttribute('role', 'option');
    b.id = `option${i}`;
    b.innerHTML = `<strong></strong><span></span>${icon('CornerDownLeft')}`;
    b.firstElementChild.textContent = pretty(c.symbol);
    b.children[1].textContent = chordLabel(c);
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => submit(c);
    $('suggestions').append(b);
  });
  $('searchMenu').hidden = false;
  input.setAttribute('aria-expanded', 'true');
  activate(exact ? 0 : -1);
}

function submit(c) {
  if (!c) {
    suggest();
    $('searchHint').textContent = tr('Choose a suggestion or try a chord like F#m7 or C/E.');
    input.focus();
    return;
  }
  closeMenus();
  input.blur();
  if (lookup(c)) {
    input.value = '';
    if (scale) {
      selectScaleForChord(c);
      updateScale();
      showShape();
    }
  }
}
$('searchForm').onsubmit = (e) => {
  e.preventDefault();
  submit(results[highlight] || parse(chordQuery(input.value)));
};
input.onfocus = input.oninput = suggest;
input.onclick = () => {
  if ($('searchMenu').hidden) {
    suggest();
  }
};
input.onkeydown = (e) => {
  if (['ArrowDown', 'ArrowUp'].includes(e.key) && results.length) {
    e.preventDefault();
    activate(
      e.key === 'ArrowDown' ? (highlight + 1) % results.length : highlight <= 0 ? results.length - 1 : highlight - 1
    );
  }
};
function outside(e) {
  if (!$('searchForm').contains(e.target) && !$('tuningArea').contains(e.target)) {
    closeMenus();
  }
}
document.addEventListener('pointerdown', outside);
document.addEventListener('focusin', outside);
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.altKey || e.metaKey || e.ctrlKey) {
    return;
  }
  if (e.key === 'Escape') {
    if (!$('tuningMenu').hidden) {
      $('tuning').focus();
    }
    closeMenus();
    disconnectInput();
    stopLoop();
    stop();
    input.blur();
  }
  if (e.target.matches('input,select')) {
    return;
  }
  if (e.key === '/') {
    e.preventDefault();
    input.focus();
    input.select();
  }
  if (e.code === 'Space' && !e.target.closest('button')) {
    e.preventDefault();
    if (!e.repeat) {
      play('together');
    }
  }
});

function refreshLanguage() {
  closeMenus();
  labelTuning();
  searchPlaceholder();
  const presets = Object.keys(tunings);
  [...$('presets').children].forEach((button, i) => {
    button.firstChild.data = tr(presets[i]);
  });
  [...$('strings').children].forEach((select, i) => {
    select.setAttribute('aria-label', tr('String {0} pitch', 6 - i));
  });
  for (const option of $('family').options) {
    option.text = scaleType(option.value);
  }
  if (scale) {
    setMapEditing(mapEditing);
    const scroll = $('scaleChords').scrollTop;
    buildScaleChords($('chordFilter').value);
    $('scaleChords').scrollTop = scroll;
    renderPositions();
  }
  syncPatternOptions(styles, picking);
  patternMenu.options[0].text = tr('Saved patterns');
  updatePatternForm();
  translateSteps();
  renderChoices();
  render();
  for (const mode of Object.keys(audioLabels)) {
    labelAudio(mode);
  }
  setLoopButtons(!!backing);
  translateAmp();
  translateSongbook();
  error(...errorText);
}

buildNeck();
lookup(parse('Cadd9'));

// Reframe the chosen frets when the voicings column changes the available width.
new ResizeObserver(() => {
  if (scale?.range) {
    focusRange(scale.range);
  } else {
    showShape();
  }
}).observe($('scroll'));
