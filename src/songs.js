// Share only public catalogue settings. A link never contains a saved progression.
function songHash(song, part = 'all', tempo = song.tempo) {
  const params = new URLSearchParams();
  if (part !== 'all') {
    params.set('part', part);
  }
  if (tempo !== song.tempo) {
    params.set('bpm', tempo);
  }
  return '#songs/' + song.id + (params.size ? '?' + params : '');
}

function readSongLink(hash, songs) {
  const route = /^#songs(?:\/([a-z0-9-]+))?(?:\?(.*))?$/.exec(hash);
  if (!route) {
    return null;
  }
  const song = songs.find((entry) => entry.id === route[1]);
  if (!song) {
    return { missing: !!route[1] };
  }
  const params = new URLSearchParams(route[2]);
  const label = params.get('part');
  const part = song.sections.length > 1 && song.sections.some(([name]) => name === label) ? label : 'all';
  const tempo = Number(params.get('bpm'));
  return { song, part, tempo: Number.isInteger(tempo) && tempo >= 30 && tempo <= 240 ? tempo : song.tempo };
}

function songSections(song, part) {
  return part === 'all' ? song.sections : song.sections.filter(([label]) => label === part);
}

function songChords(song, part = 'all') {
  return [...new Set(songSections(song, part).flatMap(([, bars]) => bars.split(/[ ,]/)))];
}

// Keep each bar explicit in the source, but hold adjacent equal chords in the editor.
function songSteps(song, part = 'all') {
  const bar = parseInt(song.meter, 10);
  const result = [];
  for (const [section, chart, style = 'strum'] of songSections(song, part)) {
    const bars = chart.split(' ');
    const chords = [];
    for (const token of bars) {
      const names = token.split(',');
      for (const name of names) {
        const beats = bar / names.length;
        const last = chords.at(-1);
        if (last?.symbol === name && last.beats + beats <= 64) {
          last.beats += beats;
        } else {
          chords.push({ section, symbol: name, beats, style });
        }
      }
    }
    result.push(...chords);
  }
  return result;
}

function buildSong(song, part = 'all', bpm = song.tempo) {
  const tuning = tunings.Standard;
  const steps = songSteps(song, part);
  const options = new Map();
  const defaultStyle = steps[0].style;
  return {
    version: 1,
    name: song.title + (part !== 'all' ? ' · ' + part : song.study ? ' · ' + steps[0].section : ''),
    scale: {
      root: song.key.replace(/m$/, ''),
      type: song.scale ?? (song.key.endsWith('m') ? 'Natural minor' : 'Major'),
      custom: null,
      position: null
    },
    tuning,
    tempo: bpm,
    meter: song.meter,
    defaultBeats: 0,
    arpeggio: defaultStyle !== 'strum',
    ...(defaultStyle !== 'strum' ? { picking: { style: defaultStyle, order: [] } } : {}),
    overlay: true,
    intervals: false,
    steps: steps.map(({ symbol, beats, style, section }) => {
      if (!options.has(symbol)) {
        const c = parse(symbol);
        options.set(symbol, { root: c.root, suffix: c.suffix, shape: findShapes(c, tuning)[0] });
      }
      return {
        ...options.get(symbol),
        beats,
        section,
        ...(style !== defaultStyle ? { picking: { style, order: [] } } : {})
      };
    })
  };
}
