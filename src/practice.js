let arrangement = new Arrangement();
let progression = [];
let writing = false;
let backing = null;
let draggedStep = -1;
let tempo = 90;
let defaultBeats = 0;
let arpeggioMode = false;
const signatures = [
  '2/2',
  '3/2',
  '4/2',
  '2/4',
  '3/4',
  '4/4',
  '5/4',
  '6/4',
  '7/4',
  '8/4',
  '9/4',
  '12/4',
  '2/8',
  '3/8',
  '4/8',
  '5/8',
  '6/8',
  '7/8',
  '8/8',
  '9/8',
  '10/8',
  '11/8',
  '12/8',
  '15/8'
];
for (const signature of signatures) {
  $('meter').add(new Option(signature, signature));
}
$('meter').value = '4/4';

const barLength = () => parseInt($('meter').value, 10);
// Zero keeps a chord at one bar when the time signature changes.
const stepLength = (entry) => entry.beats || barLength();
const beatOptions = document.createElement('select');
function renderBeatOptions() {
  beatOptions.replaceChildren(new Option(tr('1 bar'), '0'));
  for (let n = 1; n <= 64; n++) {
    beatOptions.add(new Option(beatCount(n), n));
  }
  const mixed = new Option(tr('Mixed'), '');
  mixed.disabled = true;
  $('beats').replaceChildren(mixed, ...[...beatOptions.options].map((opt) => opt.cloneNode(true)));
  labelBar();
}
renderBeatOptions();

const editableSteps = () => (writing ? arrangement.current.steps : progression);

function syncLengths() {
  const steps = editableSteps();
  const first = steps[0]?.beats ?? defaultBeats;
  $('beats').value = steps.every((e) => e.beats === first) ? String(first) : '';
  const total = progression.reduce((count, e) => count + stepLength(e), 0);
  $('steps').title = total === 1 ? tr('1 beat in the progression') : tr('{0} beats in the progression', total);
}

function setPattern(arpeggio) {
  arpeggioMode = arpeggio;
  setPressed($('strum'), !arpeggio);
  setPressed($('pick'), arpeggio);
  $('pickingTools').hidden = !arpeggio;
  refreshDefaultPicking();
}

function labelBar() {
  const barLabel = tr('1 bar') + ' (' + barLength() + ')';
  beatOptions.options[0].text = barLabel;
  $('beats').options[1].text = barLabel;
}

function showMeter() {
  const length = barLength();
  labelBar();
  const compound = $('meter').value.endsWith('/8') && length > 3 && length % 3 === 0;
  const pulse = $('barPulse');
  pulse.replaceChildren();
  for (let n = 0; n < length; n++) {
    const dot = document.createElement('i');
    if (compound && n > 0 && n % 3 === 0) {
      dot.className = 'group';
    }
    pulse.append(dot);
  }
  syncLengths();
}
showMeter();

function setTempo(value) {
  if (Number.isFinite(value)) {
    const next = Math.max(30, Math.min(240, Math.round(value)));
    if (next !== tempo) {
      backing?.engine?.setTempo(next);
    }
    tempo = next;
  }
  $('tempo').value = tempo;
  $('slower').disabled = tempo === 30;
  $('faster').disabled = tempo === 240;
}

function updateStepVoicings(entry, report = true) {
  if (entry.tuning.some((note, i) => note !== tuning[i])) {
    const prior = entry.shapes[entry.voice];
    entry.shapes = shapesFor(entry.chord, true);
    entry.voice = prior
      ? Math.max(
          0,
          entry.shapes.findIndex((s) => fingering(s) === fingering(prior))
        )
      : 0;
    entry.tuning = tuning;
  }
  if (entry.shapes.length) {
    return true;
  }
  if (!report) {
    return false;
  }
  error('No playable shape for {0} in this tuning. Change tuning or remove that chord.', pretty(entry.chord.symbol));
  return false;
}

function stopLoop() {
  if (!backing) {
    return;
  }
  backing.engine?.stop();
  backing = null;
  $('steps').querySelector('[aria-current]')?.removeAttribute('aria-current');
  $('sections').querySelector('[aria-current]')?.removeAttribute('aria-current');
  $('barPulse').querySelector('.now')?.classList.remove('now');
  setLoopButtons(false);
  markVoicingRow(-1);
  highlightCard(-1);
  $('sectionCue').textContent = '';
  $('practice').classList.remove('running');
}

