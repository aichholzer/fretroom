const patchSurface = $('patchSurface');
const stageNames = Object.assign({ amp: 'Amp' }, ...pedalGroups.map(([, group]) => group));
const pedalUnits = new Map();
const sockets = new Map();
const terminals = { in: 'Input', out: 'Output', split: 'Split', mix: 'Mix' };
let chosenStage = 'overdrive';
let boardGeometry;
let drawnRoute;
let patchDrag;
let looseJack;
let scrollFrame;
let snapFrame;

function jack(unit, key, side, variant = '') {
  const button = document.createElement('button');
  button.className = 'patch-jack ' + variant;
  button.dataset.pin = side + ':' + key;
  sockets.set(button.dataset.pin, button);
  unit.append(button);
}

function makePedalboard() {
  patchStages.forEach((key, i) => {
    const unit = document.createElement('div');
    unit.className = 'patch-unit';
    unit.dataset.stage = key;
    unit.style.setProperty(
      '--paint',
      [
        '#a9bdc5',
        '#6f9cf7',
        '#2fb89f',
        '#c98be1',
        '#ffca55',
        '#e88835',
        '#de6342',
        '#e47893',
        '#eee2bf',
        '#57c4da',
        '#8b9afd',
        '#ba88df',
        '#eb87af',
        '#f4a949',
        '#6ac3a8',
        '#8ca3bc',
        '#b8a4f9'
      ][i]
    );
    unit.innerHTML = `<button class="patch-handle" aria-describedby="moveHint">
      <span class="patch-dial" aria-hidden="true"></span>
      <span class="patch-name"></span></button>
      <button class="patch-stomp"><i class="patch-led"></i><i class="patch-switch"></i></button>`;
    jack(unit, key, 'in');
    jack(unit, key, 'out');
    const grip = unit.firstElementChild;
    grip.onkeydown = (event) => patchKeys(event, key);
    grip.onclick = () => chooseStage(key);
    unit.querySelector('.patch-stomp').onclick = () => {
      chooseStage(key);
      if (key === 'amp') {
        togglePedalboard(false);
        $('ampModel').focus();
      } else {
        toneControls[key].parentElement.firstElementChild.click();
      }
    };
    pedalUnits.set(key, unit);
    patchSurface.append(unit);
  });
  for (const key of Object.keys(terminals)) {
    const unit = document.createElement('div');
    unit.className = 'patch-terminal';
    unit.dataset.stage = key;
    unit.innerHTML = '<span></span>';
    if (key === 'split' || key === 'mix') {
      const split = key === 'split';
      jack(unit, key, split ? 'in' : 'out', split ? 'north' : 'south');
      for (const branch of ['A', 'B']) {
        jack(unit, key + branch, split ? 'out' : 'in', 'port-' + branch);
      }
    } else {
      jack(unit, key, key === 'in' ? 'out' : 'in');
    }
    pedalUnits.set(key, unit);
    patchSurface.append(unit);
  }
  labelPedalboard();
}

function labelPedalboard() {
  const paths = $('patchPath');
  paths.replaceChildren(...patchSections.map((name, i) => new Option(tr(name), i)));
  for (const [key, unit] of pedalUnits) {
    const name = tr(stageNames[key] ?? terminals[key]);
    if (terminals[key]) {
      unit.firstElementChild.textContent = name;
    } else {
      unit.querySelector('.patch-name').textContent = name;
      unit.querySelector('.patch-handle').setAttribute('aria-label', tr('Move {0}', name));
      unit.querySelector('.patch-stomp').setAttribute('aria-label', key === 'amp' ? tr('Amp controls') : name);
    }
  }
  for (const [pin, button] of sockets) {
    const [side, key] = pin.split(':');
    const name = tr(stageNames[key] ?? terminals[key] ?? '');
    const label = name
      ? side === 'in'
        ? tr('{0} input jack', name)
        : tr('{0} output jack', name)
      : key.startsWith('split')
        ? tr('Split output {0}', key.at(-1))
        : tr('Mix input {0}', key.at(-1));
    button.setAttribute('aria-label', label);
    button.title = label;
    button.onclick = () => clickSocket(button);
  }
  boardTitle();
}

function boardTitle() {
  $('boardToggle').querySelector('span').textContent = $('pedalboard').hidden ? tr('Pedalboard') : tr('Amp controls');
}

