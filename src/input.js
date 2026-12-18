let liveInput = null;
const unplug = document.querySelectorAll('[data-unplug]');
let inputMessage = '';

function inputStatus(key) {
  inputMessage = key;
  $('inputStatus').textContent = tr(key);
}

function showInputLevel() {
  const session = liveInput;
  if (!session?.meter || !ampDialog.open) {
    return;
  }
  cancelAnimationFrame(session.frame);
  session.meter.getFloatTimeDomainData(session.samples);
  let peak = 0;
  for (const sample of session.samples) {
    peak = Math.max(peak, Math.abs(sample));
  }
  // Show the upper 60 dB of the selected channel before the amp.
  $('inputMeter').value = Math.max(0, 1 + Math.log10(peak) / 3);
  session.frame = requestAnimationFrame(showInputLevel);
}

function monitorLevel() {
  const level = liveInput.monitoring ? $('monitorLevel').valueAsNumber / 100 : 0;
  liveInput.volume.gain.setTargetAtTime(level, context.currentTime, 0.01);
}

function setMonitoring(on) {
  if (liveInput?.volume) {
    // Keep unmonitored audio out of the delay lines, including on channel changes.
    liveInput.meter.disconnect();
    liveInput.amp.port.postMessage('reset');
    if (on) {
      liveInput.meter.connect(liveInput.amp);
    }
    liveInput.monitoring = on;
    monitorLevel();
  }
  $('monitorInput').textContent = on ? tr('Stop monitoring') : tr('Start monitoring');
  setPressed($('monitorInput'), on);
  document.querySelector('.input-strip').hidden = !on;
  for (const button of unplug) {
    button.hidden = !on;
  }
}

function disconnectInput() {
  const session = liveInput;
  if (!session) {
    return;
  }
  liveInput = null;
  cancelAnimationFrame(session.frame);
  session.stream?.getTracks().forEach((track) => track.stop());
  session.source?.disconnect();
  session.volume?.disconnect();
  session.amp?.port.postMessage(null);
  session.amp?.disconnect();
  setMonitoring(false);
  $('liveControls').hidden = true;
  $('connectInput').textContent = tr('Connect input');
  inputStatus('');
  $('inputDevice').replaceChildren();
  $('inputChannel').replaceChildren();
  $('dryPlayback').checked = false;
  updateAmp();
}

function selectInputChannel() {
  setMonitoring(false);
  // Mute immediately. A fade would briefly play the newly selected channel.
  liveInput.volume.gain.cancelScheduledValues(0);
  liveInput.volume.gain.value = 0;
  const channel = Number($('inputChannel').value);
  liveInput.splitter.disconnect();
  liveInput.splitter.connect(liveInput.meter, channel);
}

async function connectInput(deviceId) {
  disconnectInput();
  const session = (liveInput = {});
  $('connectInput').textContent = tr('Cancel');
  inputStatus('Waiting for audio input…');
  try {
    await audioReady();
    if (liveInput !== session) {
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId && { deviceId: { exact: deviceId } }),
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 }
      }
    });
    // The page or dialog can close while the permission prompt is open.
    if (liveInput !== session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    session.stream = stream;
    const [track] = stream.getAudioTracks();
    track.onended = () => {
      if (liveInput === session) {
        disconnectInput();
        inputStatus('Input disconnected. Check the device and reconnect.');
      }
    };
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (liveInput !== session) {
      return;
    }
    const settings = track.getSettings();
    const inputs = devices.filter((device) => device.kind === 'audioinput');
    if (!inputs.length) {
      inputs.push({ label: track.label, deviceId: settings.deviceId || '' });
    }
    session.devices = inputs;
    inputs.forEach((device, i) => {
      const selected = device.deviceId === (settings.deviceId || deviceId);
      $('inputDevice').add(new Option(device.label || tr('Input {0}', i + 1), device.deviceId, false, selected));
    });
    const channels = settings.channelCount || 1;
    for (let i = 0; i < channels; i++) {
      $('inputChannel').add(new Option(tr('Channel {0}', i + 1), i));
    }
    $('inputChannel').hidden = channels === 1;
    session.source = context.createMediaStreamSource(stream);
    session.splitter = context.createChannelSplitter(channels);
    session.meter = context.createAnalyser();
    session.meter.fftSize = 1024;
    session.samples = new Float32Array(session.meter.fftSize);
    session.amp = createAmp();
    session.volume = context.createGain();
    session.volume.gain.value = 0;
    session.source.connect(session.splitter);
    selectInputChannel();
    session.amp.connect(session.volume);
    session.volume.connect(context.destination);
    $('monitorLevel').value = $('monitorLevel').defaultValue;
    showLevel($('monitorLevel'));
    inputStatus('');
    $('connectInput').textContent = tr('Disconnect');
    $('liveControls').hidden = false;
    showInputLevel();
  } catch (err) {
    if (liveInput !== session) {
      return;
    }
    disconnectInput();
    inputStatus(
      err.name === 'NotAllowedError'
        ? 'Audio access denied. Allow microphone access for Fretroom and try again.'
        : 'Could not connect. Check your audio input and try again.'
    );
  }
}

$('connectInput').onclick = () => (liveInput ? disconnectInput() : connectInput());
$('inputDevice').onchange = (e) => connectInput(e.target.value);
$('inputChannel').onchange = selectInputChannel;
$('monitorInput').onclick = () => setMonitoring(!liveInput.monitoring);
$('monitorLevel').oninput = monitorLevel;
$('dryPlayback').onchange = updateAmp;
for (const button of unplug) {
  button.onclick = disconnectInput;
}
window.addEventListener('pagehide', disconnectInput);
