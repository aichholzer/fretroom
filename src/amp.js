const ampDialog = $('ampDialog');
const drySettings = toneParameters(initialTone);
let pedalRoute = standardRoute();
let bypass = false;
let ampModule;
let ampLoading;
let playbackInput;
let playbackVolume;
let playbackAmp;

// The loop and individual plucks keep the same input while the worklet loads.
function guitarOutput() {
  if (!playbackInput) {
    playbackInput = context.createGain();
    playbackVolume = context.createGain();
    playbackInput.connect(playbackVolume);
    playbackVolume.connect(context.destination);
  }
  return playbackInput;
}

function ampSettings() {
  return bypass ? drySettings : toneParameters(currentTone());
}

function createAmp() {
  const tone = currentTone();
  const impulse = bypass ? null : cabinetImpulse(tone.ir);
  const neural = bypass ? null : neuralModel(tone.neural);
  const node = new AudioWorkletNode(context, 'guitar-amp', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [2],
    processorOptions: { module: ampModule, settings: ampSettings(), impulse, routing: routeBytes(pedalRoute), neural }
  });
  nodeImpulses.set(node, impulse);
  nodeRoutes.set(node, pedalRoute);
  nodeModels.set(node, neural);
  node.onprocessorerror = ampUnavailable;
  return node;
}

const unavailableMessage = 'Amp unavailable. Playback is dry. Try a browser with AudioWorklet and WebAssembly enabled.';

function ampUnavailable() {
  disconnectInput();
  if (playbackAmp) {
    playbackInput.disconnect();
    playbackAmp.disconnect();
    playbackAmp = null;
    playbackInput.connect(playbackVolume);
  }
  $('ampSettings').disabled = $('ampBypass').disabled = $('connectInput').disabled = true;
  $('ampError').textContent = tr(unavailableMessage);
  $('ampError').hidden = false;
  if (!ampDialog.open) {
    error(unavailableMessage);
  }
  updateAmp();
}

async function loadAmp() {
  const bytes = Uint8Array.from(atob(ampBytes), (c) => c.charCodeAt(0));
  ampModule = await WebAssembly.compile(bytes);
  await context.audioWorklet.addModule(ampWorklet);
  guitarOutput();
  playbackAmp = createAmp();
  playbackInput.disconnect();
  playbackInput.connect(playbackAmp);
  playbackAmp.connect(playbackVolume);
  $('ampSettings').disabled = $('ampBypass').disabled = false;
  $('connectInput').disabled = !navigator.mediaDevices?.getUserMedia;
  if ($('connectInput').disabled) {
    inputStatus('Audio input is unavailable. Open Fretroom over HTTPS or on localhost.');
  }
  updateAmp();
}

const toneControls = {
  model: $('ampModel'),
  cab: $('ampCab'),
  gain: $('ampGain'),
  bass: $('ampBass'),
  mids: $('ampMids'),
  treble: $('ampTone'),
  time: $('delayTime'),
  feedback: $('delayFeedback')
};
const toneMenu = $('tonePreset');
const toneName = $('toneName');
let savedTones = [];
let toneIndex = 0;

function currentTone() {
  const tone = Object.fromEntries(Object.entries(toneControls).map(([id, control]) => [id, Number(control.value)]));
  // Measured responses replace the modelled speaker at the same signal stage.
  if (!Number.isFinite(tone.cab)) {
    tone.cab = 1;
    tone.ir = $('ampCab').value === 'custom' ? customIR : $('ampMic').value;
  }
  if (!Number.isFinite(tone.model)) {
    tone.model = 10;
    tone.neural = selectedNeural();
    if (neuralProfile(tone.neural).cab === 1) {
      tone.cab = 0;
      delete tone.ir;
    }
  }
  tone.routing = pedalRoute;
  return tone;
}

function showLevel(slider) {
  const value = slider.valueAsNumber;
  const unit = slider.dataset.unit;
  const lang = document.documentElement.lang;
  const text = unit
    ? value.toLocaleString(lang) + ' ' + unit
    : value === 0 && slider.classList.contains('pedal-amount')
      ? tr('Off')
      : (value / 100).toLocaleString(lang, { style: 'percent' });
  const label = slider.previousElementSibling;
  label.textContent = text;
  label.setAttribute('aria-hidden', 'true');
  slider.setAttribute('aria-valuetext', text);
  const fraction = (value - Number(slider.min)) / (Number(slider.max || 100) - Number(slider.min));
  slider.style.setProperty('--amount', 100 * fraction + '%');
}

