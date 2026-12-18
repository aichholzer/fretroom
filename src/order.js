const picking = { style: 'bounce', order: [] };
const editor = $('orderDialog');
const styles = $('pickStyle');
const maxPicks = 256;
let draft = [];
let samples = [];
let resumeLoop = false;

function validPicking(value) {
  return (
    !!value &&
    [...styles.options].some((option) => option.value === value.style) &&
    Array.isArray(value.order) &&
    value.order.length <= maxPicks &&
    (value.style !== 'custom' || value.order.length > 0) &&
    value.order.every((n) => Number.isInteger(n) && n >= 1 && n <= 6)
  );
}

function pickingLabel(style) {
  return [...styles.options].find((option) => option.value === style).textContent;
}

function setPicking(style, order) {
  picking.style = styles.value = style;
  picking.order = [...order];
  showPickingOrder();
}

function showPickingOrder() {
  const order = pickingOrder(shape, tuning, picking.style, picking.order);
  const hint = $('pickSummary');
  hint.textContent = '';
  if (!order.length) {
    return;
  }
  const name = document.createElement('strong');
  name.textContent = current ? pretty(current.symbol) : 'Strings';
  hint.append(name);
  const picks = document.createElement('span');
  picks.textContent = order.map((n) => (shape[6 - n] < 0 ? `(${n})` : n)).join(' ');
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
      ? 'All these strings are muted on this chord. Choose another chord to preview the pattern.'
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

function openOrder(blank) {
  resumeLoop = !!backing;
  stopLoop();
  stop();
  const select = $('sampleShape');
  select.replaceChildren();
  samples = [];
  for (const [index, step] of progression.entries()) {
    if (updateStepVoicings(step, false)) {
      samples.push({ label: `${index + 1}. ${pretty(step.chord.symbol)}`, frets: step.shapes[step.voice] });
    }
  }
  if (!samples.length || (shape.some((f) => f >= 0) && !samples.some((s) => s.frets === shape))) {
    samples.push({ label: current ? pretty(current.symbol) : 'Fretboard', frets: shape });
  }
  samples.forEach(({ label }, i) => select.add(new Option(label, i)));
  const selected = samples.findIndex((s) => s.frets === shape);
  select.selectedIndex = Math.max(0, selected);
  draft = blank ? [] : pickingOrder(sampleFrets(), tuning, picking.style, picking.order);
  showDraft();
  editor.showModal();
}

styles.onchange = () => {
  if (styles.value === 'custom' && !picking.order.length) {
    styles.value = picking.style;
    openOrder(true);
    return;
  }
  stop();
  setPicking(styles.value, picking.order);
  if (backing) {
    playLoop();
  }
};
$('editOrder').onclick = () => openOrder(false);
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
  setPicking('custom', draft);
  editor.close();
};
editor.onclose = () => {
  stop();
  samples = [];
  draft = [];
  if (resumeLoop) {
    playLoop();
  }
};
