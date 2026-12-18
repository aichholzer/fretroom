// Store up to 64 ms at 48 kHz. Keep the attack intact and taper the last 3 ms.
function taperImpulse(samples, rate) {
  const fade = Math.min(Math.round(rate * 0.003), Math.floor(samples.length / 8));
  if (fade < 4) {
    return;
  }
  for (let i = 0; i < fade; i++) {
    samples[samples.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
  }
}

function encodeImpulse(samples) {
  if (!ArrayBuffer.isView(samples) || Object.prototype.toString.call(samples) !== '[object Float32Array]') {
    throw new TypeError('Expected mono Float32Array');
  }
  let peak = 0;
  for (const sample of samples) {
    peak = Math.max(peak, Math.abs(sample));
  }
  if (!Number.isFinite(peak) || peak === 0) {
    throw new Error('Invalid impulse');
  }
  const attack = samples.findIndex((sample) => Math.abs(sample) >= peak * 0.001);
  const start = Math.max(0, attack - 8);
  const taps = samples.slice(start, start + 3072);
  taperImpulse(taps, 48000);

  // Quantise the retained window once as signed, little-endian PCM24.
  const scale = 0x7fffff / taps.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
  let pcm = '';
  for (const sample of taps) {
    const x = Math.round(sample * scale);
    pcm += String.fromCharCode(x & 255, (x >> 8) & 255, (x >> 16) & 255);
  }
  return btoa(pcm);
}

function resampleImpulse(source, rate) {
  const ratio = rate / 48000;
  const length = Math.ceil(source.length * ratio);
  const taps = new Float32Array(Math.min(8192, length));
  // Windowed sinc. Widen the kernel when downsampling to filter above the new Nyquist limit.
  const cutoff = ratio < 1 ? ratio * 0.94 : 1;
  const radius = 16 / cutoff;
  const { sin, cos, PI } = Math;
  for (let i = 0; i < taps.length; i++) {
    const position = i / ratio;
    const first = Math.max(0, Math.ceil(position - radius));
    const last = Math.min(source.length - 1, Math.floor(position + radius));
    let sum = 0;
    for (let j = first; j <= last; j++) {
      const angle = PI * (position - j) * cutoff;
      const sinc = angle === 0 ? 1 : sin(angle) / angle;
      sum += source[j] * sinc * (0.5 + 0.5 * cos(angle / 16));
    }
    // Preserve filter gain when the number of taps per second changes.
    taps[i] = (sum * cutoff) / ratio;
  }
  if (length > taps.length) {
    taperImpulse(taps, rate);
  }
  return taps;
}

function validImpulse(encoded) {
  // Three bytes per sample encode to exactly four base64 characters without padding.
  return (
    typeof encoded === 'string' &&
    encoded.length <= 3072 * 4 &&
    encoded.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+$/.test(encoded) &&
    /[^A]/.test(encoded)
  );
}

function prepareImpulse(encoded, rate) {
  if (!Number.isFinite(rate) || rate < 8000 || rate > 384000) {
    throw new RangeError('Invalid sample rate');
  }
  if (!validImpulse(encoded)) {
    throw new Error('Invalid impulse');
  }
  const pcm = atob(encoded);
  const source = new Float32Array(pcm.length / 3);
  for (let i = 0; i < pcm.length; i += 3) {
    const signed = (pcm.charCodeAt(i) << 8) | (pcm.charCodeAt(i + 1) << 16) | (pcm.charCodeAt(i + 2) << 24);
    source[i / 3] = signed / 0x80000000;
  }
  const taps = rate === 48000 || source.length === 1 ? source : resampleImpulse(source, rate);

  // Match RMS gain at 64 log-spaced guitar frequencies with Goertzel's recurrence.
  const top = Math.min(6000, rate * 0.4);
  let power = 0;
  for (let i = 0; i < 64; i++) {
    const hz = 80 * (top / 80) ** (i / 63);
    const coefficient = 2 * Math.cos((2 * Math.PI * hz) / rate);
    let a = 0;
    let b = 0;
    for (let j = 0; j < taps.length; j++) {
      const next = taps[j] + coefficient * a - b;
      b = a;
      a = next;
    }
    power += a * a + b * b - coefficient * a * b;
  }
  // Bound the worst-case gain of a narrow resonance between measurement points.
  const absoluteSum = taps.reduce((sum, x) => sum + Math.abs(x), 0);
  const level = Math.max(Math.sqrt(power / 64), absoluteSum / 16);
  if (!(level > 0)) {
    throw new Error('Silent impulse');
  }
  for (let i = 0; i < taps.length; i++) {
    taps[i] /= level;
  }
  return taps;
}
