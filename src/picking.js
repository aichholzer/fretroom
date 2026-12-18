const maxPicks = 256;

function validPicking(value, step = false) {
  if (
    !value ||
    !Array.isArray(value.order) ||
    value.order.length > maxPicks ||
    !value.order.every((n) => Number.isInteger(n) && n >= 1 && n <= 6)
  ) {
    return false;
  }
  if (
    value.name !== undefined &&
    (value.style !== 'custom' || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 64)
  ) {
    return false;
  }
  if (value.style === 'custom') {
    return value.order.length > 0;
  }
  return (step && value.style === 'strum') || ['bounce', 'up', 'down', 'travis'].includes(value.style);
}

function copyPicking(mode) {
  if (!mode) {
    return null;
  }
  return { style: mode.style, order: [...mode.order], ...(mode.name ? { name: mode.name } : {}) };
}

function samePicking(a, b) {
  return a?.style === b?.style && a?.name === b?.name && (a?.style !== 'custom' || a.order.join() === b.order.join());
}

function commonPicking(steps, fallback) {
  const first = steps[0]?.picking ?? fallback;
  return steps.every((step) => samePicking(first, step.picking ?? fallback)) ? first : null;
}

function pickingOrder(shape, tuning, style = 'bounce', order = []) {
  if (style === 'custom') {
    return order.slice();
  }

  // Guitar strings run from 6 to 1. Retuning or fretting can change their pitch order.
  const strings = shape.flatMap((fret, index) => (fret < 0 ? [] : [6 - index]));
  const pitch = (string) => tuning[6 - string] + shape[6 - string];
  strings.sort((a, b) => pitch(a) - pitch(b));

  switch (style) {
    case 'up':
      return strings;
    case 'down':
      return strings.reverse();
    case 'travis': {
      if (!strings.length) {
        return [];
      }
      const bass = strings[0];
      // Use the fourth string for the alternating thumb when it leaves a treble voice.
      const alternate = strings.length > 3 && strings[2] === 4 ? 4 : strings.length > 2 ? strings[1] : bass;
      const treble = strings.slice(strings.indexOf(alternate) + 1).slice(-3);
      const [low = bass, middle = low, high = low] = treble;
      return [bass, low, alternate, middle, bass, high, alternate, middle];
    }
    default:
      return strings.concat(strings.slice(1, -1).reverse());
  }
}
