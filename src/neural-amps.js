let previousVoice = 0;
let previousCapture = 'jvm';
let modelledGain = 45;
let inputTrim = 50;
let importedAmp;
let namRequest = 0;
const narrowAmp = matchMedia('(max-width: 680px)');

function captureName(profile) {
  return narrowAmp.matches ? profile.short : profile.name;
}

narrowAmp.addEventListener('change', () => {
  if (selectedNeural()) {
    for (const option of $('ampModel').options) {
      if (option.value !== 'local') {
        option.text = captureName(neuralProfiles[option.value]);
      }
    }
  }
});

function selectedNeural() {
  const id = $('ampModel').value;
  return id === 'local' ? importedAmp : Object.hasOwn(neuralProfiles, id) ? id : null;
}

function ampDisplayName() {
  const id = selectedNeural();
  if (id) {
    const profile = neuralProfile(id);
    return profile.short ?? (profile.name.length > 17 ? profile.name.slice(0, 16) + '…' : profile.name);
  }
  return tr(ampVoices[Number($('ampModel').value)]);
}

function fillAmpMenu(model, capture) {
  const menu = $('ampModel');
  if (capture) {
    menu.replaceChildren(
      ...Object.entries(neuralProfiles).map(([id, profile]) => new Option(captureName(profile), id))
    );
    if (typeof capture === 'object') {
      importedAmp = capture;
    }
    if (importedAmp) {
      menu.add(new Option(importedAmp.name, 'local'));
    }
    menu.value = typeof capture === 'object' ? 'local' : capture;
  } else {
    menu.replaceChildren(...ampVoices.map((name, i) => new Option(tr(name), i)));
    menu.value = model;
  }
}

function updateCaptureMode(tone) {
  const capture = tone.neural;
  const profile = neuralProfile(capture);
  const rig = profile?.cab === 1;
  setPressed($('ampClassic'), !capture);
  setPressed($('ampNeural'), !!capture);
  $('namDetails').hidden = !capture;
  $('namSource').hidden = typeof capture !== 'object';
  $('ampModel').setAttribute('aria-label', capture ? tr('Neural capture') : tr('Amp model'));
  $('ampModel').title = profile?.name ?? $('ampModel').selectedOptions[0].text;
  $('ampCab').hidden = $('loadIR').hidden = rig;
  $('rigCab').hidden = !rig;
  $('captureBar').hidden = rig || !tone.ir || typeof tone.ir !== 'string';
  const gain = $('ampGain');
  gain.parentElement.firstChild.data = capture ? tr('Input trim') : tr('Gain');
  if (capture) {
    previousCapture = capture;
    inputTrim = tone.gain;
    $('namCab').checked = rig;
    $('namLabel').textContent =
      'NAM A2-Lite · 48 kHz' + (typeof capture === 'string' && !rig ? ' · ' + tr('Amp only') : '');
    const trim = (tone.gain - 50) * 0.36;
    const text =
      trim.toLocaleString(document.documentElement.lang, { maximumFractionDigits: 1, signDisplay: 'exceptZero' }) +
      ' dB';
    gain.previousElementSibling.textContent = text;
    gain.setAttribute('aria-valuetext', text);
  } else {
    previousVoice = tone.model;
    modelledGain = tone.gain;
    showLevel(gain);
  }
  return profile?.cab ?? matchedCab[tone.model];
}

function useCapture(capture) {
  $('ampGain').value = capture ? inputTrim : modelledGain;
  showLevel($('ampGain'));
  fillAmpMenu(previousVoice, capture);
  editSound();
}

$('ampClassic').onclick = () => {
  if (selectedNeural()) {
    useCapture(null);
  }
};
$('ampNeural').onclick = () => {
  if (!selectedNeural()) {
    useCapture(previousCapture);
  }
};
$('namCab').oninput = () => {
  // Keep saved tones independent when editing a previously loaded file.
  importedAmp = { ...importedAmp, cab: $('namCab').checked ? 1 : 5 };
};

function cancelNAMLoad() {
  namRequest++;
  $('loadNAM').disabled = false;
  $('namStatus').textContent = '';
}

$('loadNAM').onclick = () => $('namFile').click();
$('namFile').onchange = async (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) {
    return;
  }
  cancelIRLoad();
  cancelNAMLoad();
  const request = namRequest;
  const status = $('namStatus');
  if (file.size > 2 * 1024 * 1024 || !/\.nam$/i.test(file.name)) {
    status.textContent = tr('Choose a NAM file up to 2 MB.');
    return;
  }
  $('loadNAM').disabled = true;
  status.textContent = tr('Reading the amp capture…');
  try {
    const json = JSON.parse(await file.text());
    if (request !== namRequest) {
      return;
    }
    const model = liteCapture(json);
    if (!model) {
      status.textContent = tr('Unsupported capture. Use a 48 kHz NAM 0.7 file with an A2-Lite WaveNet.');
      return;
    }
    const capture = importCapture(json, model, file.name, ampModule);
    neuralModel(capture);
    useCapture(capture);
  } catch {
    if (request === namRequest) {
      status.textContent = tr('This capture could not be loaded. The previous tone is still active.');
    }
  } finally {
    if (request === namRequest) {
      $('loadNAM').disabled = false;
    }
  }
};
