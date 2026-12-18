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
beatOptions.add(new Option('1 bar', '0'));
for (let n = 1; n <= 64; n++) {
  beatOptions.add(new Option(n === 1 ? '1 beat' : n + ' beats', n));
}
$('beats').add(new Option('Mixed', ''));
$('beats').options[0].disabled = true;
$('beats').append(...[...beatOptions.options].map((opt) => opt.cloneNode(true)));

const editableSteps = () => (writing ? arrangement.current.steps : progression);

function syncLengths() {
  const steps = editableSteps();
  const first = steps[0]?.beats ?? defaultBeats;
  $('beats').value = steps.every((e) => e.beats === first) ? String(first) : '';
  const total = progression.reduce((count, e) => count + stepLength(e), 0);
  $('steps').title = total === 1 ? '1 beat in the progression' : total + ' beats in the progression';
}

function setPattern(arpeggio) {
  arpeggioMode = arpeggio;
  setPressed($('strum'), !arpeggio);
  setPressed($('pick'), arpeggio);
  $('pickingTools').hidden = !arpeggio;
  refreshDefaultPicking();
}

function showMeter() {
  const length = barLength();
  const barLabel = '1 bar (' + length + ')';
  beatOptions.options[0].text = barLabel;
  $('beats').options[1].text = barLabel;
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
  error(`No playable shape for ${pretty(entry.chord.symbol)} in this tuning. Change tuning or remove that chord.`);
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
    const sequence = progression.map((entry) => ({
      shape: entry.shapes[entry.voice],
      beats: stepLength(entry),
      picking: entry.picking
    }));
    run.engine = startBacking(
      context,
      sequence,
      tuning,
      tempo,
      $('meter').value,
      arpeggioMode,
      markBeat,
      picking.style,
      picking.order,
      countIn
        ? (count) => {
            $('sectionCue').textContent = `Count in · ${count} of ${barLength()}`;
          }
        : null,
      guitarOutput()
    );
  } catch {
    stopLoop();
    error('Could not play the progression. Check that your browser allows audio.');
  }
}

function addStep(c) {
  error('');
  const useCurrent = current?.symbol === c.symbol && (!manual || current === c);
  const shapes = useCurrent ? [...voicings] : shapesFor(c, true);
  const voice = useCurrent ? Math.max(0, shapes.indexOf(shape)) : 0;
  const item = { chord: c, shapes, voice, tuning, beats: defaultBeats, picking: null };
  if (!updateStepVoicings(item)) {
    return;
  }
  const section = writing ? arrangement.current : arrangement.sections.at(-1);
  section.steps.push(item);
  byStep = true;
  const position = writing ? arrangement.start + section.steps.length : progression.length + 1;
  renderSteps(`${pretty(c.symbol)} added at position ${position}.`);
  $('steps').scrollTop = $('steps').scrollHeight;
}

function moveStep(from, to) {
  if (from === to || from < 0 || to < 0 || to >= progression.length || $('steps').children[to].hidden) {
    return;
  }
  const item = progression[from];
  arrangement.moveStep(from, to);
  renderSteps(`${pretty(item.chord.symbol)} moved to position ${to + 1}.`);
  $('steps').children[to].querySelector('.step-chord').focus({ preventScroll: true });
}

function renderSteps(message) {
  progression = arrangement.sections.flatMap((section) => section.steps);
  const list = $('steps');
  list.replaceChildren();
  $('loop').disabled = $('saveLoop').disabled = !progression.length;
  if (!progression.length && !arrangement.named) {
    nameProgression('');
  }
  $('stepNotice').textContent = message;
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
    const id = `${name} at position ${index + 1}`;
    button(`Move ${id} left`, icon('ChevronLeft'), () => moveStep(index, index - 1));
    const preview = button(`Play ${id}`, '', () => {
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
    preview.title = 'Play this chord. Drag or use the arrow keys to reorder.';
    preview.onkeydown = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        moveStep(index, index + (e.key === 'ArrowLeft' ? -1 : 1));
      }
    };
    button(`Move ${id} right`, icon('ChevronRight'), () => moveStep(index, index + 1));
    const length = beatOptions.cloneNode(true);
    length.value = String(entry.beats);
    length.className = 'step-length';
    length.setAttribute('aria-label', `Beats for ${id}`);
    length.title = 'Beats for ' + id;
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
    button(`Remove ${id}`, icon('X'), () => {
      const { section, offset } = arrangement.locate(index);
      section.steps.splice(offset, 1);
      renderSteps(`${name} removed.`);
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
  if (backing) {
    playLoop();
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
  renderSteps(writing ? 'Section chord lengths updated.' : 'All chord lengths updated.');
};
$('meter').onchange = () => {
  showMeter();
  renderSteps('Time signature changed to ' + $('meter').value);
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
  if (arrangement.named && !confirm('Clear every section and chord in this song?')) {
    return;
  }
  arrangement = new Arrangement();
  writing = false;
  renderSteps('Progression cleared.');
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
