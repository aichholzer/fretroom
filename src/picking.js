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
