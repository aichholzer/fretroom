function pluck(context, output, midiNote, time, stringIndex) {
  const hz = 440 * 2 ** ((midiNote - 69) / 12);
  const rate = 24000;
  const sound = context.createBuffer(1, 3 * rate, rate);
  const wave = sound.getChannelData(0);
  const pick = 0.15 + 0.013 * stringIndex;

  // The pick position sets the harmonic mix. Higher partials decay faster.
  for (let n = 1; n <= 28 && n * hz < 7500; n++) {
    const f = n * hz * Math.sqrt(1 + 0.00004 * (n * n - 1));
    const resonance = (centre, width) => 1 / (1 + ((f - centre) / width) ** 2);
    const body = 0.7 + resonance(104, 26) + 0.75 * resonance(212, 44) + 0.4 * resonance(430, 100);
    const level = (body * Math.sin(Math.PI * n * pick)) / (n ** 1.13 * (1 + (f / 3900) ** 2));
    const decay = 1.4 + f / 800 + 0.28 * (n - 1) ** 1.6 + (f / 1650) ** 2;
    const loss = Math.exp(-decay / rate);
    const angle = (2 * Math.PI * f) / rate;
    const feedback = 2 * loss * Math.cos(angle);
    const damping = loss * loss;
    const phase = 0.8 * Math.sin(0.015 * f + stringIndex);
    let previous = level * Math.sin(phase - angle);
    let current = level * Math.sin(phase);
    const end = Math.min(wave.length, (rate * 7) / decay);
    for (let i = 0; i < end; i++) {
      wave[i] += current;
      const next = feedback * current - damping * previous;
      previous = current;
      current = next;
    }
  }

  // A brief, filtered scrape at the attack and headroom for all six strings.
  let noise = 0;
  for (let i = 0; i < 960; i++) {
    noise = 0.7 * noise + 0.15 * (Math.random() - 0.5);
    wave[i] += noise * (1 - i / 960) ** 3;
  }
  let peak = 0;
  for (let i = 0; i < wave.length; i++) {
    wave[i] *= Math.min(1, i / 100, (wave.length - i) / 1600);
    peak = Math.max(peak, Math.abs(wave[i]));
  }
  const volume = 0.155 / peak;
  for (let i = 0; i < wave.length; i++) {
    wave[i] *= volume;
  }
  const source = context.createBufferSource();
  source.buffer = sound;
  source.connect(output);
  source.start(time);
  return source;
}