function togglePedalboard(open) {
  cancelPatchDrag();
  $('pedalboard').hidden = !open;
  $('boardToggle').setAttribute('aria-expanded', String(open));
  ampDialog.classList.toggle('patch-open', open);
  ampDialog.scrollTop = 0;
  boardTitle();
  if (open) {
    drawnRoute = null;
    syncPedalboard(currentTone());
  }
}

function chooseStage(key) {
  chosenStage = key;
  for (const [id, unit] of pedalUnits) {
    unit.classList.toggle('chosen', id === key);
  }
  const path = signalLanes(pedalRoute);
  const lane = path.findIndex((p) => p.includes(key));
  const index = path[lane].indexOf(key);
  const isAmp = key === 'amp';
  const name = tr(stageNames[key]);
  $('patchPath').hidden = !pedalRoute.parallel;
  $('patchPath').value = lane;
  $('patchSelection').textContent = isAmp ? tr(ampVoices[Number($('ampModel').value)]) : name;
  $('patchAmpSettings').hidden = !isAmp;
  $('patchAmount').hidden = isAmp;
  if (!isAmp) {
    const slider = $('patchLevel');
    slider.value = toneControls[key].value;
    slider.setAttribute('aria-label', tr('{0} amount', name));
    showLevel(slider);
  }
  $('patchEarlier').disabled = index === 0;
  $('patchLater').disabled = index === path[lane].length - 1;
}

function syncPedalboard(tone) {
  if ($('pedalboard').hidden || !ampDialog.open) {
    return;
  }
  const { parallel, blend } = pedalRoute;
  setPressed($('patchSeries'), !parallel);
  setPressed($('patchParallel'), parallel);
  $('patchBlendWrap').hidden = !parallel;
  $('patchBlend').value = blend;
  const percent = (n) => (n / 100).toLocaleString(document.documentElement.lang, { style: 'percent' });
  $('patchA').textContent = 'A ' + percent(100 - blend);
  $('patchB').textContent = 'B ' + percent(blend);
  setPressed($('patchA'), blend === 0);
  setPressed($('patchB'), blend === 100);
  patchSurface.dataset.solo = parallel && blend === 0 ? 'A' : parallel && blend === 100 ? 'B' : '';
  $('patchBlend').setAttribute('aria-valuetext', $('patchA').textContent + ', ' + $('patchB').textContent);
  $('patchBlend').style.setProperty('--amount', blend + '%');
  patchSurface.classList.toggle('global-bypass', bypass);
  for (const key of patchStages) {
    const unit = pedalUnits.get(key);
    const active = key === 'amp' ? !!(tone.model || tone.ir || tone.cab > 1) : !!tone[key];
    const value = key === 'amp' ? tone.gain : tone[key];
    if (key === 'amp') {
      unit.querySelector('.patch-name').textContent = tr(ampVoices[tone.model]);
    } else {
      setPressed(unit.querySelector('.patch-stomp'), active);
      unit.querySelector('.patch-dial').style.transform = 'rotate(' + (value * 2.7 - 135) + 'deg)';
    }
    unit.classList.toggle('lit', active);
    unit.firstElementChild.title =
      key === 'amp' ? tr('Amp controls') : tr(stageNames[key]) + ' · ' + (active ? percent(value) : tr('Off'));
  }
  chooseStage(chosenStage);
  const changed = drawnRoute?.lanes !== pedalRoute.lanes || drawnRoute?.parallel !== parallel;
  if (changed || boardGeometry?.width !== patchSurface.clientWidth) {
    layoutBoard(changed && !!drawnRoute);
  }
}

function commitPatch(route, key) {
  if (route === pedalRoute) {
    return;
  }
  pedalRoute = route;
  if (key) {
    chosenStage = key;
  }
  editSound();
  if (key) {
    const lanes = signalLanes(route);
    const lane = lanes.findIndex((path) => path.includes(key));
    $('patchNotice').textContent = tr(
      '{0} moved to {1}, position {2}.',
      tr(stageNames[key]),
      tr(route.parallel ? patchSections[lane] : 'Series'),
      lanes[lane].indexOf(key) + 1
    );
  }
}

function placeStage(key, lane, slot) {
  commitPatch(moveStage(pedalRoute, key, lane, slot), key);
}

