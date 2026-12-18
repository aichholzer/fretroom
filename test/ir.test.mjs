import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';

const source = readFileSync(new URL('../src/ir.js', import.meta.url), 'utf8');
const { encodeImpulse, prepareImpulse } = new Script(source + '\n({ encodeImpulse, prepareImpulse })').runInNewContext({
  atob,
  btoa
});

// Independent frequency response via direct complex summation.
function gain(taps, rate, hz) {
  const angle = (2 * Math.PI * hz) / rate;
  let real = 0;
  let imaginary = 0;
  for (let i = 0; i < taps.length; i++) {
    real += taps[i] * Math.cos(i * angle);
    imaginary += taps[i] * Math.sin(i * angle);
  }
  return Math.hypot(real, imaginary);
}

test('PCM24 keeps eight frames before the attack, quantises both polarities and fades only the tail', () => {
  const capture = new Float32Array(4096);
  capture.fill(0.0004, 0, 150);
  capture.fill(0.25, 150);
  capture[150] = -0.5;
  const original = capture.slice();
  const encoded = encodeImpulse(capture);
  assert.equal(encodeImpulse(capture), encoded);
  assert.deepEqual(capture, original);
  const bytes = Buffer.from(encoded, 'base64');
  const pcm = (i) => bytes.readIntLE(i * 3, 3);
  assert.equal(bytes.length, 3072 * 3);
  assert.equal(pcm(0), Math.round((capture[142] / 0.5) * 0x7fffff));
  assert.equal(pcm(8), -0x7fffff);
  assert.equal(pcm(9), 0x400000);
  assert.equal(pcm(2900), pcm(9));
  assert.ok(pcm(3000) < pcm(2900) && pcm(3000) > pcm(3070));
  assert.equal(pcm(3071), 0);
});

test('Resampling preserves duration up to the FIR limit and tapers truncated responses', () => {
  const capture = new Float32Array(3072).fill(0.0001);
  capture[0] = 1;
  const encoded = encodeImpulse(capture);
  for (const rate of [8000, 44100, 48000, 96000, 128000, 192000, 384000]) {
    const taps = prepareImpulse(encoded, rate);
    assert.equal(taps.length, Math.min(8192, Math.ceil(rate * 0.064)));
    assert.ok(taps.every(Number.isFinite));
    if (rate > 128000) {
      assert.ok(taps.at(-100) > taps.at(-2) && taps.at(-2) > 0);
      assert.equal(taps.at(-1), 0);
    }
  }
});

test('Short positive and negative impulses work at all rates, including a delayed single pick', () => {
  for (const rate of [8000, 44100, 48000, 96000, 384000]) {
    for (const sign of [-1, 1]) {
      const delta = encodeImpulse(Float32Array.of(sign * 0.05));
      assert.deepEqual([...prepareImpulse(delta, rate)], [sign]);
    }
    const delayed = encodeImpulse(Float32Array.of(0, 0, 0, 0, 0, 0, 0, 1));
    assert.ok(prepareImpulse(delayed, rate).some((x) => x > 0));
  }
});

test('The cabinet retains its guitar-band response and matches RMS gain on different devices', () => {
  const capture = new Float32Array(512);
  capture[0] = 0.0011;
  capture[96] = 1;
  capture[124] = 0.2;
  capture[168] = -0.25;
  const encoded = encodeImpulse(capture);
  for (const rate of [8000, 16000, 44100, 48000, 96000, 192000]) {
    const taps = prepareImpulse(encoded, rate);
    const top = Math.min(6000, rate * 0.4);
    const frequencies = Array.from({ length: 64 }, (_, i) => 80 * (top / 80) ** (i / 63));
    const rms = (data, sampleRate) =>
      Math.sqrt(frequencies.reduce((sum, hz) => sum + gain(data, sampleRate, hz) ** 2, 0) / frequencies.length);
    const level = rms(capture, 48000);
    assert.ok(Math.abs(rms(taps, rate) - 1) < 0.0001);
    for (const hz of [80, 173, 439, 1380, 3099, 5887].filter((f) => f < top)) {
      assert.ok(Math.abs(gain(taps, rate, hz) - gain(capture, 48000, hz) / level) < 0.005, rate + ' Hz at ' + hz);
    }
  }
});

test('Downsampling filters out a 13.6 kHz burst before it can alias to 2.4 kHz', () => {
  const capture = new Float32Array(1536);
  capture[0] = 0.0011;
  capture[48] = 1;
  for (let i = 0; i < 960; i++) {
    const phase = 2 * Math.PI * i;
    capture[192 + i] = 0.25 * Math.sin((phase * 13600) / 48000) * (1 - Math.cos(phase / 960));
  }
  assert.ok(gain(capture, 48000, 13600) > 100);
  const taps = prepareImpulse(encodeImpulse(capture), 16000);
  assert.ok(Math.abs(gain(taps, 16000, 2400) - 1) < 0.01);
});

test('Reject silent and malformed captures, invalid rates and oversized data, and bound resonant gain', () => {
  for (const samples of [
    null,
    [1],
    new Float64Array(1),
    new Float32Array(),
    ...[0, NaN, Infinity].map((x) => Float32Array.of(x))
  ]) {
    assert.throws(() => encodeImpulse(samples));
  }
  for (const data of [null, '', 'AAAA', 'AAA=', '!!!?', 'ABC', '////'.repeat(3073)]) {
    assert.throws(() => prepareImpulse(data, 48000));
  }
  const encoded = encodeImpulse(new Float32Array(3072).fill(1));
  for (const rate of [NaN, '44100', 0, 7999, 384001, Infinity]) {
    assert.throws(() => prepareImpulse(encoded, rate));
  }
  const taps = prepareImpulse(encoded, 48000);
  assert.ok(taps.reduce((sum, x) => sum + Math.abs(x), 0) <= 16.00001);
  assert.deepEqual(prepareImpulse(encoded, 48000), taps);
});
