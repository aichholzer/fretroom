// Numeric models 0 to 9 are the existing amp voices. Slot 10 uses the selected
// 48 kHz capture. Input and output scales are fixed per profile, independent of monitoring.
const neuralProfiles = {
  supro: { name: 'Supro 1970RK · Clean', short: 'Supro 1970RK', cab: 2, input: 0.125, output: 0.94 },
  jvm: { name: 'Marshall JVM · Crunch', short: 'JVM Crunch', cab: 5, input: 0.25, output: 0.96 },
  recto: { name: 'Mesa Dual Rectifier · Heavy', short: 'Dual Rectifier', cab: 5, input: 0.2, output: 0.33 },
  ampete: { name: 'Ampete One · Lead', short: 'Ampete Lead', cab: 5, input: 0.25, output: 1.16 },
  'ampete-rig': { name: 'Ampete One · Lead + V30', short: 'Ampete V30', cab: 1, input: 0.25, output: 1 }
};
const networkCache = new WeakMap();

function neuralProfile(id) {
  return typeof id === 'string' ? neuralProfiles[id] : id;
}

function neuralModel(id) {
  if (!id) {
    return null;
  }
  const profile = neuralProfile(id);
  if (!networkCache.has(profile)) {
    const binary = atob(profile.data ?? neuralFiles[id]);
    const view = new DataView(Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer);
    if (view.byteLength !== 1871 * 4) {
      throw new Error('Invalid weight count');
    }
    const weights = Float32Array.from({ length: 1871 }, (_, i) => view.getFloat32(i * 4, true));
    if (!weights.every(validWeight) || !weights.at(-1)) {
      throw new Error('Invalid model weights');
    }
    networkCache.set(profile, { weights, input: profile.input, output: profile.output });
  }
  return networkCache.get(profile);
}

function validWeight(value) {
  return Number.isFinite(value) && Math.abs(value) <= 16;
}

function validNeural(id) {
  if (typeof id === 'string') {
    return Object.hasOwn(neuralProfiles, id);
  }
  if (
    !id ||
    typeof id.name !== 'string' ||
    !id.name.trim() ||
    id.name.length > 80 ||
    ![1, 2, 5].includes(id.cab) ||
    ![0.125, 0.2, 0.25].includes(id.input) ||
    !Number.isFinite(id.output) ||
    id.output <= 0 ||
    id.output > 4 ||
    typeof id.data !== 'string' ||
    id.data.length !== 9980
  ) {
    return false;
  }
  try {
    return !!neuralModel(id);
  } catch {
    return false;
  }
}

// Compare the actual layer configuration, allowing JSON properties in any order.
// Other WaveNet layouts can have the same number of weights.
function sameLayers(value, template) {
  if (value === template) {
    return true;
  }
  if (
    !value ||
    !template ||
    typeof value !== 'object' ||
    typeof template !== 'object' ||
    Array.isArray(value) !== Array.isArray(template)
  ) {
    return false;
  }
  const keys = Object.keys(template);
  return (
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key) && sameLayers(value[key], template[key]))
  );
}

function liteCapture(file) {
  const supported = (model) => /^0\.7\.\d+$/.test(model?.version) && model.sample_rate === 48000;
  if (!supported(file)) {
    return null;
  }
  const candidates =
    file.architecture === 'SlimmableContainer' && Array.isArray(file.config?.submodels)
      ? file.config.submodels.map((item) => item?.model)
      : [file];
  return (
    candidates.find(
      (model) =>
        supported(model) &&
        model.architecture === 'WaveNet' &&
        model.config?.head === null &&
        sameLayers(model.config.layers, namLayers) &&
        Array.isArray(model.weights) &&
        model.weights.length === 1871 &&
        model.weights.every(validWeight) &&
        // The exported scale and the last float32 coefficient can differ by one rounding step.
        Number.isFinite(model.config.head_scale) &&
        model.weights.at(-1) !== 0 &&
        Math.abs(model.config.head_scale - model.weights.at(-1)) <= Math.abs(model.weights.at(-1)) * 1e-6
    ) ?? null
  );
}

// Measure an imported capture on an isolated processor before changing either
// live audio path. Match a short, decaying three-note probe at neutral trim and EQ.
function calibrateCapture(module, weights) {
  const amp = new WebAssembly.Instance(module).exports;
  const audio = amp.init(48000);
  const memory = amp.memory.buffer;
  new Float32Array(memory, amp.neural(), weights.length).set(weights);
  if (!amp.set_neural(weights.length, 0.25, 1)) {
    throw new Error('Invalid capture');
  }
  new Float32Array(memory, amp.params(), 28).set([10, 0.5, 0.5, 0, 0, 0, 0, 1, 0.5, 0.5]);
  amp.configure();
  const block = new Float32Array(memory, audio, 1024);
  let source = 0;
  let output = 0;
  for (let n = 0; n < 8; n++) {
    for (let i = 0; i < block.length; i++) {
      const t = (n * block.length + i) / 48000;
      const phase = 2 * Math.PI * t;
      const x =
        0.09 *
        Math.exp(-5 * t) *
        (Math.sin(110 * phase) + 0.55 * Math.sin(164.81 * phase) + 0.3 * Math.sin(277.18 * phase));
      block[i] = x;
      source += x * x;
    }
    amp.process(block.length);
    for (const y of block) {
      output += y * y;
    }
  }
  const gain = Math.sqrt(source / output);
  if (!Number.isFinite(gain) || gain > 64 || gain < 0.08) {
    throw new Error('Unusable capture level');
  }
  return Math.min(4, gain);
}

function importCapture(file, model, filename, module) {
  const weights = Float32Array.from(model.weights);
  const bytes = new DataView(new ArrayBuffer(weights.byteLength));
  weights.forEach((w, i) => bytes.setFloat32(i * 4, w, true));
  const data = btoa(String.fromCharCode(...new Uint8Array(bytes.buffer)));
  // Importing the original multi-size file should sound like its bundled profile.
  const known = neuralProfiles[Object.keys(neuralFiles).find((id) => neuralFiles[id] === data)];
  const rawName = file.metadata?.name || model.metadata?.name;
  const name =
    (typeof rawName === 'string' ? rawName.trim() : '') ||
    filename.replace(/\.nam$/i, '').trim() ||
    tr('Imported capture');
  const gear = file.metadata?.gear_type ?? model.metadata?.gear_type;
  // With unknown gear, leave the second speaker off until the player chooses.
  const cab = known?.cab ?? (['amp', 'amp_head', 'preamp'].includes(gear) ? 5 : 1);
  const output = known?.output ?? calibrateCapture(module, weights);
  return { name: name.slice(0, 80), cab, input: known?.input ?? 0.25, output, data };
}