function updateAmp() {
  const tone = currentTone();
  const active = playbackAmp && !bypass && (tone.model || tone.ir || tone.cab > 1 || pedalKeys.some((id) => tone[id]));
  for (const button of [$('openAmp'), $('stageAmp')]) {
    button.classList.toggle('active', !!active);
  }
  setPressed($('ampBypass'), bypass);
  for (const control of document.querySelectorAll('.amp-dials input')) {
    control.disabled = !tone.model;
  }
  const match = updateCaptureMode(tone);
  $('ampCab').options[0].text = match === 1 ? tr('Matched') : tr('Matched') + ' · ' + cabinets[match];
  for (const id of pedalKeys) {
    const slider = toneControls[id];
    setPressed(slider.parentElement.firstElementChild, tone[id] > 0);
    if (tone[id]) {
      slider.dataset.last = tone[id];
    }
  }
  pedalGroups.forEach(([name, group], i) => {
    const count = Object.keys(group).filter((id) => tone[id]).length;
    const button = $('pedalGroups').children[i];
    button.lastElementChild.textContent = count || '';
    button.setAttribute('aria-label', tr(name) + ', ' + tr('{0} active', count));
  });
  const settings = bypass ? drySettings : toneParameters(tone);
  const impulse = bypass ? null : cabinetImpulse(tone.ir);
  const neural = bypass ? null : neuralModel(tone.neural);
  const dry = $('dryPlayback').checked;
  sendTone(playbackAmp, dry ? drySettings : settings, dry ? null : impulse, pedalRoute, dry ? null : neural);
  sendTone(liveInput?.amp, settings, impulse, pedalRoute, neural);
  syncPedalboard(tone);
}

function showPedalGroup(index) {
  pedalGroups.forEach(([, group], i) => {
    setPressed($('pedalGroups').children[i], i === index);
    for (const id of Object.keys(group)) {
      toneControls[id].parentElement.hidden = i !== index;
    }
  });
  $('echoControls').hidden = index !== 3;
}

function buildPedals() {
  $('delayTime').dataset.unit = 'ms';
  pedalGroups.forEach(([, group], i) => {
    const tab = document.createElement('button');
    tab.innerHTML = '<span></span><span aria-hidden="true"></span>';
    tab.onclick = () => showPedalGroup(i);
    $('pedalGroups').append(tab);
    for (const id of Object.keys(group)) {
      const pedal = document.createElement('div');
      pedal.innerHTML = `<button aria-pressed="false"></button>
        <span></span><input class="pedal-amount" type="range" value="0">`;
      const button = pedal.firstElementChild;
      const slider = pedal.lastElementChild;
      toneControls[id] = slider;
      button.onclick = () => {
        slider.value = slider.valueAsNumber ? 0 : slider.dataset.last || 55;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      };
      if (rateRanges[id]) {
        const [min, max, value] = rateRanges[id];
        const label = document.createElement('label');
        label.innerHTML = `<b></b><span></span>
          <input type="range" min="${min}" max="${max}" step="0.01" value="${value}" data-unit="Hz">`;
        toneControls[id + 'Rate'] = label.lastElementChild;
        pedal.append(label);
      }
      $('pedals').append(pedal);
    }
  });
  showPedalGroup(0);
}

function labelPedals() {
  fillAmpMenu(Number(toneControls.model.value), selectedNeural());
  labelCabinets();
  pedalGroups.forEach(([name, group], i) => {
    $('pedalGroups').children[i].firstElementChild.textContent = tr(name);
    for (const [id, key] of Object.entries(group)) {
      const slider = toneControls[id];
      const effect = tr(key);
      slider.parentElement.firstElementChild.textContent = effect;
      slider.setAttribute('aria-label', tr('{0} amount', effect));
      if (rateRanges[id]) {
        const rate = toneControls[id + 'Rate'];
        rate.parentElement.firstElementChild.textContent = tr('Rate');
        rate.setAttribute('aria-label', tr('{0} rate', effect));
      }
    }
  });
}

function ownTone() {
  return savedTones[toneIndex - factoryTones.length];
}

