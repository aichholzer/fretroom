const picking = { style: 'bounce', order: [] };
const editor = $('orderDialog');
const styles = $('pickStyle');
const maxPicks = 256;
let draft = [];
let samples = [];
let resumeLoop = false;
let editingIndex = null;

function validPicking(value, step = false) {
  return (
    !!value &&
    ((step && value.style === 'strum') || [...styles.options].some((option) => option.value === value.style)) &&
    Array.isArray(value.order) &&
    value.order.length <= maxPicks &&
    (value.style !== 'custom' || value.order.length > 0) &&
    value.order.every((n) => Number.isInteger(n) && n >= 1 && n <= 6)
  );
}

function pickingLabel(style) {
  if (style === 'strum') {
    return 'Strum';
  }
  return [...styles.options].find((option) => option.value === style).textContent;
}

function setPicking(style, order) {
  picking.style = styles.value = style;
  picking.order = [...order];
  refreshDefaultPicking();
}

function currentPicking() {
  return effectivePicking(progression.find((step) => step.shapes === voicings));
}

function showPickingOrder() {
  const mode = currentPicking();
  const order = mode.style === 'strum' ? [] : pickingOrder(shape, tuning, mode.style, mode.order);
  const hint = $('pickSummary');
  hint.textContent = '';
  if (!order.length && mode.style !== 'strum') {
    return;
  }
  const name = document.createElement('strong');
  name.textContent = current ? pretty(current.symbol) : 'Strings';
  hint.append(name);
  const picks = document.createElement('span');
  picks.textContent = mode.style === 'strum' ? 'Strum' : order.map((n) => (shape[6 - n] < 0 ? `(${n})` : n)).join(' ');
  picks.title = 'String numbers for this shape. Parentheses mark muted strings.';
  hint.append(picks);
}

function sampleFrets() {
  return samples[Number($('sampleShape').value)].frets;
}

function showDraft() {
  const frets = sampleFrets();
  const list = $('pickList');
  list.replaceChildren();
  if (!draft.length) {
    list.textContent = 'Tap a string to add the first pick.';
  }
  draft.forEach((n, index) => {
    const chip = document.createElement('button');
    chip.textContent = n;
    chip.className = frets[6 - n] < 0 ? 'rest' : '';
    chip.title = `Remove pick ${index + 1}, string ${n}${chip.className ? ' (muted)' : ''}`;
    chip.setAttribute('aria-label', chip.title);
    chip.onclick = () => {
      stop();
      draft.splice(index, 1);
      showDraft();
    };
    list.append(chip);
  });
  $('undoPick').disabled = $('clearPicks').disabled = $('applyOrder').disabled = !draft.length;
  $('previewOrder').disabled = !draft.some((n) => frets[6 - n] >= 0);
  $('pickNotice').textContent = `${draft.length} picks. ${draft.join(', ')}`;

  const full = draft.length === maxPicks;
  $('pickHelp').textContent = full
    ? 'Pattern full. Remove a pick to add another.'
    : draft.length && $('previewOrder').disabled
      ? 'All these strings are muted on this chord. Add a sounding string to hear a preview.'
      : 'One pick per eighth note. The order repeats and starts over at each chord change. Muted strings leave a gap.';
  for (const i of strings) {
    const string = $('wire' + i);
    const n = 6 - i;
    const pitch = frets[i] < 0 ? null : tuning[i] + frets[i];
    const note = pitch === null ? 'Muted' : pretty(noteName(pitch)) + (Math.floor(pitch / 12) - 1);
    string.setAttribute('aria-label', `Pick string ${n}, ${note}`);
    string.classList.toggle('muted', pitch === null);
    string.disabled = full;
    string.querySelector('b').textContent = stringName(tuning, i);
    string.lastElementChild.textContent = note;
  }
  plotPicks(Math.max(0, draft.length - 12));
}

