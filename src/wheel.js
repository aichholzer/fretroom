const wheelDialog = $('wheelDialog');
const wheelCentre = $('wheelCentre');
const wheelSteps = $('wheelSteps');
const wheelTarget = document.createElement('select');
const wheelName = (c) => pretty(c.symbol).replace('dim7', '°7');
let wheelFrom, wheelAnchor, wheelRun;

// Clip each button around its label, keeping the centre of the hit area inside the wedge.
function wheelSector(index) {
  const outer = index < 12;
  const low = outer ? 33.7 : 17.2;
  const high = outer ? 49.8 : 32.9;
  const angle = (index * Math.PI) / 6;
  const x = ((low + high) / 2) * Math.sin(angle);
  const y = -((low + high) / 2) * Math.cos(angle);
  const arc = (r) =>
    Array.from({ length: 17 }, (_, i) => {
      const a = angle + (i / 8 - 1) * (Math.PI / 12 - 0.36 / r);
      return `${50 + ((r * Math.sin(a) - x) / 28) * 100}% ${50 - ((r * Math.cos(a) + y) / 28) * 100}%`;
    });
  const button = document.createElement('button');
  button.className = outer ? 'wheel-major' : 'wheel-minor';
  button.style.left = 36 + x + '%';
  button.style.top = 36 + y + '%';
  button.style.clipPath = 'polygon(' + [...arc(low), ...arc(high).reverse()].join(',') + ')';
  return button;
}

for (const [index, c] of wheelChords.entries()) {
  const button = wheelSector(index);
  button.textContent = wheelName(c);
  button.onclick = () => {
    selectWheelChord(makeStep(c));
    wheelCentre.click();
  };
  $('wheelRings').append(button);
  wheelTarget.add(new Option(wheelName(c), index));
}

function showWheelChord(c) {
  const symbol = wheelName(c);
  const tones = c.tones.map((t) => pretty(t.name)).join(' ');
  wheelCentre.querySelector('strong').textContent = symbol;
  wheelCentre.querySelector('span').textContent = tones;
  wheelCentre.style.setProperty('--chord-size', Math.max(4, Math.min(10, 43 / symbol.length)) + 'cqi');
}

function stopWheel() {
  if (!wheelRun) {
    return;
  }
  const { button, engine } = wheelRun;
  wheelRun = null;
  engine?.stop();
  setPressed(button, false);
  button.querySelector('svg').outerHTML = icon('Play');
  button.setAttribute('aria-label', button.title);
  showWheelChord(wheelFrom.chord);
}

async function previewWheel(button, entries) {
  const toggle = wheelRun?.button === button;
  stopWheel();
  if (toggle) {
    return;
  }
  const missing = entries.find((e) => !e.shapes.length);
  if (missing) {
    $('wheelNotice').textContent = tr(
      'No playable shape for {0} within 12 frets. Try another tuning or a simpler chord.',
      wheelName(missing.chord)
    );
    return;
  }
  const run = (wheelRun = { button });
  setPressed(button, true);
  button.setAttribute('aria-label', tr('Stop'));
  button.querySelector('svg').outerHTML = icon('Square');
  try {
    await audioReady();
    if (run !== wheelRun || !wheelDialog.open) {
      return;
    }
    const follow = (index, beat) => {
      if (!beat) {
        showWheelChord(entries[index].chord);
      }
    };
    run.engine = playSteps(entries, follow, null, stopWheel);
  } catch {
    if (run !== wheelRun) {
      return;
    }
    stopWheel();
    $('wheelNotice').textContent = tr('Could not play the progression. Check that your browser allows audio.');
  }
}

function addWheelStep(entry, anchor, before = false) {
  stopWheel();
  const index = insertStep(entry, anchor, before);
  if (index === undefined) {
    $('wheelNotice').textContent = $('error').textContent;
    return;
  }
  drawWheelSteps();
  selectWheelChord(entry, entry);
  $('wheelNotice').textContent = $('stepNotice').textContent;
  wheelSteps.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  $('steps').children[index].scrollIntoView({ block: 'nearest' });
}

function wheelChoice(parent, entries, entry, caption) {
  const slot = document.createElement('div');
  slot.className = 'chord-slot';
  const listen = document.createElement('button');
  listen.className = 'chord-option';
  const sequence = entries.map((e) => wheelName(e.chord)).join(' → ');
  listen.title = tr('Play {0}', sequence) + (caption ? ' · ' + caption : '');
  listen.setAttribute('aria-label', listen.title);
  listen.innerHTML = icon('Play');
  listen.append(caption ? sequence : wheelName(entry.chord));
  if (caption) {
    const label = document.createElement('span');
    label.textContent = caption;
    listen.append(label);
  }
  listen.onclick = () => previewWheel(listen, entries);
  slot.append(listen);
  if (entry) {
    const before = parent === $('wheelBefore');
    const add = document.createElement('button');
    const name = wheelName(entry.chord);
    const from = wheelName(wheelFrom.chord);
    add.className = 'add-step';
    add.innerHTML = icon('Plus');
    add.title = !wheelAnchor
      ? tr('Add {0} at the end', name)
      : before
        ? tr('Insert {0} before {1}', name, from)
        : tr('Insert {0} after {1}', name, from);
    add.setAttribute('aria-label', add.title);
    add.onclick = () => addWheelStep(entry, wheelAnchor, before);
    slot.append(add);
  }
  parent.append(slot);
}

