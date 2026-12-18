const songDialog = $('songDialog');
const songPart = $('songPart');
const songTempo = $('songTempo');
let selectedSong;
let songDraft;

for (const group of new Set(songbook.map((song) => song.group).sort())) {
  $('songFilter').add(new Option(group, group));
}

function showSongPart() {
  if (playback?.mode === 'songChord') {
    stop();
  }
  songDraft = buildSong(selectedSong, songPart.value);
  const techniques = new Set(
    songDraft.steps.map((step) => pickingLabel((step.picking ?? songDraft.picking ?? strummed).style))
  );
  const key = pretty(songDraft.scale.root) + ' ' + songDraft.scale.type.toLowerCase();
  $('songMeta').textContent = `${key} · ${songDraft.meter} · ${[...techniques].join(' + ')}`;
  const shapes = $('songShapes');
  shapes.replaceChildren();
  const seen = new Set();
  for (const step of songDraft.steps) {
    const c = storedChord(step);
    if (seen.has(c.symbol)) {
      continue;
    }
    seen.add(c.symbol);
    const button = document.createElement('button');
    button.textContent = pretty(c.symbol);
    button.title = 'Play ' + button.textContent;
    button.setAttribute('aria-label', button.title + ', ' + fingering(step.shape));
    button.insertAdjacentHTML('beforeend', diagram(step.shape, c, songDraft.tuning));
    button.onclick = () => {
      stopLoop();
      play('songChord', step.shape);
    };
    shapes.append(button);
  }
  shapes.scrollLeft = 0;
}

function selectSong(song, button) {
  const last = $('songList').querySelector('[aria-pressed="true"]');
  if (last) {
    setPressed(last, false);
  }
  setPressed(button, true);
  if (selectedSong === song) {
    return;
  }
  selectedSong = song;
  $('songTitle').textContent = song.title;
  $('songCredit').textContent = song.credit;
  $('songTip').textContent = song.tip;
  songTempo.value = song.tempo;
  const bars = song.sections.map(([label, chart]) => [label, chart.split(' ').length]);
  songPart.replaceChildren();
  if (bars.length > 1) {
    const total = bars.reduce((sum, [, count]) => sum + count, 0);
    songPart.add(new Option(`Full loop · ${total} bars`, 'all'));
  }
  for (const [label, count] of bars) {
    songPart.add(new Option(`${label} · ${count} bars`, bars.length > 1 ? label : 'all'));
  }
  songPart.disabled = bars.length === 1;
  showSongPart();
}

function filterSongs() {
  const needle = $('songSearch').value.trim().toLowerCase();
  const group = $('songFilter').value;
  const matches = songbook.filter((song) => {
    const included = group === 'easy' ? songChords(song).length <= 3 : !group || song.group === group;
    return included && [song.title, song.credit, song.group].some((text) => text.toLowerCase().includes(needle));
  });
  const list = $('songList');
  list.replaceChildren();
  $('noSongs').hidden = !!matches.length;
  $('songDetails').hidden = !matches.length;
  for (const song of matches) {
    const button = document.createElement('button');
    const summary = document.createElement('span');
    button.textContent = song.title;
    summary.textContent = `${song.group} · ${pretty(song.key)} · ${songChords(song).length} chords`;
    button.append(summary);
    setPressed(button, false);
    button.onclick = () => selectSong(song, button);
    list.append(button);
  }
  if (matches.length) {
    const index = Math.max(0, matches.indexOf(selectedSong));
    selectSong(matches[index], list.children[index]);
    list.scrollTop = list.children[index].offsetTop;
  }
}

function loadSong(playAlong) {
  if (!songTempo.reportValidity()) {
    return;
  }
  restore({ ...songDraft, tempo: songTempo.valueAsNumber });
  songDialog.close();
  if (playAlong) {
    openStage();
    playLoop(true);
  } else {
    $('practice').scrollIntoView({ block: 'nearest' });
    $('loop').focus({ preventScroll: true });
  }
}

$('songs').onclick = () => {
  closeMenus();
  $('songWarning').hidden = !progression.length;
  $('songSearch').autofocus = !matchMedia('(pointer: coarse)').matches;
  songDialog.showModal();
  if (!selectedSong) {
    filterSongs();
  }
};
songDialog.onclose = () => {
  if (playback?.mode === 'songChord') {
    stop();
  }
};
$('songSearch').oninput = $('songFilter').onchange = filterSongs;
songPart.onchange = showSongPart;
$('saveFirst').onclick = () => $('saveLoop').click();
$('loadSong').onclick = () => loadSong(false);
$('playSong').onclick = () => loadSong(true);
