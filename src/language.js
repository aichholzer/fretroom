let language = 'en';

function tr(key, ...args) {
  const text = messages[key]?.[language] ?? key;
  return args.length ? text.replace(/\{(\d+)\}/g, (_, i) => args[i]) : text;
}

const beatCount = (n) => (n === 1 ? tr('1 beat') : tr('{0} beats', n));
const barCount = (n) => (n === 1 ? tr('1 bar') : tr('{0} bars', n));
const chordCount = (n) => (n === 1 ? tr('1 chord') : tr('{0} chords', n));

function chordLabel({ root, quality, alterations, bass }) {
  const name = tr(quality);
  const separator = language === 'de' && /^\p{Lu}/u.test(name) ? '-' : ' ';
  const label = pretty(root) + separator + name + pretty(alterations);
  return bass ? tr('{0} over {1}', label, pretty(bass)) : label;
}

function scaleType(type) {
  return type === 'Custom' && language !== 'en' ? tr('Custom scale') : tr(type);
}

function scaleLabel(root, type) {
  const name = type === 'Custom' ? tr('Custom scale') : tr(type);
  if (language === 'de') {
    return pretty(root) + (name.includes(' ') ? ' ' : '-') + name;
  }
  return pretty(root) + ' ' + name.toLowerCase();
}

const searchText = (text) =>
  text
    .normalize('NFD')
    .replace(/[\p{M}\s,\-]/gu, '')
    .toLowerCase()
    .replaceAll('♯', '#')
    .replaceAll('♭', 'b');

// Only the search field accepts translated names. Files and links always use chord symbols.
function chordQuery(input) {
  let value = input.trim();
  if (!value) {
    return value;
  }
  if (['es', 'fr', 'it', 'pt'].includes(language)) {
    const names = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
    value = value
      .replace(/(^|\/)\s*(d[oó]|r[eé]|mi|f[aá]|sol|l[aá]|si)/gi, (_, prefix, name) => prefix + names[searchText(name)])
      .replace(/\s*(sostenido|sustenido|diesis|dièse|diese)\b/gi, '#')
      .replace(/\s*(bemolle|bémol|bemol)\b/gi, 'b');
  } else if (language === 'de') {
    value = value.replace(/(^|\/)H/gi, '$1B');
  }
  const [join, end] = tr('{0} over {1}', '', '|').split('|');
  const split = value.lastIndexOf(join);
  if (split > 0 && value.endsWith(end)) {
    const bass = value.slice(split + join.length, value.length - end.length);
    if (/^[A-G][#♯b♭]?$/i.test(bass)) {
      value = value.slice(0, split) + '/' + bass;
    }
  }
  const parts = value.match(/^([A-G][#♯b♭]?)(.*?)(\/[A-G][#♯b♭]?)?$/i);
  if (!parts || !parts[2].trim()) {
    return value;
  }
  const query = searchText(parts[2]);
  for (const [suffix, [quality]] of Object.entries(qualities)) {
    const name = searchText(tr(quality));
    if (
      query === name ||
      (language === 'es' && 'con' + query === name) ||
      (language === 'pt' && 'com' + query === name)
    ) {
      return parts[1] + suffix + (parts[3] || '');
    }
  }
  return value;
}

// Bind the initial markup once, before the editor adds user names or replaces controls.
function pageLabels() {
  const labels = [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    if (node.parentElement.tagName === 'SCRIPT') {
      continue;
    }
    const original = node.data;
    const key = original.trim();
    if (Object.hasOwn(messages, key)) {
      labels.push(() => {
        node.data = original.replace(key, () => tr(key));
      });
    }
  }
  for (const attribute of ['aria-label', 'title', 'placeholder', 'content', 'value']) {
    const selector = attribute === 'value' ? 'datalist option' : '[' + attribute + ']';
    for (const node of document.querySelectorAll(selector)) {
      const key = node.getAttribute(attribute);
      if (Object.hasOwn(messages, key)) {
        labels.push(() => node.setAttribute(attribute, tr(key)));
      }
    }
  }
  const title = document.title;
  return () => {
    for (const localise of labels) {
      localise();
    }
    document.title = tr(title);
    $('release').setAttribute('aria-label', tr('Fretroom v{0} release notes', $('release').textContent.slice(1)));
  };
}

function initialiseLanguage() {
  const languagePicker = $('language');
  const languageKey = 'fretroom.language';
  const translatePage = pageLabels();

  function setLanguage(code) {
    languagePicker.value = code;
    if (!languagePicker.value) {
      languagePicker.value = 'en';
    }
    language = languagePicker.value;
    document.documentElement.lang = languagePicker.selectedOptions[0].lang;
    $('languageCode').textContent = language.toUpperCase();
    translatePage();
  }

  try {
    language = localStorage.getItem(languageKey) || 'en';
  } catch {
    // The standalone file may have no storage access.
  }
  setLanguage(language);
  languagePicker.onchange = () => {
    setLanguage(languagePicker.value);
    try {
      localStorage.setItem(languageKey, language);
    } catch {
      // The selection still applies to this tab.
    }
    refreshLanguage();
  };
}
