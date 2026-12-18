const sectionList = $('sections');
const sectionName = $('sectionName');
let songClip = null;

// Only generated names follow the interface language. Edited or imported names stay literal.
function translateSections() {
  for (const section of [...arrangement.sections, songClip]) {
    if (section?.preset) {
      section.name = typeof section.preset === 'number' ? tr('Section {0}', section.preset) : tr(section.preset);
    }
  }
}

function stepSelector(id, index) {
  const label = document.createElement('label');
  label.className = 'select-step';
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.value = index;
  check.setAttribute('aria-label', tr('Select {0}', id));
  check.onchange = updateSelection;
  label.title = tr('Select this chord to copy or split');
  label.append(check);
  return label;
}

function selection() {
  const start = arrangement.start;
  return [...$('steps').querySelectorAll('.select-step input:checked')].map((check) => Number(check.value) - start);
}

function clearSelection() {
  for (const check of $('steps').querySelectorAll('.select-step input:checked')) {
    check.checked = false;
  }
  updateSelection();
}

function updateSelection() {
  const selected = selection();
  const last = selected.at(-1);
  const { steps } = arrangement.current;
  $('clearSelection').hidden = !selected.length;
  $('splitSection').hidden = last === undefined || last === steps.length - 1;
  $('copySelection').querySelector('span').textContent = selected.length
    ? tr('Copy {0}', chordCount(selected.length))
    : tr('Copy section');
  $('pasteSelection').disabled = !songClip;
  const paste = $('pasteSelection').querySelector('span');
  const hint = $('selectionHint');
  if (songClip?.name) {
    paste.textContent = tr('Paste section');
    hint.textContent = tr('Paste “{0}” after this section.', songClip.name);
  } else if (songClip) {
    paste.textContent = tr('Paste {0}', chordCount(songClip.steps.length));
    hint.textContent =
      last === undefined
        ? tr('Paste at the end or tick a chord to paste after it.')
        : tr('Paste after {0} at position {1}.', pretty(steps[last].chord.symbol), arrangement.start + last + 1);
  } else if (selected.length) {
    hint.textContent = selected.length === 1 ? tr('1 chord selected') : tr('{0} chords selected', selected.length);
  } else {
    hint.textContent = progression.length
      ? tr('Tick chords to copy them or split a section.')
      : tr('Add a chord to save this song.');
  }
}

function updateSectionLengths() {
  arrangement.sections.forEach(({ steps }, i) => {
    const beats = steps.reduce((total, entry) => total + stepLength(entry), 0);
    const bars = beats / barLength();
    const label = sectionList.children[i].querySelector('small');
    if (!beats) {
      label.textContent = tr('Empty');
    } else if (Number.isInteger(bars)) {
      label.textContent = barCount(bars);
    } else {
      label.textContent = beatCount(beats);
    }
  });
}

function markPlayingSection(index) {
  const { section } = arrangement.locate(index);
  const tab = sectionList.children[arrangement.sections.indexOf(section)];
  sectionList.querySelector('[aria-current]')?.removeAttribute('aria-current');
  tab.setAttribute('aria-current', 'step');
}

function revealSection() {
  const tab = sectionList.children[arrangement.index];
  if (
    tab.offsetLeft < sectionList.scrollLeft ||
    tab.offsetLeft + tab.offsetWidth > sectionList.scrollLeft + sectionList.clientWidth
  ) {
    sectionList.scrollLeft = tab.offsetLeft - (sectionList.clientWidth - tab.offsetWidth) / 2;
  }
}

// Keep one element per playback index, including the chords in other sections.
function showSteps(start, end) {
  [...$('steps').children].forEach((item, i) => {
    item.hidden = i < start || i >= end;
    const chord = item.querySelector('.step-chord');
    chord.previousElementSibling.disabled = i === start;
    chord.nextElementSibling.disabled = i === end - 1;
  });
  $('addHint').hidden = start !== end;
  syncLengths();
}

function showEditorSection(index) {
  arrangement.index = index;
  const { name, steps } = arrangement.current;
  sectionName.value = name;
  $('earlierSection').disabled = !index;
  $('laterSection').disabled = index === arrangement.sections.length - 1;
  $('deleteSection').disabled = arrangement.sections.length === 1;
  [...sectionList.children].forEach((button, i) => setPressed(button, i === index));
  revealSection();
  const start = arrangement.start;
  showSteps(start, start + steps.length);
  clearSelection();
}

