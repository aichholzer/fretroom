const libraryKey = 'fretroom.progressions.v1';
let songName = '';
let catalogueTitle;
let replaceName = '';

function nameProgression(name, source = null) {
  catalogueTitle = source;
  songName = source?.part ? source.title + ' · ' + tr(source.part) : name;
  $('loopTitle').textContent = songName || (arrangement.named ? tr('Song') : tr('Progression'));
  $('loopTitle').title = songName;
}

function snapshot(name) {
  return {
    version: 1,
    name,
    scale: scaleSettings(),
    tuning,
    tempo,
    meter: $('meter').value,
    arpeggio: arpeggioMode,
    ...(picking.style !== 'bounce' || picking.order.length ? { picking: copyPicking(picking) } : {}),
    defaultBeats,
    overlay: $('overlay').checked,
    intervals,
    ...(arrangement.named ? { sections: arrangement.layout() } : {}),
    steps: arrangement.sections.flatMap(({ name, steps }) =>
      steps.map((entry) => ({
        root: entry.chord.root,
        suffix: entry.chord.suffix,
        ...(entry.chord.bass ? { bass: entry.chord.bass } : {}),
        beats: entry.beats,
        ...(name ? { section: name } : {}),
        ...(entry.picking ? { picking: copyPicking(entry.picking) } : {}),
        shape: entry.shapes[entry.voice]
      }))
    )
  };
}

function storedChord(step) {
  const bass = step.bass ?? '';
  if (Object.hasOwn(qualities, step.suffix)) {
    return chord(step.root, step.suffix, bass);
  }
  const c = parse(step.root + step.suffix + (bass ? '/' + bass : ''));
  return c && c.root === step.root && c.suffix === step.suffix && c.bass === bass ? c : null;
}

