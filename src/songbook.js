const songDialog = $('songDialog');
const songPart = $('songPart');
const songTempo = $('songTempo');
let selectedSong;
let songLanguage;
let songDraft;
const onWebsite = ['https:', 'http:'].includes(location.protocol);

for (const group of new Set(songbook.map((song) => song.group).sort())) {
  $('songFilter').add(new Option(tr(group), group));
}

function translateSongbook() {
  for (const option of $('songFilter').options) {
    if (option.value && option.value !== 'easy') {
      option.text = tr(option.value);
    }
  }
  if (selectedSong) {
    filterSongs();
  }
}

function currentSongHash() {
  return songHash(selectedSong, songPart.value, songTempo.valueAsNumber);
}

function syncSongLink() {
  const ready = !$('songDetails').hidden && songTempo.validity.valid;
  $('copySongLink').disabled = !ready;
  $('copySongLink').querySelector('span').textContent = tr('Copy link');
  $('songLink').hidden = true;
  if (onWebsite && songDialog.open) {
    history.replaceState(null, '', ready ? currentSongHash() : '#songs');
  }
}

$('copySongLink').onclick = async () => {
  const link = 'https://fretroom.randombits.cc/' + currentSongHash();
  try {
    await navigator.clipboard.writeText(link);
    $('copySongLink').querySelector('span').textContent = tr('Copied');
  } catch {
    const field = $('songLink');
    field.value = link;
    field.hidden = false;
    field.select();
  }
};

function showSongPart() {
  if (playback?.mode === 'songChord') {
    stop();
  }
  songDraft = buildSong(selectedSong, songPart.value);
  const techniques = new Set(
    songDraft.steps.map((step) => pickingLabel((step.picking ?? songDraft.picking ?? strummed).style))
  );
  const key = scaleLabel(songDraft.scale.root, songDraft.scale.type);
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
    button.title = tr('Play {0}', button.textContent);
    button.setAttribute('aria-label', button.title + ', ' + fingering(step.shape));
    button.insertAdjacentHTML('beforeend', diagram(step.shape, c, songDraft.tuning));
    button.onclick = () => {
      stopLoop();
      play('songChord', step.shape);
    };
    shapes.append(button);
  }
  shapes.scrollLeft = 0;
  syncSongLink();
}

function selectSong(song, button, link) {
  $('missingSong').hidden = true;
  const last = $('songList').querySelector('[aria-pressed="true"]');
  if (last) {
    setPressed(last, false);
  }
  setPressed(button, true);
  if (selectedSong === song && !link) {
    if (songLanguage === language) {
      syncSongLink();
      return;
    }
    link = { part: songPart.value, tempo: songTempo.value };
  }
  selectedSong = song;
  songLanguage = language;
  $('songStudy').hidden = !song.study;
  if (song.study) {
    $('songAudio').href = 'https://www.youtube.com/watch?v=' + song.study.video;
    $('songAudio').title = tr('{0} by {1} on YouTube (opens in a new tab)', song.title, song.credit);
    $('songScore').href = song.study.chart;
  }
  $('playSong').querySelector('span').textContent = song.study ? tr('Play drill') : tr('Play along');
  $('loadSong').textContent = song.study ? tr('Load drill') : tr('Load song');
  $('songTitle').textContent = song.title;
  $('songCredit').textContent = tr(song.credit);
  $('songTip').textContent = tr(song.tip);
  songTempo.setCustomValidity('');
  songTempo.value = link?.tempo ?? song.tempo;
  const bars = song.sections.map(([label, chart]) => [label, chart.split(' ').length]);
  songPart.replaceChildren();
  if (bars.length > 1) {
    const total = bars.reduce((sum, [, count]) => sum + count, 0);
    songPart.add(new Option(tr('Full loop') + ' · ' + barCount(total), 'all'));
  }
  for (const [label, count] of bars) {
    songPart.add(new Option(tr(label) + ' · ' + barCount(count), bars.length > 1 ? label : 'all'));
  }
  songPart.disabled = bars.length === 1;
  songPart.value = link?.part ?? 'all';
  showSongPart();
}

function filterSongs(link) {
  const needle = searchText($('songSearch').value);
  const group = $('songFilter').value;
  const matches = songbook.filter((song) => {
    const included = group === 'easy' ? songChords(song).length <= 3 : !group || song.group === group;
    return (
      included &&
      [song.title, song.credit, tr(song.credit), song.group, tr(song.group)].some((text) =>
        searchText(text).includes(needle)
      )
    );
  });
  const list = $('songList');
  list.replaceChildren();
  $('noSongs').hidden = !!matches.length;
  $('songDetails').hidden = !matches.length;
  for (const song of matches) {
    const button = document.createElement('button');
    const summary = document.createElement('span');
    button.textContent = song.title;
    summary.textContent = `${tr(song.group)} · ${pretty(song.key)} · ${chordCount(songChords(song).length)}`;
    button.append(summary);
    setPressed(button, false);
    button.onclick = () => selectSong(song, button);
    list.append(button);
  }
  if (matches.length) {
    const index = Math.max(0, matches.indexOf(link?.song ?? selectedSong));
    selectSong(matches[index], list.children[index], link);
    centreSong();
  } else {
    syncSongLink();
  }
}

function centreSong() {
  const list = $('songList');
  const active = list.querySelector('[aria-pressed="true"]');
  if (active) {
    list.scrollTop = active.offsetTop - (list.clientHeight - active.offsetHeight) / 2;
  }
}

function loadSong(playAlong) {
  if (!songTempo.reportValidity()) {
    return;
  }
  const part = songPart.value === 'all' ? (selectedSong.study ? songDraft.steps[0].section : '') : songPart.value;
  restore({ ...songDraft, tempo: songTempo.valueAsNumber }, { title: selectedSong.title, part });
  songDialog.close();
  if (playAlong) {
    openStage();
    playLoop(true);
  } else {
    $('practice').scrollIntoView({ block: 'nearest' });
    $('loop').focus({ preventScroll: true });
  }
}

function openSongbook(link) {
  closeMenus();
  $('songWarning').hidden = !progression.length && !arrangement.named;
  $('saveFirst').hidden = !progression.length;
  $('songSearch').autofocus = !matchMedia('(pointer: coarse)').matches;
  if (!songDialog.open) {
    songDialog.showModal();
  }
  if (link || !selectedSong) {
    $('songSearch').value = $('songFilter').value = '';
    filterSongs(link);
    $('missingSong').hidden = !link?.missing;
  } else {
    syncSongLink();
  }
}

function followSongLink() {
  const link = readSongLink(location.hash, songbook);
  if (link) {
    openSongbook(link);
  } else if (songDialog.open) {
    songDialog.close();
  }
}

$('songs').onclick = () => openSongbook();
songDialog.onclose = () => {
  if (songDialog.open) {
    return;
  }
  if (onWebsite && readSongLink(location.hash, songbook)) {
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (playback?.mode === 'songChord') {
    stop();
  }
};
$('songSearch').oninput = $('songFilter').onchange = () => filterSongs();
songTempo.oninvalid = () => songTempo.setCustomValidity(tr('Enter a tempo from 30 to 240 BPM.'));
songTempo.oninput = () => {
  songTempo.setCustomValidity('');
  syncSongLink();
};
songPart.onchange = showSongPart;
$('saveFirst').onclick = () => $('saveLoop').click();
$('loadSong').onclick = () => loadSong(false);
$('playSong').onclick = () => loadSong(true);
new ResizeObserver(centreSong).observe($('songList'));
window.addEventListener('hashchange', followSongLink);
window.addEventListener('DOMContentLoaded', followSongLink);
