let byStep = true;

function updateVoicingView() {
  const hasSteps = progression.length > 0;
  const rows = hasSteps && byStep;
  $('voiceViews').hidden = $('rowShortcut').hidden = !hasSteps;
  $('openStage').hidden = !hasSteps;
  $('progressionRows').hidden = $('rowLoop').hidden = document.querySelector('.row-playback').hidden = !rows;
  $('choices').hidden = rows;
  $('empty').hidden = rows || !!voicings.length;
  document.querySelector('.stepper').hidden = rows || voicings.length < 2;
  setPressed($('byStep'), rows);
  setPressed($('byChord'), !rows);
}

function setLoopButtons(playing) {
  const label = playing ? tr('Stop loop') : tr('Play loop');
  const symbol = icon(playing ? 'Square' : 'Repeat2');
  $('rowLoop').setAttribute('aria-label', playing ? tr('Stop loop in voicings') : tr('Play loop in voicings'));
  for (const id of ['loop', 'rowLoop', 'stageLoop', 'ampLoop']) {
    $(id).innerHTML = symbol + '<span></span>';
    $(id).lastElementChild.textContent = label;
  }
}

function updateRowDuration(index) {
  const label = $('progressionRows').children[index]?.querySelector('.beat-count');
  if (label) {
    const n = stepLength(progression[index]);
    label.textContent = beatCount(n);
  }
}

function showSelectedVoice(row) {
  const strip = row.querySelector('.voice-strip');
  const button = strip.querySelector('[aria-pressed="true"]');
  if (!button || !strip.clientWidth) {
    return;
  }
  const left = button.offsetLeft;
  if (left < strip.scrollLeft || left + button.offsetWidth > strip.scrollLeft + strip.clientWidth) {
    strip.scrollLeft = left - (strip.clientWidth - button.offsetWidth) / 2;
  }
}

function markVoicingRow(index) {
  const rows = $('progressionRows');
  rows.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const row = rows.children[index];
  if (!row) {
    return;
  }
  row.setAttribute('aria-current', 'step');
  if (rows.hidden) {
    return;
  }
  // Follow the loop inside the list without moving the fretboard or page.
  if (row.offsetTop < rows.scrollTop) {
    rows.scrollTop = row.offsetTop;
  }
  if (row.offsetTop + row.offsetHeight > rows.scrollTop + rows.clientHeight) {
    rows.scrollTop = row.offsetTop + row.offsetHeight - rows.clientHeight;
  }
  showSelectedVoice(row);
}

function pickVoice(index, voice) {
  const entry = progression[index];
  const row = $('progressionRows').children[index];
  const buttons = row.querySelectorAll('.voicing');
  setPressed(buttons[entry.voice], false);
  entry.voice = voice;
  setPressed(buttons[voice], true);
  showSelectedVoice(row);
  const frets = entry.shapes[voice];
  $('stepNotice').textContent = tr('Step {0}, {1}, {2}', index + 1, pretty(entry.chord.symbol), fingering(frets));
  if (backing) {
    backing.engine?.setShape(index, frets);
    if (row.hasAttribute('aria-current')) {
      displayChord(entry.chord, entry.shapes, voice);
    }
    return;
  }
  setMapEditing(false);
  displayChord(entry.chord, entry.shapes, voice);
  showShape();
  previewStep(entry);
}

function renderProgressionRows() {
  updateVoicingView();
  const rows = $('progressionRows');
  rows.replaceChildren();
  progression.forEach((entry, index) => {
    const name = pretty(entry.chord.symbol);
    const row = document.createElement('div');
    row.className = 'voice-row';
    row.setAttribute('role', 'listitem');
    const label = document.createElement('div');
    label.className = 'voice-label';
    label.classList.toggle('long-symbol', name.length >= 7);
    label.innerHTML = `<span class="step-no">${index + 1}</span><strong></strong><span class="beat-count"></span>`;
    label.querySelector('strong').textContent = name;
    const strip = document.createElement('div');
    strip.className = 'voice-strip';
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', tr('Step {0}, {1} voicings', index + 1, name));
    row.append(label, strip);
    rows.append(row);
    updateRowDuration(index);
    if (!updateStepVoicings(entry, false)) {
      strip.textContent = tr('No playable shape in this tuning.');
      return;
    }
    entry.shapes.forEach((frets, i) => {
      const b = voicingButton(entry.chord, frets, i, (choice) => pickVoice(index, choice));
      b.setAttribute('aria-label', tr('{0}, step {1}, {2}', name, index + 1, b.title));
      setPressed(b, i === entry.voice);
      strip.append(b);
    });
  });
  for (const row of rows.children) {
    showSelectedVoice(row);
  }
}

function openRows() {
  byStep = true;
  updateVoicingView();
  for (const row of $('progressionRows').children) {
    showSelectedVoice(row);
  }
  const active = [...$('steps').children].findIndex((item) => item.hasAttribute('aria-current'));
  markVoicingRow(active);
}

$('byStep').onclick = openRows;
$('byChord').onclick = () => {
  byStep = false;
  updateVoicingView();
};
$('rowShortcut').onclick = () => {
  openRows();
  $('shapesTitle').focus({ preventScroll: true });
  document.querySelector('.voicings').scrollIntoView({ block: 'start' });
};
$('rowLoop').onclick = () => {
  if (backing) {
    stopLoop();
  } else {
    playLoop();
  }
};
