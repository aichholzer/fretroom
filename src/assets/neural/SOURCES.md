# Neural amplifier captures

Each file is the 48 kHz A2-Lite WaveNet submodel extracted from a Neural Amp Modeler 0.7.0 multi-size capture. The source files retain the original 1,871 coefficients. The standalone page stores those coefficients in float32 form. Input and output trims are Fretroom playback settings. The names identify the captured gear and imply no affiliation or endorsement.

## Puke Amp Asset Library

Includes NAM models from the Puke Amp Asset Library. Copyright © 2026 [the RATLab](https://puke.studio). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [asset licence](https://github.com/ElectricGuitarInnovationLab/Puke-Amp/blob/59354c5575aee26b91dabdd13c462750375dd195/ASSETS_LICENSE.md).

[Original captures](https://github.com/ElectricGuitarInnovationLab/Puke-Amp/tree/59354c5575aee26b91dabdd13c462750375dd195/Models/Amp) from the amp stage of Puke Amp. These use a separate cabinet stage in the [upstream signal chain](https://github.com/ElectricGuitarInnovationLab/Puke-Amp/blob/59354c5575aee26b91dabdd13c462750375dd195/NeuralAmpModeler/NeuralAmpModeler.cpp#L421-L445).

- `supro.nam` from `Supro 1970RK - Clean.nam`
- `jvm.nam` from `Marshall JVM - Crunch.nam`
- `recto.nam` from `Mesa Dual Rectifier - Ch 3 Walt Heavy.nam`

## VoLum

Amp profiles by Lum, from [VoLum’s Ampete One collection](https://github.com/guitarlum/VoLum/tree/79c19374ca3399151144505ce28155772c9b3445/rigs/Ampete%20One). [MIT licence and copyright notice](VoLum-LICENSE.txt). The [upstream guide](https://github.com/guitarlum/VoLum/blob/79c19374ca3399151144505ce28155772c9b3445/docs/user-guide.en.md) identifies the cabinet choices.

- `ampete.nam` from `AMP-Ampt-4.nam`, Ampete One lead, amp only.
- `ampete-rig.nam` from `V30-Ampt-4.nam`, the same channel with the V30 cabinet. The microphone model is unspecified.

## Reference

The independent Rust implementation targets the A2-Lite signal layout used by [NeuralAmpModelerCore](https://github.com/sdatkinson/NeuralAmpModelerCore/tree/98e6836298529c130241c3a54fc990a2c841f3ec). To reproduce the extraction, take the WaveNet object under `config.submodels[].model` with three channels and 1,871 weights. Save the entire submodel without changing its weights or configuration.
