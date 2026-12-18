const stage = $('stage');
const chart = $('chart');

function highlightCard(index, fraction = 0) {
  if (!stage.open) {
    return;
  }
  const card = chart.children[index];
  const last = chart.querySelector('[aria-current]');
  if (last !== card) {
    last?.removeAttribute('aria-current');
    if (!card) {
      return;
    }
    card.setAttribute('aria-current', 'step');
    // Keep the next change in sight as well as the current chord.
    const next = card.nextElementSibling || card;
    const right = next.offsetLeft + next.offsetWidth;
    if (index === 0 || card.offsetLeft < chart.scrollLeft || right > chart.scrollLeft + chart.clientWidth) {
      const centre = card.offsetLeft - (chart.clientWidth - card.offsetWidth) / 2;
      chart.scrollLeft = index === 0 ? 0 : Math.min(card.offsetLeft, Math.max(centre, right - chart.clientWidth));
    }
  }
  if (card) {
    card.style.setProperty('--fraction', fraction);
  }
}

function showSection(index, beat) {
  const { section, offset } = arrangement.locate(index);
  const cue = $('sectionCue');
  if (!section.name) {
    cue.textContent = '';
    return;
  }
  // Derive the current bar from the edited durations, including half-bar changes.
  let total = 0;
  for (const [i, step] of section.steps.entries()) {
    const duration = stepLength(step);
    total += duration;
    if (i < offset) {
      beat += duration;
    }
  }
  cue.textContent =
    section.name + ' · ' + tr('Bar {0} of {1}', 1 + Math.floor(beat / barLength()), Math.ceil(total / barLength()));
}

function openStage() {
  if (!progression.length || !progression.every((entry) => updateStepVoicings(entry))) {
    return;
  }
  stop();
  error('');
  $('stageTitle').textContent = songName || tr('Practice');
  const common = commonPicking(progression, defaultPicking());
  const label = common ? common.name || pickingLabel(common.style) : tr('Mixed');
  $('stageInfo').textContent = `${tempo} BPM · ${$('meter').value} · ${label}`;
  $('stageInfo').title = label;
  chart.replaceChildren(
    ...progression.map((entry, index) => {
      const chordName = pretty(entry.chord.symbol);
      const frets = entry.shapes[entry.voice];
      const beats = stepLength(entry);
      const card = document.createElement('li');
      card.className = 'chart-card';
      card.innerHTML = `<div class="chart-meta"><span>${index + 1}</span><span></span></div>
      <strong></strong>${diagram(frets, entry.chord)}<div class="chart-frets">${fingering(frets)}</div>`;
      card.querySelector('.chart-meta span:last-child').textContent = beatCount(beats);
      const title = card.querySelector('strong');
      title.textContent = chordName;
      if (!common) {
        const technique = document.createElement('span');
        technique.className = 'chart-technique';
        const mode = effectivePicking(entry);
        technique.textContent = mode.name || pickingLabel(mode.style);
        if (mode.style === 'custom') {
          technique.title = [mode.name, mode.order.join(' ')].filter(Boolean).join(' · ');
        }
        title.after(technique);
      }
      title.style.setProperty('--symbol-size', Math.min(21, 143 / chordName.length) + 'cqi');
      return card;
    })
  );
  stage.showModal();
  chart.scrollLeft = 0;
  const active = $('steps').querySelector('[aria-current]');
  if (active) {
    const index = [...$('steps').children].indexOf(active);
    const fraction = Number(active.style.getPropertyValue('--fraction'));
    highlightCard(index, fraction);
    showSection(index, Math.round(fraction * stepLength(progression[index])) - 1);
  }
}

$('openStage').onclick = $('rowStage').onclick = openStage;
$('stageLoop').onclick = () => {
  if (backing) {
    stopLoop();
  } else {
    playLoop();
  }
};
stage.onkeydown = (e) => {
  if (e.code === 'Space' && !e.target.closest('#stageAmp, [data-unplug]')) {
    e.preventDefault();
    if (!e.repeat) {
      $('stageLoop').click();
    }
  }
};
stage.onclose = () => {
  if (stage.open) {
    return;
  }
  chart.replaceChildren();
  $('sectionCue').textContent = '';
  if (!scale) {
    showShape();
  }
};
new ResizeObserver(() => {
  if (stage.open) {
    chart.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}).observe(chart);
