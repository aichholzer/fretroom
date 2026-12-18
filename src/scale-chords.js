const triads = ['', 'm', 'dim', 'aug'];
const sevenths = ['maj7', 'm7', '7', 'm7b5', 'dim7', 'mMaj7', 'maj7#5', '7#5', '7b5', 'maj7b5', 'dimMaj7'];
const chordTypes = [
  ...new Set([...triads, ...sevenths, 'sus2', 'sus4', '6', 'm6', 'add9', 'madd9', ...Object.keys(qualities)])
];

function scaleChords(tones) {
  const scaleMask = bits(tones.map((t) => t.key));
  const byThirds = tones.length === 7 && tones.every((t, i) => degreeNumber(t.degree) === i + 1);
  return tones.map((tone, index) => {
    const members = chordTypes.map((q) => chord(tone.name, q)).filter((c) => (c.mask & ~scaleMask) === 0);
    // In seven-note keys, stack thirds from each degree. Other collections can have several matches per root.
    function harmonise(types, size) {
      const stacked = bits(Array.from({ length: size }, (_, n) => tones[(index + 2 * n) % tones.length].key));
      return members.filter((c) => types.includes(c.suffix) && (!byThirds || c.mask === stacked));
    }
    return { root: tone.name, triads: harmonise(triads, 3), sevenths: harmonise(sevenths, 4), all: members };
  });
}

let chordTab = 'triads';
function buildScaleChords(selectedRoot = '') {
  const groups = scaleChords(scale.tones);
  const tabs = [...$('chordTabs').children];
  const available = tabs.filter((button) => {
    const count = groups.reduce((sum, g) => sum + g[button.dataset.tab].length, 0);
    if (button.dataset.tab === 'all') {
      $('chordCount').textContent = count;
    }
    button.disabled = count === 0;
    return count > 0;
  });
  if (!available.some((b) => b.dataset.tab === chordTab)) {
    chordTab = available[0]?.dataset.tab || 'triads';
  }
  const panel = $('scaleChords');
  const filter = $('chordFilter');
  filter.replaceChildren(new Option(tr('All roots'), ''));
  for (const group of groups) {
    if (group.all.length) {
      filter.add(new Option(pretty(group.root) + ' (' + group.all.length + ')', group.root));
    }
  }
  filter.value = selectedRoot;
  filter.onchange = showList;
  function showList() {
    panel.replaceChildren();
    for (const tab of tabs) {
      setPressed(tab, tab.dataset.tab === chordTab);
    }
    const all = chordTab === 'all';
    $('chordPicker').classList.toggle('expanded', all);
    panel.classList.toggle('long-list', !all && groups.flatMap((g) => g[chordTab]).length > 7);
    panel.classList.toggle('sevenths', chordTab === 'sevenths');
    $('filterWrap').hidden = !all || filter.length <= 2;
    if (!available.length) {
      panel.textContent = tr('No matching chords. Try adding another scale note.');
      return;
    }
    for (const group of groups) {
      const entries = group[chordTab];
      if (!entries.length || (all && filter.value && filter.value !== group.root)) {
        continue;
      }
      let row = panel;
      if (all) {
        row = document.createElement('div');
        row.className = 'chord-row';
        const label = document.createElement('strong');
        label.textContent = pretty(group.root);
        row.append(label);
        panel.append(row);
      }
      for (const c of entries) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'chord-option';
        button.dataset.symbol = c.symbol;
        button.dataset.kindId = c.base + '-' + c.suffix;
        setPressed(button, false);
        const numeral = degreeName(c, scale.tones);
        if (numeral && !all) {
          const degree = document.createElement('span');
          degree.textContent = pretty(numeral);
          degree.setAttribute('aria-hidden', 'true');
          button.append(degree);
        }
        button.append(pretty(c.symbol));
        button.title = tr('Play {0}', chordLabel(c)) + ' · ' + c.tones.map((t) => pretty(t.name)).join(' ');
        button.setAttribute('aria-label', tr('Play {0}', pretty(c.symbol)));
        button.onclick = () => {
          if (lookup(c, true)) {
            document.querySelector('.instrument').scrollIntoView({ block: 'nearest' });
            play('together');
          }
        };
        const slot = document.createElement('div');
        slot.className = 'chord-slot';
        const add = document.createElement('button');
        add.className = 'add-step';
        add.setAttribute('aria-label', tr('Add {0} to progression', pretty(c.symbol)));
        add.title = add.getAttribute('aria-label');
        add.innerHTML = icon('Plus');
        add.onclick = () => addStep(c);
        slot.append(button, add);
        row.append(slot);
      }
    }
    panel.scrollTop = 0;
    selectChordButton();
  }
  for (const tab of tabs) {
    tab.onclick = () => {
      chordTab = tab.dataset.tab;
      filter.value = '';
      showList();
    };
  }
  showList();
}

function selectChordButton() {
  const panel = $('scaleChords');
  const previous = panel.querySelector('[aria-pressed="true"]');
  if (previous) {
    setPressed(previous, false);
  }
  if (current && current.base === pitch(current.root)) {
    const selected = panel.querySelector(`[data-kind-id="${current.base}-${current.suffix}"]`);
    if (selected) {
      setPressed(selected, true);
    }
  }
}
