import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';

const source = new Script(
  ['language', 'input']
    .map((name) => readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8'))
    .join('\n')
);

function inputPage() {
  const controls = {};
  const $ = (id) => (controls[id] ??= { add() {}, replaceChildren() {} });
  const events = {};
  const node = () => ({ connect() {}, disconnect() {} });
  const gain = {
    value: 1,
    setTargetAtTime(value) {
      this.target = value;
    },
    cancelScheduledValues() {
      this.target = null;
    }
  };
  const track = {
    stopped: false,
    getSettings: () => ({ channelCount: 2 }),
    stop() {
      this.stopped = true;
    }
  };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const mediaDevices = {
    enumerateDevices: async () => [],
    getUserMedia: async () => stream
  };
  source.runInNewContext({
    $,
    messages: {},
    window: { addEventListener: (name, fn) => (events[name] = fn) },
    document: { querySelector: $, querySelectorAll: () => [] },
    navigator: { mediaDevices },
    context: {
      createGain: () => ({ ...node(), gain }),
      createAnalyser: node,
      createMediaStreamSource: node,
      createChannelSplitter: node
    },
    Option: class {},
    ampDialog: { open: false },
    createAmp: () => ({ ...node(), port: { postMessage() {} } }),
    cancelAnimationFrame() {},
    audioReady() {},
    setPressed() {},
    showLevel() {},
    updateAmp() {}
  });
  return { $, gain, track, stream, events, mediaDevices };
}

test('Monitoring needs an explicit start on each channel and disconnect stops the track', async () => {
  const { $, gain, track } = inputPage();
  await $('connectInput').onclick();
  assert.equal(gain.value, 0);
  assert.equal($('liveControls').hidden, false);
  $('monitorLevel').valueAsNumber = 15;
  $('monitorInput').onclick();
  assert.equal(gain.target, 0.15);
  $('inputChannel').value = '1';
  $('inputChannel').onchange();
  assert.equal(gain.value, 0);
  assert.equal(gain.target, null);
  assert.equal($('.input-strip').hidden, true);
  $('connectInput').onclick();
  assert.equal(track.stopped, true);
  assert.equal($('liveControls').hidden, true);
});

test('Audio permission granted after leaving the page immediately releases the stream', async () => {
  const { $, mediaDevices, stream, track, events } = inputPage();
  const permission = Promise.withResolvers();
  mediaDevices.getUserMedia = () => permission.promise;
  const pending = $('connectInput').onclick();
  await Promise.resolve();
  events.pagehide();
  permission.resolve(stream);
  await pending;
  assert.equal(track.stopped, true);
  assert.equal($('liveControls').hidden, true);
});

test('Denied permission and device loss return to a disconnected state', async () => {
  const { $, mediaDevices, track } = inputPage();
  const connect = mediaDevices.getUserMedia;
  mediaDevices.getUserMedia = async () => {
    throw new DOMException('Permission denied', 'NotAllowedError');
  };
  await $('connectInput').onclick();
  assert.match($('inputStatus').textContent, /denied/);
  assert.equal($('liveControls').hidden, true);
  mediaDevices.getUserMedia = connect;
  await $('connectInput').onclick();
  track.onended();
  assert.equal(track.stopped, true);
  assert.equal($('liveControls').hidden, true);
});
