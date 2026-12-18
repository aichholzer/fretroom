// Stable recording IDs let a saved tone follow its capture across UI languages.
const measuredCabs = [
  {
    id: 'mesa',
    name: 'Mesa 2×12',
    detail: 'Vintage 30 · MD421',
    captures: [
      ['mesa-edge-1', 'Cap edge', '25 mm'],
      ['mesa-cap-0', 'Dust cap', 'Grille'],
      ['mesa-cap-1', 'Dust cap', '25 mm'],
      ['mesa-cap-2', 'Dust cap', '51 mm'],
      ['mesa-edge-0', 'Cap edge', 'Grille'],
      ['mesa-edge-2', 'Cap edge', '51 mm'],
      ['mesa-edge-30', 'Cap edge', '25 mm', '30° off axis'],
      ['mesa-cone-0', 'Cone', 'Grille'],
      ['mesa-cone-1', 'Cone', '25 mm'],
      ['mesa-cone-2', 'Cone', '51 mm']
    ]
  },
  {
    id: 'emerald',
    name: '1960AX 4×12',
    detail: 'Greenback G12M',
    captures: [
      ['emerald-1', 'SM57', 'Upper left'],
      ['emerald-4', 'e606', 'Upper left'],
      ['emerald-5', 'SM57', 'Lower left'],
      ['emerald-6', 'e606', 'Lower left']
    ]
  },
  {
    id: 'brutal',
    name: 'BG412S 4×12',
    detail: 'Behringer BG412S',
    captures: [
      ['brutal-1', 'Vintage 30', 'SM57'],
      ['brutal-2', 'DV-77', 'SM57'],
      ['brutal-3', 'Rockdriver Jr.', 'e606'],
      ['brutal-11', 'Rockdriver Jr.', 'SM57']
    ]
  }
];

let customIR;
let irRequest = 0;
let cachedIR;
const nodeImpulses = new WeakMap();
const nodeRoutes = new WeakMap();
const nodeModels = new WeakMap();

function validCapture(ir) {
  if (typeof ir === 'string') {
    return Object.hasOwn(cabinetFiles, ir) && measuredCabs.some((bank) => bank.captures.some(([id]) => id === ir));
  }
  return ir && typeof ir.name === 'string' && ir.name.trim() && ir.name.length <= 80 && validImpulse(ir.data);
}

function cabinetImpulse(ir) {
  if (!ir) {
    return null;
  }
  const data = typeof ir === 'string' ? cabinetFiles[ir] : ir.data;
  if (cachedIR?.data !== data || cachedIR?.rate !== context.sampleRate) {
    cachedIR = { data, rate: context.sampleRate, taps: prepareImpulse(data, context.sampleRate) };
  }
  return cachedIR.taps;
}

// Only a cabinet change requires copying taps and rebuilding the filter.
function sendTone(node, settings, impulse, routing, neural) {
  if (!node) {
    return;
  }
  const changedIR = nodeImpulses.get(node) !== impulse;
  const changedRoute = routing && nodeRoutes.get(node) !== routing;
  const changedModel = nodeModels.get(node) !== neural;
  if (!changedIR && !changedRoute && !changedModel) {
    node.port.postMessage(settings);
  } else {
    node.port.postMessage({
      settings,
      neural: changedModel ? neural : undefined,
      impulse: changedIR ? impulse : undefined,
      routing: changedRoute ? routeBytes(routing) : undefined
    });
    nodeImpulses.set(node, impulse);
    nodeRoutes.set(node, routing);
    nodeModels.set(node, neural);
  }
}

function labelCabinets() {
  const select = $('ampCab');
  const selected = select.value || '0';
  const modelled = document.createElement('optgroup');
  modelled.label = tr('Modelled cabinets');
  const measured = document.createElement('optgroup');
  measured.label = tr('Measured cabinets');
  cabinets.forEach((label, i) => modelled.append(new Option(tr(label), i)));
  measuredCabs.forEach(({ id, name }) => measured.append(new Option(name, id)));
  select.replaceChildren(modelled, measured);
  if (customIR) {
    select.add(new Option(customIR.name, 'custom'));
  }
  select.value = selected;
  showCaptures($('ampMic').value);
}

function showCaptures(selected) {
  const bank = measuredCabs.find((item) => item.id === $('ampCab').value);
  $('captureBar').hidden = !bank;
  if (bank) {
    $('captureDetail').textContent = bank.detail;
    const options = bank.captures.map(
      ([id, ...parts]) => new Option(parts.map((part) => tr(part)).join(' · '), id, false, id === selected)
    );
    $('ampMic').replaceChildren(...options);
    labelCapture();
  }
}

function labelCapture() {
  $('captureValue').textContent = $('ampMic').selectedOptions[0].text;
}
$('ampMic').oninput = labelCapture;

function restoreCabinet(ir) {
  if (ir && typeof ir === 'object') {
    customIR = ir;
    labelCabinets();
    $('ampCab').value = 'custom';
  } else if (ir) {
    $('ampCab').value = measuredCabs.find((bank) => bank.captures.some(([id]) => id === ir)).id;
  }
  showCaptures(ir);
}

function stepCapture(delta) {
  const mic = $('ampMic');
  mic.selectedIndex = (mic.selectedIndex + delta + mic.length) % mic.length;
  mic.dispatchEvent(new Event('input', { bubbles: true }));
}
$('prevCapture').onclick = () => stepCapture(-1);
$('nextCapture').onclick = () => stepCapture(1);

function cancelIRLoad() {
  irRequest++;
  $('loadIR').disabled = false;
  $('irStatus').textContent = '';
}

$('loadIR').onclick = () => $('irFile').click();
$('irFile').onchange = async (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) {
    return;
  }
  cancelNAMLoad();
  cancelIRLoad();
  const request = irRequest;
  const invalid = () => {
    $('irStatus').textContent = tr('Choose a mono or stereo WAV file up to 4 MB.');
  };
  if (file.size > 4 * 1024 * 1024) {
    invalid();
    return;
  }
  $('loadIR').disabled = true;
  $('irStatus').textContent = tr('Reading the impulse response…');
  try {
    const bytes = await file.arrayBuffer();
    if (request !== irRequest) {
      return;
    }
    const header = new TextDecoder().decode(bytes.slice(0, 12));
    if (!header.startsWith('RIFF') || !header.endsWith('WAVE')) {
      invalid();
      return;
    }
    const decoder = new OfflineAudioContext(1, 1, 48000);
    const audio = await decoder.decodeAudioData(bytes);
    if (request !== irRequest) {
      return;
    }
    if (audio.numberOfChannels > 2) {
      invalid();
      return;
    }
    const samples = audio.getChannelData(0);
    if (audio.numberOfChannels === 2) {
      const right = audio.getChannelData(1);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = (samples[i] + right[i]) / 2;
      }
    }
    const name =
      file.name
        .replace(/\.wav$/i, '')
        .trim()
        .slice(0, 80) || tr('Custom IR');
    const ir = { name, data: encodeImpulse(samples) };
    cabinetImpulse(ir);
    restoreCabinet(ir);
    $('ampCab').dispatchEvent(new Event('input', { bubbles: true }));
  } catch {
    if (request === irRequest) {
      $('irStatus').textContent = tr('Could not read this impulse response. Choose a WAV file with an audible signal.');
    }
  } finally {
    if (request === irRequest) {
      $('loadIR').disabled = false;
    }
  }
};
