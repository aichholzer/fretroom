// Fretroom accompaniments. Each space separates bars, a comma splits a bar between chords.
// The source notes in SONGS.md identify the historical tunes behind these studies.
const songbook = [
  {
    title: 'Waltzing Matilda',
    credit: 'Australian folk song',
    group: 'Folk',
    key: 'G',
    meter: '4/4',
    tempo: 94,
    tip: 'Start with the verse. Hold the A string at the second fret as you move from G to Em7.',
    sections: [
      ['Verse', 'G D G C G Em7 A7 D7 G D G C G,Em7 A7,D7 G G', 'travis'],
      ['Chorus', 'G C G C G Em7 A7 D7 G D G C G,Em7 A7,D7 G G']
    ]
  },
  {
    title: 'Amazing Grace',
    credit: 'Traditional · New Britain',
    group: 'Hymns',
    key: 'G',
    meter: '3/4',
    tempo: 72,
    tip: 'Let beat one carry the bass. Try singing the pickup just before the first full bar.',
    sections: [
      ['Opening', 'G G7 C G G Em D D7', 'bounce'],
      ['Closing', 'G G7 C G Em G D7 G', 'bounce']
    ]
  },
  {
    title: 'Auld Lang Syne',
    credit: 'Traditional Scottish air',
    group: 'Folk',
    key: 'D',
    meter: '4/4',
    tempo: 78,
    tip: 'Count two beats on G and two on A7 before landing on the last D.',
    sections: [
      ['Verse', 'D A7 D G D A7 G,A7 D', 'bounce'],
      ['Chorus', 'D A7 D G D A7 G,A7 D']
    ]
  },
  {
    title: 'Canon in D',
    credit: 'Johann Pachelbel',
    group: 'Classical',
    key: 'D',
    meter: '4/4',
    tempo: 68,
    tip: 'Follow the repeating bass pattern. Practise the two minor barre chords slowly before raising the tempo.',
    sections: [['Ground bass', 'D A Bm F#m G D G A', 'up']]
  },
  {
    title: 'Danny Boy',
    credit: 'Londonderry Air · Traditional Irish air',
    group: 'Folk',
    key: 'G',
    meter: '4/4',
    tempo: 66,
    tip: 'Listen for the lift into C in the second half. Keep the high strings ringing through each change.',
    sections: [
      ['Opening', 'G G7 C C G Em A7 D7 G G7 C C G,Em Am,D7 G G', 'bounce'],
      ['High strain', 'G C G G G Em A7 D7 G G7 C Cm G,Em Am,D7 G G', 'bounce']
    ]
  },
  {
    title: 'Deck the Halls',
    credit: 'Nos Galan · Traditional Welsh air',
    group: 'Carols',
    key: 'D',
    meter: '4/4',
    tempo: 104,
    tip: 'Count two beats on each half of a split bar. Try the opening without stopping at the repeat.',
    sections: [
      ['Opening', 'D D A7,D D D D A7,D D'],
      ['Closing', 'A D A E7,A D D G,A7 D']
    ]
  },
  {
    title: 'Drunken Sailor',
    credit: 'Traditional sea shanty',
    group: 'Sea songs',
    key: 'Em',
    scale: 'Dorian',
    meter: '4/4',
    tempo: 116,
    tip: 'Two shapes carry the tune. Hold each for two bars until the quick D to Em change at the end.',
    sections: [
      ['Verse', 'Em Em D D Em Em D Em'],
      ['Refrain', 'Em Em D D Em Em D Em', 'travis']
    ]
  },
  {
    title: 'Greensleeves',
    credit: 'Traditional English ballad',
    group: 'Folk',
    key: 'Am',
    meter: '6/8',
    tempo: 84,
    tip: 'Feel the six pulses in two groups of three. Let the G♯ in E7 lead back into Am.',
    sections: [
      ['Verse', 'Am G F E7 Am G F,E7 Am', 'bounce'],
      ['Refrain', 'C G F E7 C G F,E7 Am', 'up']
    ]
  },
  {
    title: 'Home on the Range',
    credit: 'Daniel E. Kelley',
    group: 'Folk',
    key: 'G',
    meter: '3/4',
    tempo: 90,
    tip: 'Keep a steady three-count. Only the high E string changes fret between G and G7.',
    sections: [
      ['Verse', 'G G G7 C G A7 D D7 G G G7 C G D7 G G', 'bounce'],
      ['Chorus', 'D7 D7 G G G A7 D D7 G G G7 C G D7 G G']
    ]
  },
  {
    title: 'Jingle Bells',
    credit: 'James Lord Pierpont',
    group: 'Carols',
    key: 'G',
    meter: '4/4',
    tempo: 108,
    tip: 'Practise the chorus first. The A7 takes you to D7 before the phrase starts over.',
    sections: [
      ['Verse', 'G G G C Am D7 D7 G G G G C Am D7 G D7'],
      ['Chorus', 'G G G G C G A7 D7 G G G G C G D7 G']
    ]
  },
  {
    title: 'Molly Malone',
    credit: 'James Yorkston',
    group: 'Folk',
    key: 'C',
    meter: '3/4',
    tempo: 96,
    tip: 'Try a bass note on beat one and light brushes on two and three. Keep the Dm shape compact.',
    sections: [
      ['Verse', 'C Am Dm G7 C Am D7 G7 C Am Dm G7 C Am G7 C'],
      ['Refrain', 'C Am Dm G7 C Am G7 C', 'bounce']
    ]
  },
  {
    title: 'Ode to Joy',
    credit: 'Ludwig van Beethoven',
    group: 'Classical',
    key: 'D',
    meter: '4/4',
    tempo: 88,
    tip: 'The two opening phrases have different endings. Listen for the first one to hang on A7.',
    sections: [
      ['Theme', 'D A7 D A7 D A7 D,A7 D'],
      ['Bridge and return', 'A7 D,A7 D,A7 A7 D A7 D,A7 D']
    ]
  },
  {
    title: 'Red River Valley',
    credit: 'Traditional North American song',
    group: 'Folk',
    key: 'D',
    meter: '4/4',
    tempo: 84,
    tip: 'Keep your thumb moving through the held chords. D7 prepares the move to G.',
    sections: [
      ['Opening', 'D D D D D D A7 A7', 'travis'],
      ['Closing', 'D D7 G G D A7 D D', 'travis']
    ]
  },
  {
    title: 'Shenandoah',
    credit: 'Traditional American shanty',
    group: 'Sea songs',
    key: 'G',
    meter: '4/4',
    tempo: 64,
    tip: 'This version has a steady pulse. Leave space between chord changes and let the open strings sustain.',
    sections: [
      ['Opening', 'G G C G C Em D D7', 'bounce'],
      ['Closing', 'G G C G Em C,D7 G G', 'bounce']
    ]
  },
  {
    title: 'Silent Night',
    credit: 'Franz Xaver Gruber',
    group: 'Carols',
    key: 'C',
    meter: '3/4',
    tempo: 74,
    tip: 'Keep the picking even across all three beats. Save the strongest bass note for the first beat.',
    sections: [
      ['Opening', 'C C C C G7 G7 C C', 'bounce'],
      ['Middle', 'F F C C F F C C', 'bounce'],
      ['Closing', 'G7 G7 C Am C G7 C C', 'down']
    ]
  },
  {
    title: 'Swing Low, Sweet Chariot',
    credit: 'Traditional African American spiritual',
    group: 'Hymns',
    key: 'D',
    meter: '4/4',
    tempo: 80,
    tip: 'Keep the bass pulse steady through the response. Try a lighter brush on the second and fourth beats.',
    sections: [
      ['Refrain', 'D G,D D A7 D G,D D,A7 D'],
      ['Verse', 'D G,D D A7 D G,D D,A7 D', 'travis']
    ]
  },
  {
    title: 'The Skye Boat Song',
    credit: 'Traditional Scottish air',
    group: 'Folk',
    key: 'C',
    meter: '6/8',
    tempo: 78,
    tip: 'Lean on counts one and four. The verse moves into the relative minor before returning to C.',
    sections: [
      ['Refrain', 'C Am F G7 C Am F,G7 C', 'up'],
      ['Verse', 'Am Am Dm Em Am Am F G7', 'bounce']
    ]
  },
  {
    title: 'When Johnny Comes Marching Home',
    credit: 'Patrick S. Gilmore',
    group: 'Folk',
    key: 'Em',
    meter: '6/8',
    tempo: 100,
    tip: 'Count the dotted pulse in two. Listen for B7 pulling the last phrase back to Em.',
    sections: [
      ['Opening', 'Em Em G G Em Em D D'],
      ['Closing', 'G D G B7 Em D Em,B7 Em']
    ]
  },
  {
    title: 'Whiskey in the Jar',
    credit: 'Traditional Irish ballad',
    group: 'Folk',
    key: 'G',
    meter: '4/4',
    tempo: 102,
    tip: 'Use the open G, Em and C shapes. Keep your strumming hand moving through the changes.',
    sections: [
      ['Verse', 'G G Em Em C C G G G G Em Em C C G G'],
      ['Refrain', 'D D G G C C G,D G']
    ]
  },
  {
    title: 'Will the Circle Be Unbroken?',
    credit: 'Charles H. Gabriel',
    group: 'Hymns',
    key: 'G',
    meter: '4/4',
    tempo: 90,
    tip: 'Start with the alternating bass on the verse, then switch to a full strum for the chorus.',
    sections: [
      ['Verse', 'G G G G7 C C G G G G Em Em G D7 G G', 'travis'],
      ['Chorus', 'G G G G7 C C G G G G Em Em G D7 G G']
    ]
  }
];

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
    name: song.title + (part === 'all' ? '' : ' · ' + part),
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