// Check a saved progression before changing anything on the fretboard.
function validSong(song) {
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const six = (values, min, max) =>
    Array.isArray(values) && values.length === 6 && values.every((n) => integer(n, min, max));
  if (
    song?.version !== 1 ||
    typeof song.name !== 'string' ||
    !song.name.trim() ||
    song.name.length > 80 ||
    !integer(song.tempo, 30, 240) ||
    !signatures.includes(song.meter) ||
    typeof song.arpeggio !== 'boolean' ||
    (song.picking !== undefined && !validPicking(song.picking)) ||
    !integer(song.defaultBeats, 0, 64) ||
    !six(song.tuning, 28, 76) ||
    typeof song.overlay !== 'boolean' ||
    typeof song.intervals !== 'boolean'
  ) {
    return false;
  }
  if (
    song.scale !== null &&
    (!scaleRoots.includes(song.scale?.root) ||
      typeof song.scale.type !== 'string' ||
      !Object.hasOwn(formulas, song.scale.type) ||
      !(song.scale.position === null || integer(song.scale.position, 0, scaleLimit)))
  ) {
    return false;
  }
  if (song.scale?.type === 'Custom') {
    const formula = song.scale.custom;
    if (typeof formula !== 'string' || formula.length > 48) {
      return false;
    }
    const degrees = formula.split(' ');
    if (degrees[0] !== '1' || allDegrees.filter((d) => degrees.includes(d)).join(' ') !== formula) {
      return false;
    }
  }
  return (
    Array.isArray(song.steps) &&
    song.steps.length > 0 &&
    song.steps.every((step) => {
      if (
        typeof step?.root !== 'string' ||
        !/^[A-G](?:#{1,3}|b{1,3})?$/.test(step.root) ||
        typeof step.suffix !== 'string' ||
        step.suffix.length > 80 ||
        (step.bass !== undefined && (typeof step.bass !== 'string' || !/^[A-G](?:#{1,3}|b{1,3})?$/.test(step.bass))) ||
        !integer(step.beats, 0, 64) ||
        (step.section !== undefined && (typeof step.section !== 'string' || step.section.length > 48)) ||
        (step.picking !== undefined && !validPicking(step.picking, true)) ||
        !six(step.shape, -1, scaleLimit)
      ) {
        return false;
      }
      const c = storedChord(step);
      if (!c) {
        return false;
      }
      const midi = pitches(step.shape, song.tuning);
      const mask = bits(midi.map(pc));
      return pc(Math.min(...midi)) === c.base && !(mask & ~c.mask) && (mask & c.required) === c.required;
    }) &&
    (song.sections === undefined || validSections(song.sections, song.steps))
  );
}

function readLibrary() {
  const data = JSON.parse(localStorage.getItem(libraryKey) ?? '[]');
  if (!Array.isArray(data) || !data.every(validSong)) {
    throw new Error('Invalid library');
  }
  return data;
}

function storeSongs(songs) {
  localStorage.setItem(libraryKey, JSON.stringify(songs));
}

function restore(song, source) {
  if (!validSong(song)) {
    throw new Error('Invalid progression');
  }
  const entries = song.steps.map((step) => {
    const c = storedChord(step);
    const shapes = findShapes(c, song.tuning);
    let voice = shapes.findIndex((s) => fingering(s) === fingering(step.shape));
    if (voice < 0) {
      shapes.unshift(step.shape);
      if (shapes.length > 6) {
        shapes.pop();
      }
      voice = 0;
    }
    return {
      chord: c,
      beats: step.beats,
      tuning: song.tuning,
      shapes,
      voice,
      picking: copyPicking(step.picking)
    };
  });
  stopLoop();
  stop();
  setMapEditing(false);
  error('');
  tuning = song.tuning;
  labelTuning();
  previousScale = song.scale;
  if (song.scale) {
    $('tonic').value = song.scale.root;
    $('family').value = song.scale.type;
    if (song.scale.type === 'Custom') {
      formulas.Custom = song.scale.custom;
    }
  } else if (scale) {
    selectScaleForChord(entries[0].chord);
  }
  $('overlay').checked = song.overlay;
  board.classList.toggle('scale-only', !!scale && !song.overlay);
  intervals = song.intervals;
  $('meter').value = song.meter;
  setPicking(song.picking?.style ?? 'bounce', song.picking?.order ?? [], song.picking?.name);
  setPattern(song.arpeggio);
  setTempo(song.tempo);
  defaultBeats = song.defaultBeats;
  showMeter();
  arrangement = Arrangement.restore(song, entries);
  writing = arrangement.named;
  if (source) {
    for (const section of arrangement.sections) {
      section.preset = section.name;
    }
  }
  translateSections();
  nameProgression(song.name, source);
  byStep = true;
  renderSteps(tr('Loaded {0}', songName));
  $('steps').scrollTop = 0;
  if (scale) {
    updateScale(true, song.scale?.position ?? null);
  }
  displayChord(entries[0].chord, entries[0].shapes, entries[0].voice);
  showShape();
  $('loadDialog').close();
}

function describeSong(song, element) {
  const info = document.createElement('span');
  info.className = 'song-info';
  const key = song.scale ? scaleLabel(song.scale.root, song.scale.type) + ' · ' : '';
  info.textContent =
    key +
    song.tempo +
    ' BPM, ' +
    song.meter +
    ', ' +
    playbackLabel(song.steps, song.arpeggio ? (song.picking ?? { style: 'bounce', order: [] }) : strummed) +
    ', ' +
    tuningName(song.tuning);
  const line = document.createElement('span');
  line.className = 'song-notes';
  line.textContent = song.sections
    ? song.sections.map((section) => section.name).join(' · ')
    : song.steps.map((s) => pretty(storedChord(s).symbol)).join('  ');
  element.replaceChildren(info, line);
}

function downloadSong(song) {
  const file = new Blob([JSON.stringify(song, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.download = (song.name.replace(/[\\\\/:*?"<>|]/g, '_') || 'Fretroom') + '.json';
  link.href = URL.createObjectURL(file);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const storageHelp = 'Browser storage is unavailable. Save to a file and use Load to open it later.';
function resetSave() {
  replaceName = '';
  $('confirmSave').textContent = tr('Save');
  $('songName').setCustomValidity('');
  if (!$('confirmSave').disabled) {
    $('saveNotice').textContent = tr('Save keeps a copy in this browser. Save to file creates a portable copy.');
  }
}

$('saveLoop').onclick = () => {
  if (!progression.length || !progression.every((entry) => updateStepVoicings(entry))) {
    return;
  }
  setTempo($('tempo').valueAsNumber);
  $('saveTitle').textContent = arrangement.named ? tr('Save song') : tr('Save progression');
  $('songName').placeholder = arrangement.named ? tr('Give this song a name') : tr('Give this progression a name');
  $('songName').value = songName;
  $('confirmSave').disabled = false;
  resetSave();
  try {
    readLibrary();
  } catch {
    $('saveNotice').textContent = tr(storageHelp);
    $('confirmSave').disabled = true;
  }
  describeSong(snapshot(songName), $('savePreview'));
  $('saveDialog').showModal();
  $('songName').select();
};
$('songName').oninput = resetSave;
$('songName').oninvalid = () => $('songName').setCustomValidity(tr('Enter a name.'));

function namedSnapshot() {
  const field = $('songName');
  const name = field.value.trim();
  field.setCustomValidity(name ? '' : tr('Enter a name.'));
  return field.reportValidity() ? snapshot(name) : null;
}

$('saveForm').onsubmit = (event) => {
  event.preventDefault();
  const song = namedSnapshot();
  if (!song) {
    return;
  }
  try {
    const others = readLibrary();
    const index = others.findIndex((s) => s.name.toLowerCase() === song.name.toLowerCase());
    if (index >= 0 && replaceName !== song.name) {
      replaceName = song.name;
      $('saveNotice').textContent = tr('This name is in use. Change the name to keep both, or replace the saved copy.');
      $('confirmSave').textContent = tr('Replace');
      return;
    }
    if (index >= 0) {
      others.splice(index, 1);
    }
    storeSongs([song, ...others]);
    nameProgression(song.name);
    $('stepNotice').textContent = tr('Saved {0}', song.name);
    $('saveDialog').close();
  } catch {
    $('saveNotice').textContent = tr(storageHelp);
  }
};
$('downloadLoop').onclick = () => {
  const song = namedSnapshot();
  if (song) {
    downloadSong(song);
    nameProgression(song.name);
    $('saveDialog').close();
  }
};

function showLibrary() {
  const list = $('savedList');
  const notice = $('loadNotice');
  list.replaceChildren();
  let songs;
  try {
    songs = readLibrary();
  } catch {
    notice.textContent = tr('Could not read this browser’s library. You can still open a saved file.');
    return;
  }
  notice.textContent = songs.length
    ? tr('Choose a name to load its chords and settings.')
    : tr('No songs or progressions saved in this browser yet.');
  if (progression.length || arrangement.named) {
    notice.textContent += ' ' + tr('Loading replaces the work in this tab.');
  }
  for (const song of songs) {
    const row = document.createElement('div');
    row.className = 'saved-song';
    const load = document.createElement('button');
    load.className = 'song-open';
    load.setAttribute('aria-label', tr('Load {0}', song.name));
    load.title = song.name;
    describeSong(song, load);
    const name = document.createElement('strong');
    name.textContent = song.name;
    load.prepend(name);
    load.onclick = () => restore(song);
    const remove = document.createElement('button');
    remove.className = 'song-remove';
    remove.innerHTML = icon('Trash2');
    remove.setAttribute('aria-label', tr('Delete {0}', song.name));
    remove.title = tr('Delete {0}', song.name);
    remove.onclick = () => {
      if (!remove.dataset.confirm) {
        remove.textContent = tr('Delete?');
        remove.dataset.confirm = 'true';
        return;
      }
      try {
        storeSongs(readLibrary().filter((s) => s.name !== song.name));
        showLibrary();
      } catch {
        notice.textContent = tr('Could not delete this saved progression.');
      }
    };
    row.append(load, remove);
    list.append(row);
  }
}

$('loadLoop').onclick = () => {
  showLibrary();
  $('loadDialog').showModal();
};
$('importLoop').onclick = () => $('importFile').click();
$('importFile').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) {
    return;
  }
  event.target.value = '';
  try {
    const song = JSON.parse(await file.text());
    restore(song);
  } catch {
    $('loadNotice').textContent = tr('Could not open this file. Choose a Fretroom song or progression saved as JSON.');
  }
};
for (const close of document.querySelectorAll('[data-dismiss]')) {
  close.onclick = () => close.closest('dialog').close();
}
