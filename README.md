# Fretroom

A six-string guitar chord finder, scale explorer, and practice looper. [Open Fretroom online](https://fretroom.randombits.cc/) or download [Fretroom.html](https://github.com/aichholzer/fretroom/releases/latest/download/Fretroom.html) for offline use. In a checkout, open [index.html](index.html). The page includes the sound engine, typeface, icons, and fretboard texture.

## Play

- **Find a chord.** Enter a symbol such as `Am7`, `B♭maj9`, or `D/F#`. Select a voicing to move it along the neck. Clear the fretboard to identify a shape by ear or by hand. Tap a string name for an open string and tap the same note again to mute it.
- **Explore a scale.** Select Scales, choose a key and scale, then try the triads, sevenths, or full chord list. Aqua notes belong to both the chord and scale. Choose a fret range to play a complete octave there.
- **Build a progression.** Add the current chord or use the plus beside a scale chord. Drag a step or use its arrows to reorder it. Set a length per chord, or set all steps together. One bar follows the selected time signature. Fixed counts use its denominator, with tempo measured in quarter notes per minute.
- **Practise.** Pick one voicing per step, including repeated chords. Choose Strum or Arpeggio, set the tempo, and play the loop. Practice shows just the selected diagrams, with the current chord highlighted.

## Play along with a song

[Open Songs online](https://fretroom.randombits.cc/#songs) or [browse the catalogue on GitHub](songs/README.md). Choose any title or section to start in Fretroom. Set the tempo, tap a diagram to hear a chord, and use **Copy link** to share that song, section, and tempo.

- [The Wild Rover](https://fretroom.randombits.cc/#songs/the-wild-rover) uses G, C, and D. Try the [chorus at 90 BPM](https://fretroom.randombits.cc/#songs/the-wild-rover?part=Chorus&bpm=90).
- [Hallelujah](https://fretroom.randombits.cc/#songs/hallelujah) pairs an original 6/8 chord drill with links to Leonard Cohen’s official audio and the licensed Musicnotes chart. The drill works offline. The full recording and chart open on their own sites.

### Practice controls

- **Play along** opens Practice. A one-bar count-in leads into the loop. The section, bar, and active chord follow playback.
- **Load song** opens the same loop in the progression editor. Change the voicings, durations, or picking patterns, then save a personal copy.

Both actions replace the progression in the editor. **Save it first** keeps the current work. The built-in songs stay unchanged. See [song sources](SONGS.md) for the historical tunes behind the arrangements.

## Mix strums and picking

1. Choose **Strum** or **Arpeggio** as the progression default. For arpeggios, choose **Up and down**, **Ascending**, **Descending**, or **Travis picking**. The presets follow each voicing and skip muted strings.
2. Use the selector under a chord to give just that step a strum, a preset, or a custom order. A repeated chord can have a different pattern each time. Choose **Default** to follow the progression controls again.
3. Choose **Custom** or click the pencil to edit a single step. Tap the strings in order, including repeats. String 6 is the thickest. Tap a numbered pick to remove it. Click **Preview**, then **Apply order**.

Try C, G, Am, C. Strum the first C, use Travis picking for G, pick Am from low to high, and use **5 3 4 2 5 1 4 2** for the final C. Practice shows the technique for each step in a mixed progression.

The loop strums once per written beat and picks one string per eighth note. The picking pattern repeats until the chord changes, then starts again. A muted string in a custom order leaves a gap. **Edit arpeggio order** sets the pattern for steps using the progression default. Save to keep the defaults and individual choices.

## Reuse a picking pattern

1. Open **Edit arpeggio order** or use the pencil on a chord. Tap the strings, enter a pattern name, and choose **Save pattern**. Use **Apply order** to assign it to the chord or progression you’re editing.
2. In another progression, look for **Saved patterns** in the default picking menu or the selector under a chord. You can also load a pattern inside the editor and preview it with different voicings.
3. To make a variation, change the order and save it under a new name. Replacing or deleting a library pattern leaves existing chords and saved progressions intact.

The library lives in this browser. Progression files include a copy of each assigned pattern. To add one to another browser’s library, open the progression file, edit the pattern, and choose **Save pattern**.

## Keep your progressions

Save and Load use local browser storage. The online and downloaded copies have separate libraries. Use **Save to file** to back up your progressions before switching copies, moving the HTML file, or changing browsers. In the new copy, choose **Load → Open a file** and save your progressions.

## Develop

Edit the template, styles, scripts, and assets in [src](src). Each entry in [songs](songs/) has one JSON file. The filename gives it a stable link. Node.js 22 or newer can rebuild the standalone page and run the tests. There are no packages to install.

```sh
node build.mjs
node build.mjs --check
node --test
```

Commit the regenerated `index.html` and `songs/README.md` with source changes. The hosted app and release download use the same HTML file.

## Licence

The application uses the [MIT licence](LICENSE). [Hanken Grotesk](src/assets/Hanken-Grotesk-LICENSE.txt) and [Lucide icons](src/assets/Lucide-LICENSE.txt) retain their own licences.

✌🏼
