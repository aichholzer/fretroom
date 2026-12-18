// The processor uses these stage numbers. Tones store the names.
const patchStages = [...pedalKeys.slice(0, 8), 'amp', ...pedalKeys.slice(8)];
const patchSections = ['Before split', 'Path A', 'Path B', 'After mix'];

function standardRoute() {
  return {
    lanes: [patchStages.slice(0, 5), patchStages.slice(5, 9), patchStages.slice(9, 13), patchStages.slice(13)],
    parallel: false,
    blend: 50
  };
}

function validRoute(route) {
  if (
    !route ||
    typeof route.parallel !== 'boolean' ||
    !Number.isInteger(route.blend) ||
    route.blend < 0 ||
    route.blend > 100
  ) {
    return false;
  }
  if (!Array.isArray(route.lanes) || route.lanes.length !== 4 || !route.lanes.every(Array.isArray)) {
    return false;
  }
  const all = route.lanes.flat();
  return all.length === patchStages.length && patchStages.every((stage) => all.includes(stage));
}

function signalLanes(route) {
  return route.parallel ? route.lanes : [route.lanes.flat()];
}

// A serial chain or a single split and merge always has a forward route to output.
// Empty branches pass their input straight to the mixer.
function routeBytes(route) {
  const order = route.lanes.flat().map((stage) => patchStages.indexOf(stage));
  let start = 0;
  const offsets = route.lanes.slice(0, 3).map((lane) => {
    start += lane.length;
    return route.parallel ? start : order.length;
  });
  return new Uint8Array([...order, ...offsets, route.blend]);
}

// The destination index is an insertion point in the original lane, before removal.
function moveStage(route, stage, lane, slot) {
  const lists = signalLanes(route).map((path) => path.slice());
  const origin = lists.findIndex((path) => path.includes(stage));
  if (origin < 0 || !lists[lane] || slot < 0 || slot > lists[lane].length) {
    return route;
  }
  const from = lists[origin].indexOf(stage);
  const to = origin === lane && slot > from ? slot - 1 : slot;
  if (origin === lane && from === to) {
    return route;
  }
  lists[origin].splice(from, 1);
  lists[lane].splice(to, 0, stage);
  // Keep split positions when returning to parallel after a serial edit.
  const lanes = route.parallel ? lists : route.lanes.map((path) => lists[0].splice(0, path.length));
  return { ...route, lanes };
}

function patchLinks(route) {
  const ends = route.parallel
    ? [
        ['in', 'split'],
        ['splitA', 'mixA'],
        ['splitB', 'mixB'],
        ['mix', 'out']
      ]
    : [['in', 'out']];
  const links = [];
  signalLanes(route).forEach((path, lane) => {
    const [first, last] = ends[lane];
    for (let i = 0; i <= path.length; i++) {
      links.push({ from: path[i - 1] ?? first, to: path[i] ?? last, lane, slot: i });
    }
  });
  return links;
}

// Moving a cord keeps the other end plugged in. The old gap closes automatically.
function patchJack(route, start, end) {
  const links = patchLinks(route);
  const source = links.find((link) => link.from === start);
  const target = links.find((link) => link.to === end);
  if (!source || !target || start === end) {
    return route;
  }
  if (patchStages.includes(end)) {
    return moveStage(route, end, source.lane, source.slot);
  }
  return moveStage(route, start, target.lane, target.slot);
}

// Alternate row direction to turn a cable at the edge of the board.
// Both branches start at the right-hand split and end at the left-hand mixer.
function patchLayout(route, width, viewportHeight = 900) {
  const compact = width < 620;
  const margin = compact ? 42 : width < 900 ? 64 : 87;
  const span = width - 2 * margin;
  const columns = Math.max(2, Math.min(6, Math.floor(span / (compact ? 107 : 127))));
  const size = Math.round(Math.min(compact ? 92 : 114, (span / columns) * 0.7));
  const short = !compact && viewportHeight < 890;
  const height = Math.round(Math.max(98, Math.min(size * 1.08, short ? 103 : 125)));
  const step = height + (short ? 21 : compact ? 24 : 29);
  const edge = compact ? 22 : margin / 2;
  const rows = [];
  const positions = {};
  signalLanes(route).forEach((path, lane) => {
    let count = Math.max(1, Math.ceil(path.length / columns));
    const branch = lane === 1 || lane === 2;
    if (branch && count % 2 === 0) {
      count++;
    }
    const reverse = branch || (lane === 0 && route.parallel && count % 2 === 0);
    for (let n = 0; n < count; n++) {
      const offset = Math.ceil((n * path.length) / count);
      const keys = path.slice(offset, Math.ceil(((n + 1) * path.length) / count));
      const rtl = reverse !== (n % 2 === 1);
      const y = (rows.length + 0.5) * step;
      const stride = span / Math.max(keys.length, 1);
      keys.forEach((key, i) => {
        const p = margin + stride * (i + 0.5);
        positions[key] = { x: rtl ? width - p : p, y, rtl, lane };
      });
      rows.push({ lane, keys, offset, rtl, y, stride });
    }
  });
  const first = rows[0];
  const last = rows.at(-1);
  positions.in = { x: first.rtl ? width - edge : edge, y: first.y, rtl: first.rtl };
  positions.out = { x: last.rtl ? edge : width - edge, y: last.y, rtl: last.rtl };
  if (route.parallel) {
    const y = rows.find((row) => row.lane === 2).y - step / 2;
    positions.split = { x: width - edge, y };
    positions.mix = { x: edge, y };
  }
  return { rows, positions, margin, width, size, height, step, total: rows.length * step };
}

function patchDrop(layout, key, x, y) {
  if (x < 0 || x > layout.width || y < 0 || y >= layout.total) {
    return null;
  }
  const row = layout.rows[Math.floor(y / layout.step)];
  const start = row.rtl ? layout.width - x : x;
  const n = (start - layout.margin) / row.stride;
  const own = row.keys.indexOf(key);
  const round = Math.floor(n);
  // Dropping on a neighbour moves into its place even at the centre of the pedal.
  const target = own >= 0 && Math.abs(n - round - 0.5) < 0.28 ? round + Number(own < round) : Math.round(n);
  const slot = Math.max(0, Math.min(row.keys.length, target));
  const gap = row.keys.length ? layout.margin + row.stride * slot : layout.width / 2;
  return { lane: row.lane, slot: row.offset + slot, x: row.rtl ? layout.width - gap : gap, y: row.y };
}
