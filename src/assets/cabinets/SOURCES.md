# Cabinet recordings

These recordings have their own licences. Hardware names identify the equipment used for the measurements. No affiliation or endorsement is implied.

## Jester Dyne Productions

[Emerald 1.0](https://www.jester-dyne-productions.com/emerald-ir-pack/) and [Brutal 1.0](https://www.jester-dyne-productions.com/brutal-ir-pack/) by Jester Dyne Productions. Both handbooks dedicate the responses to the public domain under [CC0](https://creativecommons.org/publicdomain/zero/1.0/) on page 3. Pages 5 and 6 identify the speaker, microphone, and recording equipment.

- `emerald-N.pcm` comes from patch N of [Emerald](https://www.jester-dyne-productions.com/content/files/2023/04/Emerald-Pack-1.0.zip), a Marshall 1960AX 4×12 with Celestion Greenback G12M speakers. Patches 1 and 4 capture the upper left speaker through a Shure SM57 and Sennheiser e606 respectively. Patches 5 and 6 use the same microphones on the lower left speaker.
- `brutal-N.pcm` comes from patch N of [Brutal](https://www.jester-dyne-productions.com/content/files/2023/04/JestersBrutalPack_1.0.zip), a modified oversized Behringer BG412S. Patches 1, 2, and 11 pair an SM57 with a Celestion Vintage 30, Eminence DV-77, and Celestion Rockdriver Junior respectively. Patch 3 uses an e606 on the Rockdriver Junior.

## Dark Days

[Mesa 2×12 V30 impulse responses by Dark Days](https://darkdays.net/) © 2026 Dark Days, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Original pack and licence](https://darkdays.net/amp/DarkDays-Mesa2x12-V30-IRs_CC-BY-4.0_attribution-required_darkdays.net.zip).

`mesa-{cap,edge,cone}-{0,1,2}.pcm` uses the Sennheiser MD421 aimed at the dust cap, cap edge, or cone. The suffix identifies the original distance in inches. Zero is at the grille. `mesa-edge-30.pcm` uses the 30° off-axis capture at one inch. The app displays rounded distances in millimetres.

## Preparation

All 18 files use the original 48 kHz mono WAVs. Decode each to a Float32Array, run `encodeImpulse` in [ir.js](../../ir.js) and decode the returned base64 to obtain the signed little-endian 24-bit PCM stored here. This trims leading silence, retains up to 64 ms, fades the end, and normalises the peak for storage. Fretroom resamples and level-matches the response for playback. The Rust cabinet filter accepts up to 8,192 samples.