function nudgeStage(key, delta, across = false) {
  const lanes = signalLanes(pedalRoute);
  const origin = lanes.findIndex((path) => path.includes(key));
  const index = lanes[origin].indexOf(key);
  const dest = across ? origin + delta : origin;
  if (!lanes[dest]) {
    return;
  }
  placeStage(key, dest, across ? Math.min(index, lanes[dest].length) : index + (delta < 0 ? -1 : 2));
}

function patchKeys(event, key) {
  const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
  if (!delta || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  event.preventDefault();
  chooseStage(key);
  nudgeStage(key, delta, event.key === 'ArrowUp' || event.key === 'ArrowDown');
}

$('boardToggle').onclick = () => togglePedalboard($('pedalboard').hidden);
$('patchAmpSettings').onclick = () => {
  togglePedalboard(false);
  $('ampModel').focus();
};
$('patchSeries').onclick = () => {
  if (pedalRoute.parallel) {
    commitPatch({ ...pedalRoute, parallel: false });
  }
};
$('patchParallel').onclick = () => {
  if (!pedalRoute.parallel) {
    commitPatch({ ...pedalRoute, parallel: true });
  }
};
$('patchDefault').onclick = () => commitPatch(standardRoute());
$('patchBlend').oninput = (e) => commitPatch({ ...pedalRoute, blend: e.target.valueAsNumber });
$('patchA').onclick = () => commitPatch({ ...pedalRoute, blend: pedalRoute.blend === 0 ? 50 : 0 });
$('patchB').onclick = () => commitPatch({ ...pedalRoute, blend: pedalRoute.blend === 100 ? 50 : 100 });
$('patchEarlier').onclick = () => nudgeStage(chosenStage, -1);
$('patchLater').onclick = () => nudgeStage(chosenStage, 1);
$('patchPath').onchange = (event) => {
  const lane = Number(event.target.value);
  placeStage(chosenStage, lane, pedalRoute.lanes[lane].length);
};
$('patchLevel').oninput = (e) => {
  const slider = toneControls[chosenStage];
  slider.value = e.target.value;
  slider.dispatchEvent(new Event('input', { bubbles: true }));
};

let leads = [];

function placeUnit(unit, x, y) {
  unit.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%)';
}

