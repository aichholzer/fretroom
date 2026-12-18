const patternKey = 'fretroom.patterns.v1';
const patternMenu = $('savedPatterns');
const nameField = $('patternName');
let patterns = [];
let draftSource = null;
let pendingAction = '';
let libraryAvailable = true;

function readPatterns() {
  const saved = JSON.parse(localStorage.getItem(patternKey) ?? '[]');
  if (!Array.isArray(saved) || !saved.every((item) => item?.name && validPicking(item))) {
    throw new Error('Invalid pattern library');
  }
  return saved;
}

// Keep the full string order on every assignment. The library can change independently.
function syncPatternOptions(select, mode) {
  select.querySelector('[data-patterns]')?.remove();
  const group = document.createElement('optgroup');
  group.label = tr('Saved patterns');
  group.dataset.patterns = '';
  let value = mode?.style ?? 'default';
  for (const pattern of patterns) {
    const option = new Option(pattern.name, 'saved:' + pattern.name);
    group.append(option);
    if (samePicking(mode, pattern)) {
      value = option.value;
    }
  }
  if (group.childElementCount) {
    select.append(group);
  }
  select.querySelector('option[value="custom"]').textContent =
    value === 'custom' && mode?.name ? tr('{0} (copy)', mode.name) : tr('Custom');
  select.value = value;
}

function selectedPattern(select) {
  return patterns.find((pattern) => 'saved:' + pattern.name === select.value);
}

function refreshPatternLibrary() {
  try {
    patterns = readPatterns();
    libraryAvailable = true;
  } catch {
    libraryAvailable = false;
  }
  syncPatternOptions(styles, picking);
  progression.forEach((entry, index) =>
    syncStepPicking(entry, $('steps').children[index].querySelector('.step-picking'))
  );
  patternMenu.replaceChildren(new Option(tr('Saved patterns'), ''));
  patternMenu.options[0].disabled = true;
  for (const pattern of patterns) {
    patternMenu.add(new Option(pattern.name, 'saved:' + pattern.name));
  }
  $('patternMenu').hidden = !patterns.length;
  updatePatternForm();
}

function draftPicking() {
  const mode = { style: 'custom', order: [...draft] };
  if (draftSource?.name && draftSource.order.join() === draft.join()) {
    mode.name = draftSource.name;
  }
  return mode;
}

function startPatternDraft(source) {
  draftSource = source?.name ? copyPicking(source) : null;
  nameField.value = draftSource?.name ?? '';
}

function updatePatternForm() {
  pendingAction = '';
  nameField.setCustomValidity('');
  const mode = draftPicking();
  const selected = patterns.find((p) => samePicking(mode, p));
  patternMenu.value = selected ? 'saved:' + selected.name : '';
  $('deletePattern').hidden = !selected;
  $('deletePattern').innerHTML = icon('Trash2');
  $('savePattern').querySelector('span').textContent = tr('Save pattern');
  $('savePattern').disabled = !draft.length || !libraryAvailable;
  nameField.disabled = !libraryAvailable;
  $('patternMessage').textContent = libraryAvailable
    ? ''
    : tr('Pattern storage is unavailable. You can still apply this order and save the progression to a file.');
}

function writePatterns(next) {
  localStorage.setItem(patternKey, JSON.stringify(next));
  refreshPatternLibrary();
}

function requestPatternConfirmation(action, message) {
  if (pendingAction === action) {
    return true;
  }
  updatePatternForm();
  pendingAction = action;
  $('patternMessage').textContent = message;
  if (action === 'replace') {
    $('savePattern').querySelector('span').textContent = tr('Replace');
  } else {
    $('deletePattern').textContent = tr('Delete?');
  }
  return false;
}

patternMenu.onchange = () => {
  const pattern = selectedPattern(patternMenu);
  if (!pattern) {
    return;
  }
  stop();
  draft = [...pattern.order];
  startPatternDraft(pattern);
  showDraft();
};
nameField.oninput = updatePatternForm;
nameField.oninvalid = () => nameField.setCustomValidity(tr('Enter a pattern name.'));

$('patternForm').onsubmit = (event) => {
  event.preventDefault();
  const name = nameField.value.trim();
  nameField.setCustomValidity(name ? '' : tr('Enter a pattern name.'));
  if (!draft.length || !nameField.reportValidity()) {
    return;
  }
  const pattern = { style: 'custom', name, order: [...draft] };
  try {
    const saved = readPatterns();
    const index = saved.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
    if (index >= 0) {
      if (
        !samePicking(saved[index], pattern) &&
        !requestPatternConfirmation(
          'replace',
          tr(
            'This name is in use. Choose another name or replace the saved pattern. Existing chords keep their copies.'
          )
        )
      ) {
        return;
      }
      saved.splice(index, 1);
    }
    writePatterns([pattern, ...saved]);
    startPatternDraft(pattern);
    updatePatternForm();
    $('patternMessage').textContent = tr('Saved in this browser. Choose Apply order to use it here.');
  } catch {
    $('patternMessage').textContent = tr(
      'Could not save this pattern. You can still apply it and save the progression to a file.'
    );
  }
};

$('deletePattern').onclick = () => {
  const selected = selectedPattern(patternMenu);
  if (
    !selected ||
    !requestPatternConfirmation(
      'delete',
      tr('Delete this pattern from the library? Existing chords keep their copies.')
    )
  ) {
    return;
  }
  try {
    writePatterns(readPatterns().filter((item) => !samePicking(item, selected)));
    startPatternDraft(null);
    updatePatternForm();
    $('patternMessage').textContent = tr('Pattern removed. The string order is still here to edit.');
  } catch {
    $('patternMessage').textContent = tr('Could not delete the saved pattern.');
  }
};

window.addEventListener('storage', (event) => {
  if (event.key === patternKey || event.key === null) {
    refreshPatternLibrary();
  }
});
refreshPatternLibrary();
