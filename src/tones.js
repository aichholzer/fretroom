// Model and cabinet numbers are shared with the WebAssembly processor.
const ampVoices = [
  'Direct',
  'Clean',
  'Crunch',
  'High gain',
  'Jazz',
  'Tweed',
  'Chime',
  'British stack',
  'Modern metal',
  'Bass amp'
];
const cabinets = ['Matched', 'Off', '1×12', '2×12', '4×10', '4×12', '8×10'];
const matchedCab = [1, 2, 3, 5, 2, 4, 3, 5, 5, 6];
const pedalGroups = [
  ['Dynamics', { gate: 'Noise gate', compressor: 'Compressor', wah: 'Auto-wah', octave: 'Octave up' }],
  ['Drive', { boost: 'Boost', overdrive: 'Overdrive', grunge: 'Grunge', fuzz: 'Fuzz' }],
  ['Modulation', { chorus: 'Classic chorus', flanger: 'Flanger', phaser: 'Phaser', tremolo: 'Tremolo' }],
  ['Ambience', { slap: 'Slapback', delay: 'Stereo delay', room: 'Room reverb', hall: 'Hall reverb' }]
];
const rateRanges = {
  chorus: [0.1, 5, 0.8],
  flanger: [0.05, 2, 0.28],
  phaser: [0.1, 4, 0.5],
  tremolo: [0.5, 12, 4.8]
};
const pedalKeys = pedalGroups.flatMap(([, group]) => Object.keys(group));
const initialTone = {
  model: 0,
  cab: 0,
  gain: 45,
  bass: 50,
  mids: 50,
  treble: 55,
  ...Object.fromEntries(pedalKeys.map((id) => [id, 0])),
  time: 375,
  feedback: 42,
  ...Object.fromEntries(Object.entries(rateRanges).map(([id, range]) => [id + 'Rate', range[2]]))
};

// Amounts are percentages. Delay time is in milliseconds and modulation rates are in Hz.
const factoryTones = [
  ['Dry guitar', {}],
  ['Club jazz', { model: 4, gain: 27, bass: 58, mids: 54, treble: 33, compressor: 32, room: 23 }],
  ['Country slapback', { model: 5, gain: 34, bass: 42, treble: 70, compressor: 54, slap: 49, room: 15 }],
  ['Clean wah', { model: 1, gain: 54, treble: 66, wah: 90 }],
  ['Blues breakup', { model: 5, gain: 54, bass: 46, mids: 62, overdrive: 40, room: 30 }],
  ['Jangle pop', { model: 6, gain: 35, bass: 42, treble: 68, compressor: 45, chorus: 54, chorusRate: 1.1, room: 32 }],
  ['Crunch flanger', { model: 2, gain: 59, treble: 60, flanger: 94 }],
  ['Seattle grunge', { model: 3, gain: 62, treble: 61, grunge: 83 }],
  ['British rock', { model: 7, gain: 65, mids: 64, boost: 36, phaser: 47, phaserRate: 0.32, room: 19 }],
  ['Octave fuzz', { model: 2, cab: 4, gain: 38, mids: 62, treble: 45, octave: 62, fuzz: 74 }],
  ['Metal rhythm', { model: 8, gain: 71, bass: 60, mids: 34, treble: 62, gate: 34, overdrive: 27 }],
  ['Arena lead', { model: 7, gain: 74, mids: 61, overdrive: 48, delay: 45, time: 375, feedback: 46, hall: 37 }],
  ['Surf tremolo', { model: 1, cab: 3, gain: 37, treble: 76, tremolo: 68, tremoloRate: 4, slap: 33, room: 59 }],
  [
    'Ambient guitar',
    { model: 6, gain: 24, chorus: 60, chorusRate: 0.38, delay: 56, time: 500, feedback: 68, hall: 78 }
  ],
  ['Bass chorus', { model: 9, gain: 42, bass: 62, treble: 46, compressor: 52, chorus: 44, chorusRate: 0.55 }]
].map(([name, values]) => ({ name, values: { ...initialTone, ...values } }));

function toneParameters(tone) {
  // Keep this order in sync with the parameter buffer in amp.rs.
  return [
    tone.model,
    tone.gain / 100,
    tone.treble / 100,
    tone.wah / 100,
    tone.grunge / 100,
    tone.flanger / 100,
    tone.tremolo / 100,
    tone.model === 10 && tone.cab === 0 ? neuralProfile(tone.neural).cab : tone.cab,
    tone.bass / 100,
    tone.mids / 100,
    tone.gate / 100,
    tone.compressor / 100,
    tone.octave / 100,
    tone.boost / 100,
    tone.overdrive / 100,
    tone.fuzz / 100,
    tone.chorus / 100,
    tone.phaser / 100,
    tone.slap / 100,
    tone.delay / 100,
    tone.room / 100,
    tone.hall / 100,
    tone.time,
    tone.feedback / 100,
    tone.chorusRate,
    tone.flangerRate,
    tone.phaserRate,
    tone.tremoloRate
  ];
}

const toneKey = 'fretroom.tones.v1';

function readTones() {
  const saved = JSON.parse(localStorage.getItem(toneKey) ?? '[]');
  if (
    !Array.isArray(saved) ||
    !saved.every(
      ({ name, values }) =>
        typeof name === 'string' &&
        name.trim() &&
        name.length <= 48 &&
        values &&
        Object.keys(initialTone).every((key) => Number.isFinite(values[key])) &&
        (values.model === 10 ? validNeural(values.neural) : ampVoices[values.model] && values.neural === undefined) &&
        cabinets[values.cab] &&
        (values.routing === undefined || validRoute(values.routing)) &&
        (values.ir === undefined || (values.cab === 1 && validCapture(values.ir)))
    )
  ) {
    throw new Error('Invalid tone library');
  }
  return saved;
}