function labelTones() {
  const selected = toneMenu.value || '0';
  const custom = new Option(tr('Custom tone'), 'custom');
  custom.disabled = true;
  toneMenu.replaceChildren(custom);
  for (const [title, tones] of [
    ['Factory tones', factoryTones],
    ['My tones', savedTones]
  ]) {
    if (tones.length) {
      const group = document.createElement('optgroup');
      group.label = tr(title);
      const factory = tones === factoryTones;
      tones.forEach(({ name }, i) =>
        group.append(new Option(factory ? tr(name) : name, factory ? i : i + factoryTones.length))
      );
      toneMenu.append(group);
    }
  }
  toneMenu.value = selected;
}

function editToneName(open) {
  $('toneForm').hidden = !open;
  $('saveTone').setAttribute('aria-expanded', String(open));
  if (!$('saveTone').disabled) {
    $('toneNotice').textContent = '';
  }
  if (open) {
    toneName.value = ownTone()?.name || '';
    toneName.oninput();
    toneName.select();
  }
}

function selectTone(index) {
  cancelIRLoad();
  cancelNAMLoad();
  const length = factoryTones.length + savedTones.length;
  toneIndex = (index + length) % length;
  const { values } = factoryTones[toneIndex] ?? ownTone();
  pedalRoute = values.routing ?? standardRoute();
  fillAmpMenu(values.model, values.neural);
  for (const [key, control] of Object.entries(toneControls)) {
    if (key === 'model') {
      continue;
    }
    control.value = values[key];
    if (control.type === 'range') {
      showLevel(control);
      delete control.dataset.last;
    }
  }
  restoreCabinet(values.ir);
  const first = pedalGroups.findIndex(([, group]) => Object.keys(group).some((key) => values[key]));
  showPedalGroup(Math.max(0, first));
  toneMenu.value = toneIndex;
  $('deleteTone').hidden = !ownTone();
  $('resetTone').hidden = true;
  editToneName(false);
  bypass = false;
  updateAmp();
}

function storeTones(next) {
  localStorage.setItem(toneKey, JSON.stringify(next));
  savedTones = next;
  labelTones();
}

function toneStorageError() {
  $('toneNotice').textContent = tr('Tone storage is unavailable in this browser.');
}

toneMenu.onchange = () => selectTone(Number(toneMenu.value));
$('prevTone').onclick = () => selectTone(toneIndex - 1);
$('nextTone').onclick = () => selectTone(toneIndex + 1);
$('resetTone').onclick = () => {
  selectTone(toneIndex);
  toneMenu.focus();
};
$('saveTone').onclick = () => editToneName($('toneForm').hidden);
$('cancelTone').onclick = () => {
  editToneName(false);
  $('saveTone').focus();
};
toneName.oninput = () => {
  const name = toneName.value.trim().toLowerCase();
  const exists = savedTones.some((entry) => entry.name.toLowerCase() === name);
  $('storeTone').textContent = exists ? tr('Replace') : tr('Save');
  $('storeTone').disabled = !name;
};
$('toneForm').onsubmit = (event) => {
  event.preventDefault();
  const name = toneName.value.trim();
  if (!name) {
    return;
  }
  try {
    const rest = readTones().filter((entry) => entry.name.toLowerCase() !== name.toLowerCase());
    storeTones([{ name, values: currentTone() }, ...rest]);
    toneIndex = factoryTones.length;
    toneMenu.value = toneIndex;
    $('deleteTone').hidden = false;
    $('resetTone').hidden = true;
    editToneName(false);
    $('toneNotice').textContent = tr('Saved “{0}”.', name);
    toneMenu.focus();
  } catch {
    toneStorageError();
  }
};
$('deleteTone').onclick = () => {
  const { name } = ownTone();
  if (window.confirm(tr('Delete “{0}”?', name))) {
    try {
      storeTones(readTones().filter((entry) => entry.name !== name));
      selectTone(0);
      toneMenu.focus();
    } catch {
      toneStorageError();
    }
  }
};

function translateAmp() {
  labelPedals();
  labelTones();
  labelPedalboard();
  if ($('saveTone').disabled) {
    toneStorageError();
  }
  for (const slider of ampDialog.querySelectorAll('input[type="range"]:not(#pedalboard *)')) {
    showLevel(slider);
  }
  updateAmp();
  if (!$('ampError').hidden) {
    $('ampError').textContent = tr(unavailableMessage);
  }
  inputStatus(inputMessage);
  $('connectInput').textContent = !liveInput ? tr('Connect input') : liveInput.stream ? tr('Disconnect') : tr('Cancel');
  $('monitorInput').textContent = liveInput?.monitoring ? tr('Stop monitoring') : tr('Start monitoring');
  [...$('inputChannel').options].forEach((option, i) => {
    option.text = tr('Channel {0}', i + 1);
  });
  [...$('inputDevice').options].forEach((option, i) => {
    if (!liveInput.devices[i].label) {
      option.text = tr('Input {0}', i + 1);
    }
  });
}

