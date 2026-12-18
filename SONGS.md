# Song sources

[Browse the catalogue](songs/README.md) or [open Songs in Fretroom](https://fretroom.randombits.cc/#songs).

The catalogue contains simplified guitar accompaniments written for Fretroom. Each loop gives a player the harmony and pulse to sing or play against. The keys, chord changes, section lengths, and picking patterns are practice choices. They can differ from a particular performance.

The page synthesises each note locally. It includes no lyrics, melody transcriptions, published tabs, sheet music, or recordings. The links below document the historical tunes. The app works offline without opening them.

| Song | Historical reference | Source |
| --- | --- | --- |
| Waltzing Matilda | Christina Macpherson’s 1895 rendition of a Scottish air | [National Library of Australia](https://www.library.gov.au/learn/digital-classroom/documenting-federation/national-identity) |
| Amazing Grace | New Britain, paired with the hymn in The Southern Harmony in 1835 | [Bethel University](https://people.bethel.edu/~rhomar/TunePages/NewBritain.html) |
| Auld Lang Syne | The familiar Scottish air in George Thomson’s 1799 collection | [University of Glasgow](https://burnsc21.glasgow.ac.uk/online-exhibitions/auld-lang-syne/) |
| Canon in D | Johann Pachelbel’s ground bass, published in 1919 | [IMSLP](https://imslp.org/wiki/Canon_and_Gigue_in_D_major_%28Pachelbel%2C_Johann%29) |
| Danny Boy | Londonderry Air, collected by Jane Ross and published by George Petrie in 1855 | [Dictionary of Irish Biography](https://www.dib.ie/biography/ross-jane-a7805) |
| Deck the Halls | The Welsh air Nos Galan, printed in 1784 | [IMSLP](https://imslp.org/wiki/Deck_the_Halls_%28Welsh_Folk_Music%29) |
| Drunken Sailor | The sea shanty documented in 1841 | [Traditional Ballad Index](https://balladindex.org/Ballads/Doe048.html) |
| Greensleeves | The tune in John Playford’s The Dancing Master, 1686 | [Colonial Society of Massachusetts](https://www.colonialsociety.org/node/2007) |
| Home on the Range | John Lomax’s transcription in Cowboy Songs and Other Frontier Ballads, 1910 | [Library of Congress](https://www.loc.gov/collections/songs-of-america/articles-and-essays/articles-about-songs/home-on-the-range/) |
| Jingle Bells | James Lord Pierpont’s The One Horse Open Sleigh, 1857 | [Library of Congress](https://blogs.loc.gov/music/2010/12/jingle-bells/) |
| Molly Malone | James Yorkston’s Cockles and Mussels, 1884 edition | [Charlie Chaplin Archive](https://www.charliechaplinarchive.org/en/collection/cerca/cockles-and-mussels-or-molly-malone-written-and-composed-by-james-yorkston-arranged-by-edmund-forman) |
| Ode to Joy | The theme in the finale of Ludwig van Beethoven’s Ninth Symphony, 1824 | [Beethoven-Haus Bonn](https://internet.beethoven.de/en/exhibition/beethoven-and-great-britain/) |
| Red River Valley | The traditional song and its relation to Bright Mohawk Valley, published in 1896 | [Manitoba Historical Society](https://mhs.mb.ca/docs/mb_history/72/redrivervalley.shtml) |
| Shenandoah | The Shanty Book, Part I, no. 9, 1921 | [Project Gutenberg](https://www.gutenberg.org/files/20774/20774-h/20774-h.htm) |
| Silent Night | Franz Xaver Gruber’s 1818 melody | [Silent Night Society](https://www.stillenacht.at/en/history-of-the-song) |
| Swing Low, Sweet Chariot | The spiritual in Jubilee Songs, 1872 | [Discipleship Ministries](https://www.umcdiscipleship.org/articles/history-of-hymns-swing-low-sweet-chariot) |
| The Skye Boat Song | The Scottish air in Songs of the North, 1884 | [University of St Andrews](https://virginiawoolfmusic.wp.st-andrews.ac.uk/files/2016/05/To-the-Lighthouse-Concert-Programme.pdf#page=5) |
| The Wild Rover | Traditional ballad, Roud 1173. Brian Peters documents the Hardy family manuscript from about 1820 and a 1906 transcription in Hampshire. | [Folk Music Journal](https://www.academia.edu/143149293/The_Well_Travelled_Wild_Rover) and [RILM](https://bibliolore.org/2020/03/07/wild-rover-redux/) |
| When Johnny Comes Marching Home | The 1863 Boston edition under Patrick Gilmore’s pseudonym Louis Lambert | [Johns Hopkins University](https://levysheetmusic.mse.jhu.edu/collection/090/150) |
| Whiskey in the Jar | P. W. Joyce’s Old Irish Folk Music and Songs, 1909, [no. 686](https://s3.eu-west-1.amazonaws.com/scores.itma.ie/pw_joyce_old_irish_folk_music/pw_joyce_old_irish_folk_music_pdf/pw_joyce_old_irish_folk_music_686.pdf) | [Irish Traditional Music Archive](https://www.itma.ie/notated-collections/old-irish-folk-music-songs-d/) |
| Will the Circle Be Unbroken? | Charles H. Gabriel’s hymn in Alexander’s Gospel Songs, 1908, no. 55 | [Hymnary](https://hymnary.org/hymn/AGS1908/55) |

## Song studies

[Hallelujah](https://fretroom.randombits.cc/#songs/hallelujah) by Leonard Cohen has an original eight-bar drill for practising chord changes in 6/8. For the song itself, open the [official audio on YouTube](https://www.youtube.com/watch?v=ttEMYvpoR-k) and the [licensed Musicnotes chord chart](https://www.musicnotes.com/sheetmusic/leonard-cohen/hallelujah/MN0280870). Musicnotes charges for the full chart. Fretroom includes the exercise and links only.

## Adding a song

Check the rights to the underlying music and to any specific arrangement or recording separately. A traditional tune can have a protected modern arrangement. The [National Library of Australia](https://www.library.gov.au/services/copyright-library-collections/rights-and-music-collection) explains the distinctions. Copyright terms vary by country. See the [Australian duration tables](https://www.ag.gov.au/rights-and-protections/publications/duration-copyright-table) and the [US Copyright Office guide](https://www.copyright.gov/circs/circ15a.pdf).

Document the historical source or distribution licence here. Copy [the-wild-rover.json](songs/the-wild-rover.json) to a new file in [songs](songs/). Use lowercase words separated by hyphens. The filename becomes part of the public link, so keep it stable when editing a title.

Each section contains a label, a sequence of bars, and an optional picking preset. Spaces separate bars and commas divide a bar equally between chords. For example, `D G,A7 D` in 4/4 gives D four beats, G and A7 two beats each, then D four beats. The default is a strum. The other presets are `up`, `down`, `bounce`, and `travis`.

Run `node build.mjs` to regenerate the app and GitHub catalogue, then `node --test` to check the arrangements and links.
