function startBacking(
  context,
  steps,
  tuning,
  bpm,
  signature,
  arpeggio,
  onBeat,
  style = 'bounce',
  order = [],
  onCount = null,
  output = context.destination,
  onEnd = null
) {
  const [meter, unit] = signature.split('/').map(Number);
  const compound = unit === 8 && meter > 3 && meter % 3 === 0;
  const parts = 8 / unit;
  const fallback = arpeggio ? { style, order } : { style: 'strum' };
  const loopBeats = steps.reduce((total, step) => total + step.beats, 0);
  const limit = onEnd ? loopBeats * parts : Infinity;

  function arrange({ shape, picking }, previous) {
    const { style, order = [] } = picking ?? fallback;
    const picked = style !== 'strum';
    const strings = picked ? pickingOrder(shape, tuning, style, order) : [6, 5, 4, 3, 2, 1];
    const notes = strings.map((number) => {
      const string = 6 - number;
      const fret = shape[string];
      return { string, pitch: fret >= 0 ? tuning[string] + fret : null };
    });
    // Keep both inputs for the next edit even when the sounding pattern stays the same.
    const old = previous?.pattern;
    const unchanged =
      old &&
      previous.picked === picked &&
      old.length === notes.length &&
      notes.every(({ string, pitch }, i) => string === old[i].string && pitch === old[i].pitch);
    return {
      shape: shape.slice(),
      picking: { style, order: order.slice() },
      picked,
      pattern: unchanged ? old : notes
    };
  }
  const rows = steps.map((step) => arrange(step));

  function edit(stepIndex, change) {
    const row = rows[stepIndex];
    if (timer !== null && row) {
      rows[stepIndex] = arrange({ ...row, ...change }, row);
    }
  }

  const bus = context.createGain();
  bus.connect(output);
  const clicks = context.createGain();
  clicks.connect(context.destination);
  const cache = new Map();
  const voices = new Set();
  const cues = [];
  let period = 30 / bpm;
  // Negative subdivisions are the optional lead-in. The sequence begins at zero.
  let index = onCount ? -meter * parts : 0;
  let origin = context.currentTime + 0.08 - index * period;

  function play(time, number) {
    if (number < 0) {
      if (number % parts === 0) {
        const count = meter + number / parts + 1;
        const click = context.createOscillator();
        const channel = context.createGain();
        click.frequency.value = count === 1 ? 1100 : 800;
        channel.gain.setValueAtTime(0.13, time);
        channel.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
        click.connect(channel);
        channel.connect(clicks);
        click.start(time);
        click.stop(time + 0.06);
        cues.push({ time, count });
      }
      return;
    }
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
    const { picked, pattern } = rows[step];
    if (part === 0) {
      cues.push({ time, step, beat, barBeat });
    } else if (!picked) {
      return;
    }
    const position = beat * parts + part;
    const stepStart = number - position;
    const notes = picked && pattern.length ? [pattern[position % pattern.length]] : pattern;
    const accent = compound && barBeat % 3 === 0 ? 0.68 : 0.54;
    const level = part ? 0.46 : barBeat === 0 ? 0.84 : accent;

    // A new step or voicing releases all strings at the next attack.
    for (const voice of voices) {
      const sameVoicing = voice.stepStart === stepStart && voice.pattern === pattern;
      if (voice.released || (picked && sameVoicing && voice.string !== notes[0]?.string)) {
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
      channel.gain.value = picked ? level * 1.25 : level;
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
    if (index < limit && time < now + 0.12) {
      play(time, index++);
    }
    const audible = now - (context.outputLatency || 0);
    while (cues.length && cues[0].time <= audible) {
      const { step, beat, barBeat, count } = cues.shift();
      if (count) {
        onCount(count);
      } else {
        onBeat(step, beat, barBeat);
      }
    }
    if (timer !== null && origin + limit * period <= audible) {
      player.stop();
      onEnd();
    }
  }

  const player = {
    setShape(stepIndex, shape) {
      edit(stepIndex, { shape });
    },
    setPicking(stepIndex, picking) {
      edit(stepIndex, { picking });
    },
    setTempo(value) {
      if (timer === null || !(value > 0)) {
        return;
      }
      // Preserve the fractional beat and any attack already queued for playback.
      const pivot = Math.max(context.currentTime, origin + (index - 1) * period);
      const phase = (pivot - origin) / period;
      period = 30 / value;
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
      for (const node of [bus, clicks]) {
        node.gain.setValueAtTime(1, now);
        node.gain.linearRampToValueAtTime(0, now + 0.015);
      }
      for (const { source } of voices) {
        source.stop(now + 0.015);
      }
      cues.length = 0;
      cache.clear();
    }
  };
  let timer = setInterval(tick, 20);
  tick();
  return player;
}