buildPedals();
labelPedals();
try {
  savedTones = readTones();
} catch {
  $('saveTone').disabled = true;
  toneStorageError();
}
labelTones();

for (const slider of ampDialog.querySelectorAll('input[type="range"]:not(#pedalboard *)')) {
  showLevel(slider);
}
ampDialog.addEventListener('input', ({ target }) => {
  if (target.type === 'range' && !target.closest('#pedalboard')) {
    showLevel(target);
  }
  if (target.type === 'file') {
    return;
  }
  if (target === $('ampCab')) {
    showCaptures();
  }
  if (target.closest('.amp-face, #pedals, #echoControls')) {
    editSound();
  }
});
function editSound() {
  cancelIRLoad();
  cancelNAMLoad();
  toneMenu.value = 'custom';
  $('deleteTone').hidden = true;
  $('resetTone').hidden = false;
  if (!$('saveTone').disabled) {
    $('toneNotice').textContent = '';
  }
  bypass = false;
  updateAmp();
}
$('ampBypass').onclick = () => {
  cancelIRLoad();
  cancelNAMLoad();
  bypass = !bypass;
  updateAmp();
};
$('playbackLevel').oninput = (e) => {
  guitarOutput();
  playbackVolume.gain.setTargetAtTime(e.target.valueAsNumber / 100, context.currentTime, 0.01);
};
$('ampPreview').onclick = () => play('ampPreview');
$('ampRiff').onclick = () => play('ampRiff');
$('ampLoop').onclick = () => (backing ? stopLoop() : playLoop());
$('stageAmp').onclick = $('openAmp').onclick = async () => {
  closeMenus();
  $('ampPreview').disabled = $('together').disabled;
  $('ampLoop').disabled = !progression.length;
  ampDialog.showModal();
  if (!$('pedalboard').hidden) {
    syncPedalboard(currentTone());
  }
  showInputLevel();
  try {
    await audioReady();
    $('playbackLevel').disabled = false;
    ampLoading ??= loadAmp();
    await ampLoading;
  } catch {
    ampUnavailable();
  }
};
ampDialog.onclose = () => {
  if (ampDialog.open) {
    return;
  }
  cancelIRLoad();
  cancelNAMLoad();
  editToneName(false);
  cancelPatchDrag();
  drawnRoute = null;
  if (playback?.mode === 'ampRiff') {
    stop();
  }
  if (liveInput && !liveInput.monitoring) {
    disconnectInput();
  }
};

// Two bars at 120 BPM in standard tuning. Reuse the dry take on every pass.
let riffBuffer;
async function ampRiffBuffer() {
  if (riffBuffer) {
    return riffBuffer;
  }
  const rate = context.sampleRate;
  const take = new OfflineAudioContext(1, rate * 4, rate);
  const riff = [
    [0, [0, 2, 2], 0.26],
    [0.375, [0], 0.11],
    [0.5, [3], 0.12],
    [0.75, [-1, 0], 0.18],
    [1, [-1, 2], 0.16],
    [1.25, [-1, -1, 0], 0.17],
    [1.5, [-1, -1, 2], 0.36],
    [2, [3, 5, 5], 0.28],
    [2.375, [3, 5], 0.1],
    [2.5, [5, 7, 7], 0.36],
    [3, [0, 2, 2, 0], 0.96]
  ];
  for (const [time, frets, length] of riff) {
    frets.forEach((fret, i) => {
      if (fret < 0) {
        return;
      }
      const note = take.createGain();
      const start = 0.015 + time + i * 0.009;
      const end = start + length;
      note.gain.setValueAtTime(i === 0 ? 0.93 : 1, start);
      note.gain.setValueAtTime(1, end - Math.min(0.08, length * 0.36));
      note.gain.linearRampToValueAtTime(0, end - 0.016);
      note.connect(take.destination);
      pluck(take, note, tunings.Standard[i] + fret, start, i);
    });
  }
  riffBuffer = await take.startRendering();
  return riffBuffer;
}