function drawWheelChoices() {
  stopWheel();
  const steps = editableSteps();
  const index = steps.indexOf(wheelAnchor);
  const previous = steps[index - 1];
  const next = wheelAnchor && steps[index + 1];
  const to = next || makeStep(wheelChords[wheelTarget.value]);
  const source = wheelName(wheelFrom.chord);
  const { before, after, passing } = wheelSuggestions(wheelFrom.chord, to.chord, previous?.chord, next?.chord);
  $('beforeTitle').textContent = tr('Before {0}', source);
  $('afterTitle').textContent = tr('After {0}', source);
  const between = $('betweenTitle');
  between.textContent = tr('Between {0} and {1}', source, next ? wheelName(to.chord) : '');
  if (!next) {
    between.append(wheelTarget);
  }
  $('wheelBefore').replaceChildren();
  $('wheelAfter').replaceChildren();
  $('wheelRoutes').replaceChildren();
  for (const c of before) {
    const item = makeStep(c);
    wheelChoice($('wheelBefore'), [previous, item, wheelFrom].filter(Boolean), item);
  }
  for (const c of after) {
    const item = makeStep(c);
    wheelChoice($('wheelAfter'), [wheelFrom, item, next].filter(Boolean), item);
  }
  const bass = (e) => Math.min(...pitches(e.shapes[e.voice] || [], tuning));
  const routes = $('wheelRoutes');
  wheelChoice(routes, [wheelFrom, to], null, tr('Direct'));
  for (const c of passing) {
    const item = makeStep(c, 1);
    const chromatic = bass(wheelFrom) + 1 === bass(item) && bass(to) === bass(item) + 1;
    const caption = c.suffix === '7' ? tr('Dominant') : chromatic ? tr('Chromatic bass') : tr('Diminished');
    wheelChoice(routes, [wheelFrom, item, to], item, caption);
  }
}

function selectWheelChord(entry, anchor) {
  stopWheel();
  wheelFrom = entry;
  wheelAnchor = anchor;
  const c = entry.chord;
  const name = wheelName(c);
  const minor = wheelMinor(c);
  showWheelChord(c);
  wheelCentre.title = tr('Play {0}', name);
  wheelCentre.setAttribute('aria-label', wheelCentre.title);
  $('wheelAppend').title = tr('Add {0} at the end', name);
  $('wheelAppend').querySelector('span').textContent = tr('Add {0}', name);
  const chosen = editableSteps().indexOf(anchor);
  [...wheelSteps.children].forEach((button, i) => setPressed(button, i === chosen));
  wheelSteps.children[chosen]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  wheelChords.forEach((candidate, i) => {
    const match = candidate.base === pitch(c.root) && (i >= 12) === minor;
    const button = $('wheelRings').children[i];
    const same = sameWheelChord(c, candidate);
    setPressed(button, same);
    button.classList.toggle('related', match && !same);
    wheelTarget.options[i].disabled = same;
  });
  if (!wheelTarget.value || wheelTarget.selectedOptions[0].disabled) {
    wheelTarget.selectedIndex = wheelChords.findIndex((ch) => ch.suffix === 'm' && ch.base === pc(pitch(c.root) + 2));
  }
  const hint = anchor
    ? tr('Use + to insert a chord before or after the selected step.')
    : tr('Tap a chord to hear it. Use + to add one chord at the end.');
  $('wheelHint').textContent = hint + ' ' + tr('Passing chords add one beat.');
  $('wheelNotice').textContent = '';
  drawWheelChoices();
}

function drawWheelSteps() {
  const start = writing ? arrangement.start : 0;
  $('wheelSection').textContent = writing ? arrangement.current.name : tr('Progression');
  wheelSteps.replaceChildren();
  editableSteps().forEach((entry, i) => {
    const button = document.createElement('button');
    const number = document.createElement('span');
    number.textContent = start + i + 1;
    const name = wheelName(entry.chord);
    button.append(number, name);
    button.title = tr('Select {0}', tr('{0} at position {1}', name, start + i + 1));
    button.setAttribute('aria-label', button.title);
    button.onclick = () => {
      selectWheelChord(entry, entry);
      wheelCentre.click();
    };
    wheelSteps.append(button);
  });
}

$('openWheel').onclick = () => {
  closeMenus();
  stopLoop();
  stop();
  wheelTarget.setAttribute('aria-label', tr('Destination chord'));
  wheelTarget.value = '';
  for (const [i, c] of wheelChords.entries()) {
    const button = $('wheelRings').children[i];
    button.title = tr('Select {0}', wheelName(c));
    button.setAttribute('aria-label', button.title);
  }
  drawWheelSteps();
  wheelDialog.showModal();
  const steps = editableSteps();
  const checked = writing ? selection() : [];
  const pair = checked.length === 2 && checked[1] === checked[0] + 1;
  const index = pair ? checked[0] : checked.at(-1) ?? Math.max(0, steps.length - 2);
  const anchor = steps[index];
  selectWheelChord(anchor || makeStep(current || wheelChords[0]), anchor);
  wheelDialog.scrollTop = 0;
};
wheelTarget.onchange = () => {
  drawWheelChoices();
  wheelTarget.focus();
};
wheelCentre.onclick = () => previewWheel(wheelCentre, [{ ...wheelFrom, beats: 1, picking: strummed }]);
$('wheelAppend').onclick = () => addWheelStep({ ...wheelFrom, beats: defaultBeats, picking: null });
wheelDialog.onclose = stopWheel;
window.addEventListener('hashchange', () => wheelDialog.close());
window.addEventListener('pagehide', stopWheel);
