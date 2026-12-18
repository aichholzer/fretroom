const ampDialog = $('ampDialog');
const ampModels = [...$('ampModels').children];
const drySettings = [0, 0, 0, 0, 0, 0, 0];
let ampModel = 0;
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
  const value = (id) => $(id).valueAsNumber / 100;
  const effects = pedals.map((slider) => slider.valueAsNumber / 100);
  return bypass ? drySettings : [ampModel, value('ampGain'), value('ampTone'), ...effects];
}

function createAmp() {
  const node = new AudioWorkletNode(context, 'guitar-amp', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
    processorOptions: { module: ampModule, settings: ampSettings() }
  });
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

function updateAmp() {
  const settings = ampSettings();
  const active = playbackAmp && (settings[0] || settings.slice(3).some(Boolean));
  for (const button of [$('openAmp'), $('stageAmp')]) {
    button.classList.toggle('active', !!active);
  }
  setPressed($('ampBypass'), bypass);
  ampModels.forEach((button, i) => setPressed(button, i === ampModel));
  $('ampGain').disabled = $('ampTone').disabled = !ampModel;
  playbackAmp?.port.postMessage($('dryPlayback').checked ? drySettings : settings);
  liveInput?.amp?.port.postMessage(settings);
}

function showLevel(slider) {
  const amount = slider.value + '%';
  const text =
    !slider.valueAsNumber && slider.closest('#pedals')
      ? tr('Off')
      : (slider.valueAsNumber / 100).toLocaleString(document.documentElement.lang, { style: 'percent' });
  const label = slider.previousElementSibling;
  label.textContent = text;
  label.setAttribute('aria-hidden', 'true');
  slider.setAttribute('aria-valuetext', text);
  slider.style.setProperty('--amount', amount);
}

const pedalNames = ['Auto-wah', 'Grunge', 'Flanger', 'Tremolo'];
const pedals = pedalNames.map(() => {
  const pedal = document.createElement('div');
  pedal.innerHTML = `<button aria-pressed="false"></button>
    <span></span><input type="range" value="0">`;
  const button = pedal.firstElementChild;
  const slider = pedal.lastElementChild;
  let amount = 55;
  slider.oninput = () => {
    amount = slider.valueAsNumber || amount;
    setPressed(button, slider.valueAsNumber > 0);
  };
  button.onclick = () => {
    slider.value = slider.valueAsNumber ? 0 : amount;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  };
  $('pedals').append(pedal);
  return slider;
});

function labelPedals() {
  pedals.forEach((slider, i) => {
    const name = tr(pedalNames[i]);
    slider.parentElement.firstElementChild.textContent = name;
    slider.setAttribute('aria-label', tr('{0} amount', name));
  });
}
labelPedals();

function translateAmp() {
  labelPedals();
  for (const slider of ampDialog.querySelectorAll('input[type="range"]')) {
    showLevel(slider);
  }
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

for (const slider of ampDialog.querySelectorAll('input[type="range"]')) {
  showLevel(slider);
  slider.addEventListener('input', () => showLevel(slider));
}
$('ampSettings').oninput = () => {
  bypass = false;
  updateAmp();
};
ampModels.forEach((button, i) => {
  button.onclick = () => {
    ampModel = i;
    bypass = false;
    updateAmp();
  };
});
$('ampBypass').onclick = () => {
  bypass = !bypass;
  updateAmp();
};
$('playbackLevel').oninput = (e) => {
  guitarOutput();
  playbackVolume.gain.setTargetAtTime(e.target.valueAsNumber / 100, context.currentTime, 0.01);
};
$('ampPreview').onclick = () => play('ampPreview');
$('ampLoop').onclick = () => (backing ? stopLoop() : playLoop());
$('stageAmp').onclick = $('openAmp').onclick = async () => {
  closeMenus();
  $('ampPreview').disabled = $('together').disabled;
  $('ampLoop').disabled = !progression.length;
  ampDialog.showModal();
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
  if (!ampDialog.open && liveInput && !liveInput.monitoring) {
    disconnectInput();
  }
};