function plotPicks(start) {
  document.querySelectorAll('.pick-line').forEach((line) => line.replaceChildren());
  const visible = draft.slice(start, start + 12);
  visible.forEach((n, k) => {
    const point = document.createElement('i');
    point.id = 'pickDot' + (start + k);
    point.style.left = ((k + 0.5) * 100) / Math.max(8, visible.length) + '%';
    $('wire' + (6 - n))
      .querySelector('.pick-line')
      .append(point);
  });
}

function lightPick(index, on) {
  if (on && !$('pickDot' + index)) {
    plotPicks(index);
  }
  $('pickDot' + index)?.classList.toggle('playing', on);
  if (on) {
    $('pickList').children[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

for (const i of strings) {
  const string = document.createElement('button');
  string.id = 'wire' + i;
  string.className = 'pick-string';
  string.innerHTML = `<span>${6 - i}</span><b></b><span class="pick-line${i < 3 ? ' wound' : ''}"></span><span></span>`;
  string.style.setProperty('--weight', stringWeights[i] + 'px');
  string.onclick = () => {
    stop();
    draft.push(6 - i);
    showDraft();
    $('pickList').scrollLeft = $('pickList').scrollWidth;
    const f = sampleFrets()[i];
    if (f >= 0) {
      play('note', { i, f });
    }
  };
  $('pickStrings').append(string);
}

function openOrder(index = null, custom = false) {
  editingIndex = index;
  const entry = index === null ? null : progression[index];
  if (entry && !updateStepVoicings(entry)) {
    return;
  }
  resumeLoop = !!backing;
  stopLoop();
  stop();
  const select = $('sampleShape');
  select.replaceChildren();
  select.disabled = !!entry;
  $('orderScope').textContent = entry ? 'Only this step' : 'Preview on';
  $('orderTitle').textContent = entry ? 'Edit chord picking' : 'Edit default arpeggio';
  samples = [];
  for (const [index, step] of progression.entries()) {
    if (entry && step !== entry) {
      continue;
    }
    if (updateStepVoicings(step, false)) {
      samples.push({ label: `${index + 1}. ${pretty(step.chord.symbol)}`, frets: step.shapes[step.voice] });
    }
  }
  if (!entry && (!samples.length || (shape.some((f) => f >= 0) && !samples.some((s) => s.frets === shape)))) {
    samples.push({ label: current ? pretty(current.symbol) : 'Fretboard', frets: shape });
  }
  samples.forEach(({ label }, i) => select.add(new Option(label, i)));
  const selected = samples.findIndex((s) => s.frets === shape);
  select.selectedIndex = Math.max(0, selected);
  const mode = entry ? effectivePicking(entry) : picking;
  draft = custom ? [...(entry?.picking?.order ?? [])] : pickingOrder(sampleFrets(), tuning, mode.style, mode.order);
  showDraft();
  editor.showModal();
}

styles.onchange = () => {
  if (styles.value === 'custom' && !picking.order.length) {
    styles.value = picking.style;
    openOrder(null, true);
    return;
  }
  stop();
  setPicking(styles.value, picking.order);
};
$('editOrder').onclick = () => openOrder();
$('sampleShape').onchange = () => {
  stop();
  showDraft();
};
$('clearPicks').onclick = () => {
  stop();
  draft = [];
  showDraft();
};
$('undoPick').onclick = () => {
  stop();
  draft.pop();
  showDraft();
};
$('previewOrder').onclick = () =>
  play(
    'previewOrder',
    draft.map((n) => ({ i: 6 - n, f: sampleFrets()[6 - n] }))
  );
$('applyOrder').onclick = () => {
  if (!draft.length) {
    return;
  }
  if (editingIndex === null) {
    setPicking('custom', draft);
  } else {
    setStepPicking(editingIndex, { style: 'custom', order: draft });
  }
  editor.close();
};
editor.onclose = () => {
  stop();
  editingIndex = null;
  samples = [];
  draft = [];
  if (resumeLoop) {
    playLoop();
  }
};

const strummed = { style: 'strum', order: [] };
const copyPicking = (mode) => (mode ? { style: mode.style, order: [...mode.order] } : null);
const defaultPicking = () => (arpeggioMode ? picking : strummed);
const effectivePicking = (entry) => entry?.picking ?? defaultPicking();

function playbackLabel(steps, fallback) {
  const first = steps[0]?.picking ?? fallback;
  const mixed = steps.some((step) => {
    const mode = step.picking ?? fallback;
    return mode.style !== first.style || (mode.style === 'custom' && mode.order.join() !== first.order.join());
  });
  return mixed ? 'Mixed' : pickingLabel(first.style);
}

function previewStep(entry) {
  stop();
  const mode = effectivePicking(entry);
  if (mode.style === 'strum') {
    play('together');
  } else {
    play('arpeggio', mode);
  }
}

function syncStepPicking(entry, control) {
  const select = control.querySelector('select');
  const style = defaultPicking().style;
  const shortNames = { up: 'Up', down: 'Down', travis: 'Travis', bounce: 'Up/down' };
  select.options[0].text = 'Default · ' + (shortNames[style] ?? pickingLabel(style));
  select.value = entry.picking?.style ?? 'default';
  control.classList.toggle('fixed', !!entry.picking);
  const edit = control.querySelector('button');
  edit.hidden = !entry.picking || entry.picking.style === 'strum';
  const mode = effectivePicking(entry);
  const detail = mode.style === 'custom' ? ' · ' + mode.order.join(' ') : '';
  select.title = select.selectedOptions[0].text + detail;
}

function refreshDefaultPicking() {
  progression.forEach((entry, index) => {
    const control = $('steps').children[index].querySelector('.step-picking');
    syncStepPicking(entry, control);
    if (!entry.picking) {
      backing?.engine?.setPicking(index, defaultPicking());
    }
  });
  if (arpeggioMode) {
    showPickingOrder();
  }
}

function setStepPicking(index, mode) {
  const entry = progression[index];
  entry.picking = copyPicking(mode);
  syncStepPicking(entry, $('steps').children[index].querySelector('.step-picking'));
  backing?.engine?.setPicking(index, effectivePicking(entry));
  if (arpeggioMode) {
    showPickingOrder();
  }
  $('stepNotice').textContent =
    `Step ${index + 1}, ${pretty(entry.chord.symbol)}, ${pickingLabel(effectivePicking(entry).style)}`;
}

function stepPickingControl(entry, index, id) {
  const control = document.createElement('div');
  control.className = 'step-picking';
  const select = document.createElement('select');
  select.setAttribute('aria-label', `Playback for ${id}`);
  select.add(new Option('Default', 'default'));
  select.add(new Option('Strum', 'strum'));
  const presets = document.createElement('optgroup');
  presets.label = 'Arpeggio';
  for (const option of styles.options) {
    presets.append(option.cloneNode(true));
  }
  select.append(presets);
  const label = document.createElement('span');
  label.innerHTML = icon('ChevronDown');
  label.prepend(select);
  const pencil = document.createElement('button');
  pencil.title = `Edit picking order for ${id}`;
  pencil.setAttribute('aria-label', pencil.title);
  pencil.setAttribute('aria-haspopup', 'dialog');
  pencil.innerHTML = icon('Pencil');
  pencil.onclick = () => openOrder(index);
  control.append(label, pencil);
  syncStepPicking(entry, control);
  select.onchange = () => {
    const style = select.value;
    if (style === 'custom') {
      // Keep the saved choice until the editor is applied, including on Escape.
      select.value = entry.picking?.style ?? 'default';
      openOrder(index, true);
      return;
    }
    stop();
    setStepPicking(index, style === 'default' ? null : { style, order: entry.picking?.order ?? [] });
  };
  return control;
}
