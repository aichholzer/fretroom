# Fretroom

A six-string guitar chord finder, scale explorer, and practice looper. Download [Fretroom.html](https://github.com/aichholzer/fretroom/releases/latest/download/Fretroom.html) and open it in a browser. In a checkout, open [index.html](index.html). The page includes the sound engine, typeface, icons, and fretboard texture. It works offline.

## Play

- **Find a chord.** Enter a symbol such as `Am7`, `B♭maj9`, or `D/F#`. Select a voicing to move it along the neck. Clear the fretboard to identify a shape by ear or by hand. Tap a string name for an open string and tap the same note again to mute it.
- **Explore a scale.** Select Scales, choose a key and scale, then try the triads, sevenths, or full chord list. Aqua notes belong to both the chord and scale. Choose a fret range to play a complete octave there.
- **Build a progression.** Add the current chord or use the plus beside a scale chord. Drag a step or use its arrows to reorder it. Set a length per chord, or set all steps together. One bar follows the selected time signature. Fixed counts use its denominator, with tempo measured in quarter notes per minute.
- **Practise.** Pick one voicing per step, including repeated chords. Choose Strum or Arpeggio, set the tempo, and play the loop. Practice shows just the selected diagrams, with the current chord highlighted.

## Fingerpicking

1. Select **Arpeggio** in the progression controls. Choose **Up and down**, **Ascending**, **Descending**, or **Travis picking**. The presets follow each voicing and skip muted strings.
2. Select **Custom** for a new order, or **Edit arpeggio order** to adapt the current one. Tap the strings in order. String 6 is the thickest. Tap a string as many times as you want it picked.
3. Try **5 3 4 2 5 1 4 2** on an open C chord. Tap a numbered pick to remove it. Use **Preview on** to check each chord, then **Apply order** to use those string numbers throughout the progression.

Each pick takes an eighth note. The pattern repeats until the chord changes, then starts again. A muted string in a custom pattern takes up its time slot without sounding. Save the progression to keep the style and custom order.

## Keep your progressions

Save and Load use local browser storage. Use **Save to file** to keep a JSON backup. If you move the HTML file or switch browsers, open your previous copy, export your progressions, then use **Load → Open a file** and save them in the new copy.

## Develop

Edit the template, styles, scripts, and assets in [src](src). Node.js 22 or newer can rebuild the standalone page and run the tests. There are no packages to install.

```sh
node build.mjs
node build.mjs --check
node --test
```

Commit the regenerated `index.html` with source changes.

## Licence

The application uses the [MIT licence](LICENSE). [Hanken Grotesk](src/assets/Hanken-Grotesk-LICENSE.txt) and [Lucide icons](src/assets/Lucide-LICENSE.txt) retain their own licences.

✌🏼