function layoutBoard(animate) {
  const width = patchSurface.clientWidth;
  if (!width) {
    return;
  }
  if (patchDrag) {
    finishDrag(patchDrag);
  }
  endCable();
  cancelAnimationFrame(snapFrame);
  const prior = boardGeometry;
  boardGeometry = patchLayout(pedalRoute, width, window.innerHeight);
  const { positions, size, height, total } = boardGeometry;
  const moving = [];
  patchSurface.style.setProperty('--box-w', size + 'px');
  patchSurface.style.setProperty('--box-h', height + 'px');
  patchSurface.style.height = total + 'px';
  patchSurface.classList.toggle('parallel', pedalRoute.parallel);
  const origin = patchSurface.getBoundingClientRect();
  for (const [key, unit] of pedalUnits) {
    const next = positions[key];
    unit.hidden = !next;
    if (!next) {
      continue;
    }
    unit.classList.toggle('reverse', next.rtl || key === 'split' || key === 'mix');
    unit.dataset.lane = next.lane ?? '';
    if (animate && prior?.positions[key] && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const box = unit.getBoundingClientRect();
      moving.push({ unit, next, x: box.left + box.width / 2 - origin.left, y: box.top + box.height / 2 - origin.top });
    } else {
      placeUnit(unit, next.x, next.y);
    }
  }
  drawnRoute = pedalRoute;
  const paths = signalLanes(pedalRoute);
  paths.forEach((path, lane) =>
    path.forEach((key, i) => {
      const name = tr(stageNames[key]);
      const description = tr('{0}, position {1} of {2}', name, i + 1, path.length);
      pedalUnits
        .get(key)
        .firstElementChild.setAttribute(
          'aria-description',
          tr(pedalRoute.parallel ? patchSections[lane] : 'Series') + ', ' + description
        );
    })
  );
  leads = patchLinks(pedalRoute).map((link) => {
    const start = sockets.get('out:' + link.from);
    const end = sockets.get('in:' + link.to);
    const wire = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    wire.dataset.lane = link.lane;
    wire.dataset.from = link.from;
    wire.dataset.to = link.to;
    wire.innerHTML =
      '<path class="cable-shadow"/><path class="cable-core"/><path class="cable-light"/><path class="cable-arrow"/>';
    if (pedalRoute.parallel && !paths[link.lane].length) {
      wire.classList.add('thru');
    }
    return { start, end, wire };
  });
  $('patchCords').replaceChildren(...leads.map(({ wire }) => wire));
  const start = performance.now();
  function settle(time) {
    const t = Math.max(0, Math.min(1, (time - start) / 170));
    for (const { unit, x, y, next } of moving) {
      placeUnit(unit, next.x + (x - next.x) * (1 - t) ** 3, next.y + (y - next.y) * (1 - t) ** 3);
    }
    drawCords();
    if (t < 1) {
      snapFrame = requestAnimationFrame(settle);
    } else if (
      ampDialog.contains(document.activeElement) &&
      document.activeElement.classList.contains('patch-handle')
    ) {
      document.activeElement.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  if (moving.length) {
    settle(start);
  } else {
    drawCords();
  }
}

// Read the visible socket positions after placement. The wire ends stay on their plugs
// through a drag, a row change, and the short slide into the new position.
function jackPoint(button, origin) {
  const box = button.getBoundingClientRect();
  const vertical = button.classList.contains('north') ? -1 : button.classList.contains('south') ? 1 : 0;
  const right = button.dataset.pin.startsWith('out:') !== button.parentElement.classList.contains('reverse');
  return {
    x: box.left + box.width / 2 - origin.left,
    y: box.top + box.height / 2 - origin.top,
    dx: vertical ? 0 : right ? 1 : -1,
    dy: vertical
  };
}

function cablePath(a, b) {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const spread = Math.min(130, Math.max(20, dx * 0.42 + dy * 0.25));
  const slack = Math.min(32, dx * 0.32 + 3);
  if (a.dy || b.dy) {
    const side = a.dy ? a : b;
    const plug = a.dy ? b : a;
    const bend = side.y + side.dy * Math.min(dy * 0.8, 92);
    const y1 = a.dy ? bend : plug.y;
    const y2 = a.dy ? plug.y : bend;
    return `M${a.x} ${a.y} C${side.x} ${y1} ${side.x} ${y2} ${b.x} ${b.y}`;
  }
  if (a.dx === b.dx && a.dx && dy > 12) {
    const reach = a.dx * Math.min(68, dy * 0.44);
    return (
      'M' + a.x + ' ' + a.y + ' C' + (a.x + reach) + ' ' + a.y + ' ' + (b.x + reach) + ' ' + b.y + ' ' + b.x + ' ' + b.y
    );
  }
  const droop = slack * 1.3 * Math.max(0, 1 - dy / 110);
  return (
    'M' +
    a.x +
    ' ' +
    a.y +
    ' C' +
    (a.x + a.dx * spread) +
    ' ' +
    (a.y + droop) +
    ' ' +
    (b.x + b.dx * spread) +
    ' ' +
    (b.y + droop) +
    ' ' +
    b.x +
    ' ' +
    b.y
  );
}

function drawCords() {
  const origin = patchSurface.getBoundingClientRect();
  const curves = leads.map(({ start, end }) => [jackPoint(start, origin), jackPoint(end, origin)]);
  leads.forEach(({ wire }, i) => {
    const [a, b] = curves[i];
    const branch = Number(wire.dataset.lane);
    const empty = wire.classList.contains('thru') && (branch === 1 || branch === 2);
    const midpoint = empty ? boardGeometry.rows.find((row) => row.lane === branch).y : null;
    const reach = Math.min(95, boardGeometry.width * 0.16);
    const curve = empty
      ? `M${a.x} ${a.y} C${a.x - reach} ${a.y} ${a.x - reach / 2} ${midpoint} ${a.x - reach} ${midpoint} L${b.x + reach} ${midpoint} C${b.x + reach / 2} ${midpoint} ${b.x + reach} ${b.y} ${b.x} ${b.y}`
      : cablePath(a, b);
    for (let n = 0; n < 3; n++) {
      wire.children[n].setAttribute('d', curve);
    }
    const dx = Math.abs(a.x - b.x);
    const arrow = wire.lastElementChild;
    if (Math.abs(a.y - b.y) < 1 && dx >= 42 && a.dx === -b.dx && !wire.classList.contains('held')) {
      const y = midpoint ?? a.y + Math.min(32, dx * 0.32 + 3) * 0.975;
      const x = (a.x + b.x) / 2;
      arrow.setAttribute('d', `M${x - 3 * a.dx} ${y - 2.4} L${x + 3 * a.dx} ${y} L${x - 3 * a.dx} ${y + 2.4}Z`);
    } else {
      arrow.removeAttribute('d');
    }
  });
}

function jackPair(a, b) {
  const [side, key] = a.dataset.pin.split(':');
  const [otherSide, other] = b.dataset.pin.split(':');
  if (side === otherSide || other === key) {
    return pedalRoute;
  }
  return side === 'out' ? patchJack(pedalRoute, key, other) : patchJack(pedalRoute, other, key);
}

function endCable() {
  looseJack = null;
  $('patchLead').replaceChildren();
  patchSurface.classList.remove('patching');
  for (const button of sockets.values()) {
    button.classList.remove('waiting', 'target', 'hot');
  }
}

function beginCable(button) {
  endCable();
  looseJack = button;
  button.classList.add('waiting');
  patchSurface.classList.add('patching');
  for (const socket of sockets.values()) {
    if (!socket.parentElement.hidden && jackPair(button, socket) !== pedalRoute) {
      socket.classList.add('target');
    }
  }
  $('patchLead').innerHTML =
    '<path class="cable-shadow"/><path class="cable-core"/><path class="cable-light"/><circle r="6" fill="#fbd173" stroke="#171716" stroke-width="2"/>';
  $('patchNotice').textContent = tr('Connect to another jack');
}

function clickSocket(button) {
  if (!looseJack) {
    beginCable(button);
    return;
  }
  const next = jackPair(looseJack, button);
  endCable();
  commitPatch(next);
}

function previewCable(x, y) {
  const origin = patchSurface.getBoundingClientRect();
  let nearest = null;
  let distance = 26;
  for (const button of sockets.values()) {
    if (!button.classList.contains('target')) {
      continue;
    }
    const point = jackPoint(button, origin);
    const gap = Math.hypot(x - point.x, y - point.y);
    if (gap < distance) {
      nearest = button;
      distance = gap;
    }
  }
  for (const socket of sockets.values()) {
    socket.classList.toggle('hot', socket === nearest);
  }
  const end = nearest ? jackPoint(nearest, origin) : { x, y, dx: 0, dy: 0 };
  const curve = cablePath(jackPoint(looseJack, origin), end);
  for (const path of $('patchLead').querySelectorAll('path')) {
    path.setAttribute('d', curve);
  }
  const tip = $('patchLead').lastElementChild;
  tip.setAttribute('cx', end.x);
  tip.setAttribute('cy', end.y);
  return nearest;
}

function dragFrame() {
  const drag = patchDrag;
  if (!drag?.moving || (drag.pin && !looseJack)) {
    return;
  }
  const rect = patchSurface.getBoundingClientRect();
  const x = drag.x - rect.left,
    y = drag.y - rect.top;
  if (drag.pin) {
    drag.hit = previewCable(x, y);
  } else {
    placeUnit(drag.unit, x - drag.offsetX, y - drag.offsetY);
    drawCords();
    const spot = patchDrop(boardGeometry, drag.key, x, y);
    const marker = $('patchMarker');
    drag.spot = spot;
    marker.hidden = !spot;
    if (spot) {
      placeUnit(marker, spot.x, spot.y);
    }
  }
  // Reach the rest of a long board with the same held pointer.
  const view = ampDialog.getBoundingClientRect();
  const edge = 48;
  const delta = drag.y < view.top + edge ? -9 : drag.y > view.bottom - edge ? 9 : 0;
  if (delta) {
    const previous = ampDialog.scrollTop;
    ampDialog.scrollTop += delta;
    if (ampDialog.scrollTop !== previous) {
      scrollFrame = requestAnimationFrame(dragFrame);
    }
  }
}

patchSurface.onpointerdown = (event) => {
  if (!event.isPrimary || event.button !== 0 || patchDrag) {
    return;
  }
  const handle = event.target.closest('.patch-handle,.patch-jack');
  if (!handle) {
    return;
  }
  const unit = handle.parentElement;
  const key = unit.dataset.stage;
  const pin = handle.dataset.pin;
  if (!pin) {
    endCable();
    chooseStage(key);
  }
  const rect = unit.getBoundingClientRect();
  patchDrag = {
    unit,
    key,
    pin,
    handle,
    pointer: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    offsetX: event.clientX - rect.left - rect.width / 2,
    offsetY: event.clientY - rect.top - rect.height / 2
  };
  handle.setPointerCapture(event.pointerId);
};

patchSurface.onpointermove = (event) => {
  const drag = patchDrag;
  if (!drag) {
    if (looseJack) {
      const box = patchSurface.getBoundingClientRect();
      previewCable(event.clientX - box.left, event.clientY - box.top);
    }
    return;
  }
  if (drag.pointer !== event.pointerId) {
    return;
  }
  if (!drag.moving) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) {
      return;
    }
    drag.moving = true;
    cancelAnimationFrame(snapFrame);
    if (drag.pin) {
      beginCable(drag.handle);
    } else {
      drag.unit.classList.add('lifted');
      for (const { wire, start, end } of leads) {
        if (start.parentElement === drag.unit || end.parentElement === drag.unit) {
          wire.classList.add('held');
          $('patchLead').append(wire);
        }
      }
    }
  }
  drag.x = event.clientX;
  drag.y = event.clientY;
  cancelAnimationFrame(scrollFrame);
  scrollFrame = requestAnimationFrame(dragFrame);
};