function renderSongwriter() {
  $('writerTools').hidden = !writing;
  $('songwriter').setAttribute('aria-expanded', String(writing));
  $('practice').classList.toggle('writing', writing);
  $('beatScope').textContent = writing ? tr('All in section') : tr('Set all');
  $('beats').title = writing ? tr('Set the length of each chord in this section') : tr('Set the length of every chord');
  $('beats').setAttribute(
    'aria-label',
    writing ? tr('Set beats for all chords in this section') : tr('Set beats for all chords')
  );
  $('saveLoop').setAttribute('aria-label', arrangement.named ? tr('Save song') : tr('Save progression'));
  const clear = arrangement.named ? tr('Clear song') : tr('Clear progression');
  $('emptyLoop').hidden = !progression.length && !arrangement.named;
  $('emptyLoop').setAttribute('aria-label', clear);
  $('emptyLoop').title = clear;
  sectionList.replaceChildren();
  if (!writing) {
    showSteps(0, progression.length);
    return;
  }
  for (const [index, section] of arrangement.sections.entries()) {
    const button = document.createElement('button');
    button.innerHTML = `<span>${index + 1}</span><strong></strong><small></small><b></b>`;
    button.querySelector('strong').textContent = section.name;
    const chords = section.steps.map((entry) => pretty(entry.chord.symbol)).join('  ');
    button.querySelector('b').textContent = chords || tr('Add chords');
    button.title = section.name + (chords ? ' · ' + chords : '');
    button.onclick = () => {
      showEditorSection(index);
      $('steps').scrollTop = 0;
    };
    sectionList.append(button);
  }
  updateSectionLengths();
  showEditorSection(arrangement.index);
  const active = $('steps').querySelector('[aria-current]');
  if (active) {
    markPlayingSection([...$('steps').children].indexOf(active));
  }
}

$('songwriter').onclick = () => {
  writing = !writing;
  if (writing && !arrangement.named) {
    arrangement.current.preset = 'Intro';
    arrangement.current.name = tr('Intro');
    nameProgression(songName);
  }
  renderSongwriter();
  $('stepNotice').textContent = writing ? tr('Editing song sections.') : tr('Showing all chords in song order.');
};

sectionName.onchange = () => {
  const section = arrangement.current;
  const name = sectionName.value.trim();
  if (name && name !== section.name) {
    delete section.preset;
    section.name = name;
  }
  sectionName.value = section.name;
  const tab = sectionList.children[arrangement.index];
  tab.querySelector('strong').textContent = section.name;
  tab.title = section.name + (section.steps.length ? ' · ' + tab.querySelector('b').textContent : '');
  revealSection();
};
sectionName.onkeydown = (event) => {
  if (event.key === 'Escape') {
    event.stopPropagation();
    sectionName.value = arrangement.current.name;
  }
  if (event.key === 'Escape' || event.key === 'Enter') {
    sectionName.blur();
  }
};

function addSection(steps = []) {
  const number = arrangement.index + 2;
  const preset = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Outro'][number - 1];
  const name = preset ? tr(preset) : tr('Section {0}', number);
  arrangement.insert(name, steps);
  arrangement.current.preset = preset || number;
  renderSteps(tr('Added {0}', name));
  sectionName.select();
}

$('addSection').onclick = () => addSection();
$('splitSection').onclick = () => addSection(arrangement.current.steps.splice(selection().at(-1) + 1));
$('earlierSection').onclick = $('laterSection').onclick = (event) => {
  arrangement.move(arrangement.index + (event.currentTarget === $('earlierSection') ? -1 : 1));
  renderSteps(tr('{0} moved to position {1}.', arrangement.current.name, arrangement.index + 1));
};
$('deleteSection').onclick = () => {
  const { name, steps } = arrangement.current;
  const warning =
    steps.length === 1
      ? tr('Delete “{0}” and its 1 chord?', name)
      : tr('Delete “{0}” and its {1} chords?', name, steps.length);
  if (steps.length && !confirm(warning)) {
    return;
  }
  arrangement.remove();
  renderSteps(tr('Deleted {0}', name));
  sectionList.children[arrangement.index].focus();
};

$('clearSelection').onclick = clearSelection;
$('copySelection').onclick = () => {
  songClip = arrangement.copy(selection());
  clearSelection();
  $('stepNotice').textContent = tr('Copied {0}', songClip.name || chordCount(songClip.steps.length));
};
$('pasteSelection').onclick = () => {
  const after = selection().at(-1);
  const position = after === undefined ? arrangement.current.steps.length : after + 1;
  arrangement.paste(songClip, after);
  renderSteps(tr('Pasted {0}', songClip.name || chordCount(songClip.steps.length)));
  if (!songClip.name) {
    $('steps').children[arrangement.start + position].scrollIntoView({ block: 'nearest' });
  }
};

$('practice').addEventListener('keydown', (event) => {
  if (
    !writing ||
    !(event.metaKey || event.ctrlKey) ||
    event.altKey ||
    event.shiftKey ||
    event.target.matches('input:not([type=checkbox]), select') ||
    !window.getSelection().isCollapsed
  ) {
    return;
  }
  const key = event.key.toLowerCase();
  if (key === 'c' || (key === 'v' && songClip)) {
    event.preventDefault();
    if (!event.repeat) {
      $(key === 'c' ? 'copySelection' : 'pasteSelection').click();
      if (key === 'v') {
        $('pasteSelection').focus({ preventScroll: true });
      }
    }
  }
});