function markBeat(index, beat, barBeat) {
  $('barPulse').querySelector('.now')?.classList.remove('now');
  $('barPulse').children[barBeat]?.classList.add('now');
  const el = $('steps').children[index];
  if (el.getAttribute('aria-current') !== 'step') {
    $('steps').querySelector('[aria-current]')?.removeAttribute('aria-current');
    el.setAttribute('aria-current', 'step');
    const list = $('steps');
    if (writing) {
      markPlayingSection(index);
    }
    if (
      !el.hidden &&
      (el.offsetTop < list.scrollTop || el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
    ) {
      list.scrollTop = el.offsetTop - (list.clientHeight - el.offsetHeight) / 2;
    }
    const entry = progression[index];
    displayChord(entry.chord, entry.shapes, entry.voice);
    if (!scale && !stage.open) {
      showShape();
    }
    markVoicingRow(index);
  }
  const fraction = (beat + 1) / stepLength(progression[index]);
  el.style.setProperty('--fraction', fraction);
  $('progressionRows').children[index]?.style.setProperty('--fraction', fraction);
  highlightCard(index, fraction);
  if (stage.open) {
    showSection(index, beat);
  }
}

function playSteps(entries, onBeat, onCount = null, onEnd = null) {
  const sequence = entries.map((entry) => ({
    shape: entry.shapes[entry.voice],
    beats: stepLength(entry),
    picking: entry.picking
  }));
  return startBacking(
    context,
    sequence,
    tuning,
    tempo,
    $('meter').value,
    arpeggioMode,
    onBeat,
    picking.style,
    picking.order,
    onCount,
    guitarOutput(),
    onEnd
  );
}

async function playLoop(countIn = false) {
  stopLoop();
  if (!progression.length) {
    return;
  }
  stop();
  error('');
  if (!progression.every((entry) => updateStepVoicings(entry))) {
    return;
  }
  setMapEditing(false);
  setTempo($('tempo').valueAsNumber);
  const run = (backing = {});
  setLoopButtons(true);
  $('practice').classList.add('running');
  try {
    await audioReady();
    if (run !== backing) {
      return;
    }
    const count = (beat) => {
      $('sectionCue').textContent = tr('Count in · {0} of {1}', beat, barLength());
    };
    run.engine = playSteps(progression, markBeat, countIn ? count : null);
  } catch {
    stopLoop();
    error('Could not play the progression. Check that your browser allows audio.');
  }
}

function makeStep(c, beats = defaultBeats) {
  const useCurrent = current?.symbol === c.symbol && (!manual || current === c);
  const shapes = useCurrent ? [...voicings] : shapesFor(c, true);
  const voice = useCurrent ? Math.max(0, shapes.indexOf(shape)) : 0;
  return { chord: c, shapes, voice, tuning, beats, picking: null };
}

function insertStep(item, anchor, before = false) {
  error('');
  if (!updateStepVoicings(item)) {
    return;
  }
  const section = writing ? arrangement.current : arrangement.sections.at(-1);
  const index = arrangement.place(item, section, anchor, before);
  byStep = true;
  renderSteps(tr('{0} added at position {1}.', pretty(item.chord.symbol), index + 1));
  return index;
}

function addStep(c) {
  if (insertStep(makeStep(c)) !== undefined) {
    $('steps').scrollTop = $('steps').scrollHeight;
  }
}

function moveStep(from, to) {
  if (from === to || from < 0 || to < 0 || to >= progression.length || $('steps').children[to].hidden) {
    return;
  }
  const item = progression[from];
  arrangement.moveStep(from, to);
  renderSteps(tr('{0} moved to position {1}.', pretty(item.chord.symbol), to + 1));
  $('steps').children[to].querySelector('.step-chord').focus({ preventScroll: true });
}

function renderSteps(message) {
  progression = arrangement.sections.flatMap((section) => section.steps);
  $('stepNotice').textContent = message;
  drawSteps();
  if (backing) {
    playLoop();
  }
}

function drawSteps() {
  const list = $('steps');
  list.replaceChildren();
  $('loop').disabled = $('saveLoop').disabled = !progression.length;
  if (!progression.length && !arrangement.named) {
    nameProgression('');
  }
  progression.forEach((entry, index) => {
    const name = pretty(entry.chord.symbol);
    const item = document.createElement('li');
    item.className = 'loop-item';
    item.classList.toggle('wide', name.length > 5);
    item.draggable = true;
    const button = (label, draw, action) => {
      const control = document.createElement('button');
      control.title = label;
      control.setAttribute('aria-label', label);
      control.innerHTML = draw;
      control.onclick = action;
      item.append(control);
      return control;
    };
    const id = tr('{0} at position {1}', name, index + 1);
    button(tr('Move {0} left', id), icon('ChevronLeft'), () => moveStep(index, index - 1));
    const preview = button(tr('Play {0}', id), '', () => {
      if (!updateStepVoicings(entry)) {
        return;
      }
      stopLoop();
      setMapEditing(false);
      displayChord(entry.chord, entry.shapes, entry.voice);
      showShape();
      previewStep(entry);
    });
    preview.textContent = name;
    preview.className = 'step-chord';
    preview.title = tr('Play this chord. Drag or use the arrow keys to reorder.');
    preview.onkeydown = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        moveStep(index, index + (e.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    button(tr('Move {0} right', id), icon('ChevronRight'), () => moveStep(index, index + 1));
    const length = beatOptions.cloneNode(true);
    length.value = String(entry.beats);
    length.className = 'step-length';
    length.title = tr('Beats for {0}', id);
    length.setAttribute('aria-label', length.title);
    length.onchange = () => {
      entry.beats = Number(length.value);
      syncLengths();
      if (writing) {
        updateSectionLengths();
      }
      updateRowDuration(index);
      if (backing) {
        playLoop();
      }
    };
    const wrap = document.createElement('span');
    wrap.className = 'duration';
    wrap.innerHTML = icon('ChevronDown');
    wrap.prepend(length);
    item.append(wrap);
    item.onpointerdown = (event) => {
      item.draggable = !event.target.closest('select, label');
    };
    button(tr('Remove {0}', id), icon('X'), () => {
      const { section, offset } = arrangement.locate(index);
      section.steps.splice(offset, 1);
      renderSteps(tr('{0} removed.', name));
      if (writing && !section.steps.length) {
        $('sectionName').focus();
      } else {
        const last = writing ? arrangement.start + section.steps.length : progression.length;
        list.children[Math.min(index, last - 1)]?.querySelector('.step-chord').focus({ preventScroll: true });
      }
    }).className = 'remove-step';
    const playback = stepPickingControl(entry, index, id);
    playback.prepend(stepSelector(id, index));
    item.append(playback);
    item.ondragstart = (e) => {
      draggedStep = index;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', name);
    };
    item.ondragover = (e) => {
      if (draggedStep >= 0 && draggedStep !== index) {
        e.preventDefault();
        item.classList.add('target');
      }
    };
    item.ondragleave = () => item.classList.remove('target');
    item.ondragend = () => {
      draggedStep = -1;
    };
    item.ondrop = (e) => {
      e.preventDefault();
      moveStep(draggedStep, index);
      draggedStep = -1;
    };
    list.append(item);
  });
  renderSongwriter();
  renderProgressionRows();
}

// A language change keeps the audio clock and the editor selection intact.
function translateSteps() {
  const list = $('steps');
  const active = list.querySelector('[aria-current]');
  const index = [...list.children].indexOf(active);
  const checked = [...list.querySelectorAll('input:checked')].map((input) => input.value);
  const scroll = list.scrollTop;
  const rows = $('progressionRows');
  const rowScroll = rows.scrollTop;
  renderBeatOptions();
  translateSections();
  nameProgression(songName, catalogueTitle);
  $('stepNotice').textContent = '';
  drawSteps();
  if (writing) {
    for (const i of checked) {
      list.children[i].querySelector('input').checked = true;
    }
    updateSelection();
  }
  list.scrollTop = scroll;
  rows.scrollTop = rowScroll;
  if (active) {
    const fraction = active.style.getPropertyValue('--fraction');
    list.children[index].setAttribute('aria-current', 'step');
    list.children[index].style.setProperty('--fraction', fraction);
    $('progressionRows').children[index].style.setProperty('--fraction', fraction);
    markVoicingRow(index);
    if (writing) {
      markPlayingSection(index);
    }
  }
}

$('addCurrent').onclick = () => {
  if (current) {
    addStep(current);
  }
};
$('slower').onclick = () => setTempo(tempo - 1);
$('faster').onclick = () => setTempo(tempo + 1);
$('tempo').oninput = () => {
  const value = $('tempo').valueAsNumber;
  if ($('tempo').validity.valid && Number.isFinite(value)) {
    tempo = value;
    backing?.engine?.setTempo(tempo);
  }
};
$('tempo').onchange = () => setTempo($('tempo').valueAsNumber);
$('tempo').onkeydown = (e) => {
  if (e.key === 'Enter') {
    $('tempo').blur();
  }
};
$('beats').onchange = () => {
  defaultBeats = Number($('beats').value);
  for (const entry of editableSteps()) {
    entry.beats = defaultBeats;
  }
  renderSteps(writing ? tr('Section chord lengths updated.') : tr('All chord lengths updated.'));
};
$('meter').onchange = () => {
  showMeter();
  renderSteps(tr('Time signature changed to {0}', $('meter').value));
};
$('strum').onclick = $('pick').onclick = (event) => {
  const pick = event.currentTarget === $('pick');
  if (pick === arpeggioMode) {
    return;
  }
  stop();
  setPattern(pick);
};
$('emptyLoop').onclick = () => {
  if (arrangement.named && !confirm(tr('Clear every section and chord in this song?'))) {
    return;
  }
  arrangement = new Arrangement();
  writing = false;
  renderSteps(tr('Progression cleared.'));
};
$('loop').onclick = () => {
  if (backing) {
    stopLoop();
  } else {
    playLoop();
    if (scale?.range) {
      focusRange(scale.range);
    }
    document.querySelector('.instrument').scrollIntoView({ block: 'nearest' });
  }
};
window.addEventListener('pagehide', () => {
  stopLoop();
  stop();
});
