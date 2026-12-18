function startBacking(context, steps, tuning, bpm, signature, arpeggio, onBeat, style = 'bounce', order = []) {
  const [meter, unit] = signature.split('/').map(Number);
  const compound = unit === 8 && meter > 3 && meter % 3 === 0;
  const parts = arpeggio ? 8 / unit : 1;
  const loopBeats = steps.reduce((total, step) => total + step.beats, 0);

  function makePattern(shape) {
    const strings = arpeggio ? pickingOrder(shape, tuning, style, order) : [6, 5, 4, 3, 2, 1];
    return strings.map((number) => {
      const string = 6 - number;
      const fret = shape[string];
      return { string, pitch: fret >= 0 ? tuning[string] + fret : null };
    });
  }
  const patterns = steps.map(({ shape }) => makePattern(shape));

  const bus = context.createGain();
  bus.connect(context.destination);
  const cache = new Map();
  const voices = new Set();
  const cues = [];
  let period = 240 / (bpm * unit * parts);
  let origin = context.currentTime + 0.08;
  let index = 0;

  function play(time, number) {
    // The bar keeps running even when the chord sequence ends mid-bar.
    const written = Math.floor(number / parts);
    const barBeat = written % meter;
    const part = number % parts;
    let beat = written % loopBeats;
    let step = 0;
    while (beat >= steps[step].beats) {
      beat -= steps[step].beats;
      step++;
    }
    if (part === 0) {
      cues.push({ time, step, beat, barBeat });
    }
    const position = beat * parts + part;
    const stepStart = number - position;
    const pattern = patterns[step];
    const notes = arpeggio && pattern.length ? [pattern[position % pattern.length]] : pattern;
    const accent = compound && barBeat % 3 === 0 ? 0.68 : 0.54;
    const level = part ? 0.46 : barBeat === 0 ? 0.84 : accent;

    // A new step or voicing releases all strings at the next attack.
    for (const voice of voices) {
      const sameVoicing = voice.stepStart === stepStart && voice.pattern === pattern;
      if (voice.released || (arpeggio && sameVoicing && voice.string !== notes[0]?.string)) {
        continue;
      }
      voice.gain.setValueAtTime(voice.gain.value, Math.max(context.currentTime, time - 0.07));
      voice.gain.linearRampToValueAtTime(0, time + 0.015);
      voice.source.stop(time + 0.015);
      voice.released = true;
    }
    for (const { string, pitch } of notes) {
      // Muted picks occupy their slot in a custom sequence.
      if (pitch === null) {
        continue;
      }
      const channel = context.createGain();
      channel.gain.value = arpeggio ? level * 1.25 : level;
      channel.connect(bus);
      const key = pitch * 6 + string;
      let source;
      if (cache.has(key)) {
        source = context.createBufferSource();
        source.buffer = cache.get(key);
        source.connect(channel);
        source.start(time);
      } else {
        source = pluck(context, channel, pitch, time, string);
        if (cache.size === 36) {
          cache.delete(cache.keys().next().value);
        }
        cache.set(key, source.buffer);
      }
      const voice = { source, gain: channel.gain, string, stepStart, pattern };
      voices.add(voice);
      source.onended = () => voices.delete(voice);
      time += barBeat === 0 ? 0.009 : 0.007;
    }
  }

  function tick() {
    const now = context.currentTime;
    index = Math.max(index, Math.ceil((now - origin) / period));
    const time = origin + index * period;
    if (time < now + 0.12) {
      play(time, index++);
    }
    while (cues.length && cues[0].time <= now - (context.outputLatency || 0)) {
      const { step, beat, barBeat } = cues.shift();
      onBeat(step, beat, barBeat);
    }
  }

  let timer = setInterval(tick, 20);
  tick();
  return {
    setShape(stepIndex, shape) {
      const current = patterns[stepIndex];
      if (timer === null || !current) {
        return;
      }
      const next = makePattern(shape);
      if (
        next.length !== current.length ||
        next.some(({ string, pitch }, i) => string !== current[i].string || pitch !== current[i].pitch)
      ) {
        patterns[stepIndex] = next;
      }
    },
    setTempo(value) {
      if (timer === null || !(value > 0)) {
        return;
      }
      // Preserve the fractional beat and any attack already queued for playback.
      const pivot = Math.max(context.currentTime, origin + (index - 1) * period);
      const phase = (pivot - origin) / period;
      period = 240 / (value * unit * parts);
      origin = pivot - phase * period;
      tick();
    },
    stop() {
      if (timer === null) {
        return;
      }
      clearInterval(timer);
      timer = null;
      const now = context.currentTime;
      bus.gain.setValueAtTime(1, now);
      bus.gain.linearRampToValueAtTime(0, now + 0.015);
      for (const { source } of voices) {
        source.stop(now + 0.015);
      }
      cues.length = 0;
      cache.clear();
    }
  };
}
