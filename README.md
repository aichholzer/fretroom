<p align="center">
  <a href="header.png"><img src="header.png" width="520" alt="Fretroom showing Cadd9 on the fretboard and a loop of Cadd9, G, and D at 90 BPM with a choice of voicings for each chord"></a>
</p>

# Fretroom

[Open Fretroom](https://fretroom.randombits.cc/) · [Play a song](https://fretroom.randombits.cc/#songs) · [Download Fretroom.html](https://github.com/aichholzer/fretroom/releases/latest/download/Fretroom.html)

Fretroom is a six-string guitar practice app. Look up a chord, find its notes in a scale, loop a progression, or [arrange a song](#arrange-a-song).

[Version 1.11.0](CHANGELOG.md) includes neural amp captures, the pedalboard, cabinet recordings, chord wheel, Songwriter, all seven languages, diagrams, and all 22 catalogue entries in one HTML file. Open [index.html](index.html) in a browser to practise offline.

The fretboard sits directly below the current chord, with the progression editor underneath. On screens wider than 1280 pixels, compare voicings alongside the editor. At 1280 pixels and below, scroll down to **Voicings** or use the shortcut in a progression.

## Choose a language

Select the language code beside **?** to switch between English, Spanish, German, Italian, French, Portuguese, and Dutch. Fretroom starts in English and remembers the selection when browser storage is available. You can change language while a loop plays.

Search by symbol or by name in the selected language. For example, try `La menor` in Spanish, `D-Dur` in German, or `Ré bémol mineur` in French. Chord symbols and fretboard labels use A to G in every language, with B natural written as B.

## Try the loop in the screenshot

1. In standard tuning, search for `Cadd9` and choose **Add Cadd9**. Repeat for `G` and `D`.
2. Set **90 BPM**, **4/4**, and **Set all** to **1 bar**.
3. Open **Voicings**. Keep the first Cadd9 shape. In the G and D rows, tap the third diagram to hear each chord around fret 10.
4. Choose **Arpeggio**, then **Custom** under Cadd9. Tap strings `5 4 4 3 1 2 2 3`, starting on the A string. Choose **Preview**, then **Apply order**.
5. Open **Practice** and press **Space**. Follow the highlighted diagram as the loop repeats.

## Try the amp and pedals

Open **Amp** beside **Arpeggiate** or in **Practice**. Choose **Play riff** and use the arrows beside the tone name to audition all 15 presets. The same two bars loop at 120 BPM in standard tuning. An E minor pentatonic run connects E5 to G5, A5, and Em. Closing the panel stops the riff. Your progression and tuning stay intact.

Try **Clean wah**, **Crunch flanger**, and **Seattle grunge** back to back. Switch to **Arena lead** or **Ambient guitar** with headphones to hear the repeats alternate between your ears. **Bypass** compares your tone with the original guitar.

Choose **Direct** to skip the amp, or pick Clean, Crunch, High gain, Jazz, Tweed, Chime, British stack, Modern metal, or Bass amp. Set the gain and three-band EQ. **Matched** pairs each amp with a cabinet. Try a 1×12, 2×12, 4×10, 4×12, or 8×10, or select **Off** to hear the amp alone.

Tap a pedal name to switch it on or off. Drag the slider to set the amount. The number beside each group shows how many pedals are on. All four groups play together.

| Default signal order | Pedals |
| --- | --- |
| Dynamics | Noise gate, compressor, auto-wah, octave up |
| Drive | Boost, overdrive, grunge, fuzz |
| Amp and cabinet | Gain, bass, mids, treble |
| Modulation | Classic chorus, flanger, phaser, tremolo. Each has its own rate in Hz. |
| Ambience | Slapback, stereo delay with adjustable time and feedback, room reverb, hall reverb |

Choose **Save tone** and enter a name to keep a sound under **My tones** in this browser. Use **Replace** to update an existing name. **Reset tone** discards edits and restores the selected preset. Presets leave the playback level, live input, and monitoring settings alone. **Playback** sets Fretroom’s guitar volume. The count-in stays dry.

### Play through a neural capture

Open **Amp → Neural → Play riff**. Switch between the Supro 1970RK clean, Marshall JVM crunch, and Mesa Dual Rectifier heavy captures. For a cabinet comparison, switch from **Ampete One · Lead** to **Ampete One · Lead + V30**. The second recording already includes the speaker. Fretroom automatically skips its separate cabinet and microphone filter.

Each capture represents the amp at a particular setting. **Input trim** changes how hard you drive it, from −18 dB to +18 dB around the calibrated level. Start at 0 dB. Bass, mids, and treble adjust the signal after the neural model. Set all three to 50% for neutral EQ. Choose **Modelled** to return to the original amp voices.

**Load NAM** opens a local `.nam` file up to 2 MB. Fretroom supports the 48 kHz NAM 0.7 A2-Lite WaveNet layout used by the [bundled models](src/assets/neural/SOURCES.md), including that submodel inside a compatible multi-size capture. Other layouts such as A2-Full alone, older WaveNets, and LSTM are unsupported. An incompatible file leaves the current sound unchanged.

Check **Includes cabinet and mic** for a complete rig. When the file does not identify the signal path, the box starts checked. Clear it for an amp alone and choose a cabinet. **Save tone** stores the selected weights, calibration, and settings locally. The source file stays on this device.

The Rust engine runs each capture at 48 kHz. It converts other device rates during playback. For the closest match to the reference render, use a 48 kHz audio interface.

### Wire the pedalboard

Open **Amp**, select **British rock**, and choose **Play riff**. Open **Pedalboard** and follow the arrows from Input to Output. The guitar runs through each row in turn. A lit footswitch means the pedal is on.

1. Select a pedal and adjust its amount with the slider below the board. Tap its metal footswitch to toggle it. The amp and cabinet move as one unit. Its footswitch opens **Amp controls**.
2. Drag a pedal by its body. Both cables follow it. Release at the yellow mark to change the order. Try moving Boost from before the amp to after it.
3. To patch directly, drag from an output jack to a highlighted input, or tap the two jacks in turn. Fretroom connects the pair and closes the gap in the old chain. Press Esc to cancel a move.
4. Choose **Parallel**. The white cable feeds the split. Orange follows path A and aqua follows path B. Both feed the mixer and the white return cable. Drag pedals between paths or into the shared sections before the split and after the mix.
5. Tap **A** or **B** to hear that path alone. Tap it again for an equal mix, or drag the blend slider. An empty path passes the signal from the split straight to the mixer.

With a pedal focused, use ← and → to change its order and ↑ and ↓ to change paths. The arrows and path selector below the board offer the same moves. **Series** plays the shared input, A, B, and the shared return in sequence. **Reset order** restores the original routing and keeps the sound controls. **Save tone** stores the order, paths, and blend in this browser. Older tones open in the original series order.

Rewiring during playback crossfades into a fresh chain over 12 ms. Previous echoes and reverb fade out with the old route. Adjusting the blend alone keeps both paths running.

### Compare cabinet recordings

Open **Amp**, choose **British rock**, and press **Play riff**. Under **Cabinet**, pick a model from **Measured cabinets**. The arrows beside the microphone setting switch between recordings while the riff loops.

| Cabinet | What to compare |
| --- | --- |
| Mesa 2×12 | Ten Sennheiser MD421 positions on a Celestion Vintage 30. Try the dust cap at the grille, then the cap edge at 25 mm and 30° off axis. |
| Marshall 1960AX 4×12 | Shure SM57 and Sennheiser e606 captures of the upper and lower left Greenback G12M speakers. |
| Behringer BG412S 4×12 | Compare a Vintage 30, DV-77, and Rockdriver Junior with the SM57. Switch to the e606 on the Rockdriver Junior. |

Each impulse response (IR) combines the speaker, cabinet, and microphone in one filter. It replaces the modelled cabinet after the amp EQ and before the modulation pedals. Select **Matched** to return to the amp’s usual cabinet. **Off** removes the cabinet and keeps the amp and effects.

**Load IR** accepts a mono or stereo WAV file up to 4 MB. Fretroom mixes stereo channels to mono, trims leading silence, and uses up to 64 ms of the response. It fades the tail and matches the level across the guitar range. The filter uses up to 8,192 samples at the device rate. **Save tone** stores the prepared response locally with the settings. The original WAV stays on your device.

### Play through an audio interface

1. Plug in headphones and turn down the volume. Disable direct monitoring on the interface if you hear a second copy of the guitar.
2. In **Amp**, choose **Connect input** and allow microphone access. Select the interface or microphone and the channel your guitar uses. Check the meter as you play.
3. Choose **Start monitoring** and raise **Monitor level** gradually. **Keep Fretroom playback dry** lets you play through the effects over an unprocessed loop.
4. Close the panel to keep playing. **Disconnect** releases the input. Closing the panel with monitoring off also releases it.

Fretroom processes audio locally and makes no recording. Monitoring starts off each time you connect or change channels. The amp uses WebAssembly and AudioWorklet. If a browser restricts audio access in a downloaded copy, use HTTPS or localhost.

## Learn a song

[Browse the catalogue on GitHub](songs/README.md) or open **Songs** in the app. Search by title or composer, filter by style, or choose **2 or 3 chords**. The catalogue has 21 simplified accompaniments and one chord study, with 43 sections to practise in standard tuning.

- [The Wild Rover](https://fretroom.randombits.cc/#songs/the-wild-rover) uses G, C, and D in 3/4. Try the [chorus at 90 BPM](https://fretroom.randombits.cc/#songs/the-wild-rover?part=Chorus&bpm=90).
- [Hallelujah](https://fretroom.randombits.cc/#songs/hallelujah) includes an original eight-bar drill in 6/8. **Official audio** opens Leonard Cohen’s recording on YouTube. **Chord chart** opens the licensed, paid Musicnotes edition. Both links need an internet connection.

Choose a section or the full loop, adjust the tempo, and tap a chord to hear it. **Play along** opens Practice with a one-bar count-in. The section, bar number, and highlighted chord follow playback. **Load song** opens an editable copy. For a chord study, use **Play drill** or **Load drill**.

Both actions replace the work in the editor. Choose **Save it first** to keep the current work. **Copy link** shares the catalogue entry, section, and tempo. To share personal edits, export the song as a file.

## Find or identify a chord

Search by name or symbol. Try `F sharp minor seventh`, `B♭maj9`, `G7(b9,#11)`, or `D/F#`. Fretroom recognises 69 chord qualities plus alterations. Compare up to six voicings, switch between **Notes** and **Intervals**, then choose **Play chord** or **Arpeggiate**.

To identify a shape, choose **Clear** and tap a fret on each string. Tap the same fret again to mute it. Tap a string name to play it open or mute it. The thinnest string runs across the top of the fretboard. Diagrams read from string 6 to string 1, left to right. A `0` means open and an `x` means muted.

The tuning menu offers 11 presets, including Drop D, DADGAD, and open tunings. **Custom tuning** sets each string independently from E1 to E5. After a tuning change, Fretroom finds new voicings for a searched chord. For a shape entered by hand, it keeps the frets and identifies the new chord.

## Explore a scale

Open **Scales** and choose a root and one of 21 scales, or build a **Custom** scale from intervals. Searching for a chord also selects a scale on its root. For example, searching for `F` selects F major. Pick chords from the scale list to keep that key and scale fixed.

- **Triads** and **Sevenths** follow the scale degrees. **All** includes every matching chord in the library, with a filter by root. Tap a chord to see and hear it, or use **+** to add it to the progression.
- **Show chord** highlights shared notes in aqua. Rings mark the selected fingering. The fretboard also lists any chord tones outside the scale.
- Under **Scale positions**, choose a fret range on the 24-fret neck. **Play scale** ascends one octave there and highlights only the note being picked. Tap individual notes to practise over a running loop. **Edit** stops the loop and lets you change the fingering.

## Build a progression

The same editor works in chord and scale views. Add a chord more than once to give each occurrence a different shape, duration, or picking pattern.

| Control | What it does |
| --- | --- |
| Chord name | Tap to hear the step. Drag it or use its arrows to reorder it. |
| Duration | Set 1 to 64 beats per step, or use **Set all**. **1 bar** follows the time signature. Fixed beat counts stay the same when the metre changes. |
| Tempo and metre | Choose 30 to 240 BPM and one of 24 time signatures. BPM counts quarter notes. In 6/8, six eighth notes fill a bar. |
| Voicings | Choose **Progression** for one row per step or **Current chord** to compare a single chord’s shapes. |
| Play loop | Adjust tempo, voicings, and picking during playback. Practise a scale over the backing. |
| Practice | See the selected shapes side by side. The highlight follows the current chord. A progress bar shows when to change. |

## Try a change on the chord wheel

Open **Chord wheel** beside **Scales**. Tap a major chord on the outer ring or its relative minor on the inner ring. Tap the centre to hear it again. **Before** and **After** play suggestions in context. Tap a playing suggestion again to stop.

1. Start with an empty progression. Choose **C** on the wheel, then **Add C**. Under **After C**, tap **+** beside **Dm**.
2. Select the numbered **C** at the top. Compare **Direct** with **C → C♯°7 → Dm** and **C → A7 → Dm**. Listen for the bass rising from C through C♯ to D.
3. Tap **+** beside the change you like. The passing chord adds one beat. Both original chords keep their duration, voicing, and picking pattern.

In **Songwriter**, tick a chord before opening the wheel or choose its numbered position in the open section. With two adjacent chords ticked, the wheel starts on the first. The next chord is the destination. At the end of a section, choose a destination to preview. Only the chord beside **+** is inserted.

Tapping either ring returns to exploring chords. In this mode **+** appends one chord to the open section or progression.

## Arrange a song

1. Choose **Songwriter**. Start with an empty **Intro** or use the current progression as the first section. Type a name in the pencil field or choose a suggestion.
2. Select **Add section** to insert a section after the open one. To divide an existing progression, tick the last chord of the first part and choose **Split after**.
3. Tap a section to edit it. **Add** and the scale chord buttons put chords there. **All in section** sets the duration of each chord in that section. Use the arrows beside the section name to move it left or right.
4. Choose **Play loop** or **Practice** to hear the song in order. Practice counts bars from the start of each section. Empty sections take no time.

### Repeat a phrase or a chorus

- Tick one or more chords and choose **Copy**. Open the destination section, then **Paste** to append them. To insert them after a particular chord, tick that chord before pasting.
- With no chords ticked, choose **Copy section**. Select the section the repeat should follow and choose **Paste section**. A second chorus can keep the same name.
- Each copy keeps its voicing, duration, and picking choice. Change the ending of a repeat independently. The clipboard works within this tab, including between songs.

Choose **Songwriter** again to see every chord in order. **Set all** now applies to the whole song. Section names and boundaries stay intact. Once the song has a chord, **Save** keeps the whole arrangement, including empty sections.

## Mix strumming and fingerpicking

Choose **Strum** or **Arpeggio** for the whole progression. The selector beneath each chord can override that choice. Select **Default** to follow the progression again.

Strums sound once per written beat. Arpeggios pick one string per eighth note and restart at each step. **Ascending**, **Descending**, and **Up and down** follow pitch. **Travis picking** alternates bass and treble notes. Presets skip muted strings.

1. Open **Edit arpeggio order** for the default pattern or use a chord’s pencil for one step.
2. Tap the strings in order. A pattern can have up to 256 picks, including repeats. String 6 is the thickest. A muted string in a custom order leaves a rest. Tap a numbered pick to remove it, or use **Undo** or **Clear**.
3. **Preview** plays the order against the selected voicing. Give it a name and choose **Save pattern** to reuse it. **Apply order** assigns it to the progression or step.
4. Choose a saved order under **Saved patterns** in another progression or on any chord. Replacing or deleting a library pattern leaves existing assignments intact.

## Save and move practice material

**Save** stores a named song or progression in this browser. **Load** restores the sections, chord order, voicings, durations, picking patterns, tuning, tempo, time signature, scale, and fret position. Save under a different name to keep a variation, or confirm **Replace** to update an existing entry.

The website and downloaded copies have separate browser libraries. Before changing browsers or moving the HTML file, use **Save to file** to export a song or progression as JSON. In the new copy, choose **Load → Open a file**, then **Save**.

Each export includes the names and string orders of the patterns assigned to that progression. To add one to the new browser’s pattern library, open it in the picking editor and choose **Save pattern**.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `/` | Focus chord search. Use ↑ and ↓ to browse suggestions and Enter to select. |
| Arrow keys | Move across frets and strings. On a focused progression chord, ← and → move the step. |
| Cmd/Ctrl + C or V | Copy or paste chords or a section with focus in Songwriter. Text fields keep their usual shortcuts. |
| Space | Play or stop the chord in the editor, or toggle the loop in Practice. |
| Esc | Leave Practice while the loop continues. In the editor, stop playback and disconnect live input. |

## Build and contribute

Open [index.html](index.html) directly in a browser. To rebuild, use Node.js 22 or newer. There are no packages to install.

Edit the app in [src](src/). Each catalogue entry has a JSON file in [songs](songs/). Its filename determines the public link. See [song sources and contribution notes](SONGS.md) for the format and rights information.

```sh
node build.mjs
node build.mjs --check
node --test
```

Commit the regenerated `index.html` and `songs/README.md` with source changes.

### Translate the interface

The English text in the page, scripts, and song catalogue supplies the keys in [src/locales](src/locales/). Keep each translation on the same key, preserve numbered placeholders such as `{0}`, and use `tr()` for generated labels. Keep names entered by players and the values used in files and song links separate from translated labels.

### Rebuild the amp

The regular build embeds [amp.wasm](src/assets/amp.wasm) and packs the neural weights into the page. After editing [amp.rs](src/amp.rs), [neural.rs](src/neural.rs), [routing.rs](src/routing.rs), [cabinet.rs](src/cabinet.rs), or [space.rs](src/space.rs), use a stable Rust toolchain to run the native tests and regenerate the module and page.

```sh
rustup target add wasm32-unknown-unknown
rustc --edition=2021 --test src/amp.rs -o /tmp/fretroom-amp-tests
/tmp/fretroom-amp-tests
node build.mjs --wasm
node build.mjs --wasm --check
node --test
```

Commit the rebuilt `src/assets/amp.wasm` and `index.html` together. The optional `--wasm --check` compares compiler output byte for byte. Use the same Rust version for both builds.

## Licence

The [neural capture credits](src/assets/neural/SOURCES.md) cover the RATLab’s [Puke Amp Asset Library](https://puke.studio/) (CC BY 4.0) and Lum’s [VoLum profiles](https://github.com/guitarlum/VoLum) (MIT). Fretroom extracts and packs the A2-Lite model from each original capture.

The [cabinet recording credits and preparation notes](src/assets/cabinets/SOURCES.md) cover Jester Dyne Productions’ Emerald and Brutal packs (CC0) and [Dark Days’ Mesa 2×12 V30](https://darkdays.net/) (© 2026 Dark Days, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The responses have been trimmed, faded, and level-matched.

The application uses the [MIT licence](LICENSE). [Hanken Grotesk](src/assets/Hanken-Grotesk-LICENSE.txt) and [Lucide icons](src/assets/Lucide-LICENSE.txt) retain their own licences.

✌🏼