function finishDrag(drag) {
  patchDrag = null;
  cancelAnimationFrame(scrollFrame);
  if (drag.handle.hasPointerCapture(drag.pointer)) {
    drag.handle.releasePointerCapture(drag.pointer);
  }
  drag.unit.classList.remove('lifted');
  $('patchMarker').hidden = true;
  endCable();
}

function cancelPatchDrag() {
  cancelAnimationFrame(snapFrame);
  endCable();
  if (patchDrag) {
    finishDrag(patchDrag);
    if (ampDialog.open && !$('pedalboard').hidden) {
      layoutBoard(true);
    }
  }
}

patchSurface.onpointerup = (event) => {
  const drag = patchDrag;
  if (!drag || drag.pointer !== event.pointerId) {
    return;
  }
  if (!drag.moving) {
    patchDrag = null;
    return;
  }
  cancelAnimationFrame(scrollFrame);
  drag.x = event.clientX;
  drag.y = event.clientY;
  dragFrame();
  finishDrag(drag);
  // Ignore only the synthetic click that follows a completed drag.
  const ignore = (e) => {
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  drag.handle.addEventListener('click', ignore, { capture: true, once: true });
  setTimeout(() => drag.handle.removeEventListener('click', ignore, true), 0);
  const next = drag.pin
    ? drag.hit
      ? jackPair(drag.handle, drag.hit)
      : pedalRoute
    : drag.spot
      ? moveStage(pedalRoute, drag.key, drag.spot.lane, drag.spot.slot)
      : pedalRoute;
  if (next === pedalRoute) {
    layoutBoard(true);
  } else {
    commitPatch(next, drag.pin ? undefined : drag.key);
  }
};
patchSurface.onlostpointercapture = (event) => {
  if (patchDrag?.pointer === event.pointerId) {
    cancelPatchDrag();
  }
};
patchSurface.onpointercancel = (event) => {
  if (patchDrag?.pointer === event.pointerId) {
    cancelPatchDrag();
  }
};
ampDialog.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && (patchDrag || looseJack)) {
    event.preventDefault();
    cancelPatchDrag();
  }
});
ampDialog.addEventListener('pointerdown', (event) => {
  if (!patchDrag && looseJack && !event.target.closest('.patch-jack')) {
    endCable();
  }
});
new ResizeObserver(() => {
  if (!$('pedalboard').hidden && ampDialog.open && boardGeometry?.width !== patchSurface.clientWidth) {
    cancelPatchDrag();
    layoutBoard(false);
  }
}).observe(patchSurface);
window.addEventListener('resize', () => {
  if (!$('pedalboard').hidden && ampDialog.open) {
    cancelPatchDrag();
    layoutBoard(false);
  }
});
makePedalboard();
