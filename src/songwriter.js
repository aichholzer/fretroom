const sectionList = $('sections');
const sectionName = $('sectionName');
let songClip = null;

function stepSelector(id, index) {
  const label = document.createElement('label');
  label.className = 'select-step';
  const check = document.createElement('input');
  check.type = 'checkbox';
  check.value = index;
  check.setAttribute('aria-label', 'Select ' + id);
  check.onchange = updateSelection;
  label.title = 'Select this chord to copy or split';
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

function chordCount(n) {
  return n === 1 ? '1 chord' : n + ' chords';
}

function updateSelection() {
  const selected = selection();
  const last = selected.at(-1);
  const { steps } = arrangement.current;
  $('clearSelection').hidden = !selected.length;
  $('splitSection').hidden = last === undefined || last === steps.length - 1;
  $('copySelection').querySelector('span').textContent = selected.length
    ? 'Copy ' + chordCount(selected.length)
    : 'Copy section';
  $('pasteSelection').disabled = !songClip;
  const paste = $('pasteSelection').querySelector('span');
  const hint = $('selectionHint');
  if (songClip?.name) {
    paste.textContent = 'Paste section';
    hint.textContent = `Paste “${songClip.name}” after this section.`;
  } else if (songClip) {
    paste.textContent = 'Paste ' + chordCount(songClip.steps.length);
    hint.textContent =
      last === undefined
        ? 'Paste at the end or tick a chord to paste after it.'
        : `Paste after ${pretty(steps[last].chord.symbol)} at position ${arrangement.start + last + 1}.`;
  } else {
    hint.textContent = !progression.length
      ? 'Add a chord to save this song.'
      : selected.length
        ? chordCount(selected.length) + ' selected'
        : 'Tick chords to copy them or split a section.';
  }
}

function updateSectionLengths() {
  arrangement.sections.forEach(({ steps }, i) => {
    const beats = steps.reduce((total, entry) => total + stepLength(entry), 0);
    const bars = beats / barLength();
    const label = sectionList.children[i].querySelector('small');
    if (!beats) {
      label.textContent = 'Empty';
    } else if (Number.isInteger(bars)) {
      label.textContent = bars === 1 ? '1 bar' : bars + ' bars';
    } else {
      label.textContent = beats === 1 ? '1 beat' : beats + ' beats';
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
  $('beatScope').textContent = writing ? 'All in section' : 'Set all';
  $('beats').title = writing ? 'Set the length of each chord in this section' : 'Set the length of every chord';
  $('beats').setAttribute(
    'aria-label',
    writing ? 'Set beats for all chords in this section' : 'Set beats for all chords'
  );
  $('saveLoop').setAttribute('aria-label', arrangement.named ? 'Save song' : 'Save progression');
  const clear = arrangement.named ? 'Clear song' : 'Clear progression';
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
    button.querySelector('b').textContent = chords || 'Add chords';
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
    arrangement.current.name = 'Intro';
    nameProgression(songName);
  }
  renderSongwriter();
  $('stepNotice').textContent = writing ? 'Editing song sections.' : 'Showing all chords in song order.';
};

sectionName.onchange = () => {
  const section = arrangement.current;
  section.name = sectionName.value.trim() || section.name;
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
  const name = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Outro'][number - 1] || 'Section ' + number;
  arrangement.insert(name, steps);
  renderSteps('Added ' + name);
  sectionName.select();
}

$('addSection').onclick = () => addSection();
$('splitSection').onclick = () => addSection(arrangement.current.steps.splice(selection().at(-1) + 1));
$('earlierSection').onclick = $('laterSection').onclick = (event) => {
  arrangement.move(arrangement.index + (event.currentTarget === $('earlierSection') ? -1 : 1));
  renderSteps(`${arrangement.current.name} moved to position ${arrangement.index + 1}.`);
};
$('deleteSection').onclick = () => {
  const { name, steps } = arrangement.current;
  if (steps.length && !confirm(`Delete “${name}” and its ${chordCount(steps.length)}?`)) {
    return;
  }
  arrangement.remove();
  renderSteps('Deleted ' + name);
  sectionList.children[arrangement.index].focus();
};

$('clearSelection').onclick = clearSelection;
$('copySelection').onclick = () => {
  songClip = arrangement.copy(selection());
  clearSelection();
  $('stepNotice').textContent = 'Copied ' + (songClip.name || chordCount(songClip.steps.length));
};
$('pasteSelection').onclick = () => {
  const after = selection().at(-1);
  const position = after === undefined ? arrangement.current.steps.length : after + 1;
  arrangement.paste(songClip, after);
  renderSteps('Pasted ' + (songClip.name || chordCount(songClip.steps.length)));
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
