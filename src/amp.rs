//! A mono guitar chain and stereo ambience per WebAssembly instance.
mod cabinet;
mod space;

use space::{Line, Space};
use std::cell::RefCell;
use std::f32::consts::{PI, TAU};

// A two-pole state variable filter. The feedback loop is solved at each sample
// to keep the resonance stable while the wah sweeps.
#[derive(Default)]
struct Filter {
    band: f32,
    low: f32,
}

impl Filter {
    fn split(&mut self, x: f32, g: f32, damping: f32) -> (f32, f32) {
        let high = (x - (damping + g) * self.band - self.low) / (1.0 + g * (damping + g));
        let band = self.band + g * high;
        let low = self.low + g * band;
        self.band = band + g * high;
        self.low = low + g * band;
        (low, band)
    }
}

#[derive(Default)]
struct Drive {
    previous: f32,
    norm: f32,
}

impl Drive {
    // Average x / sqrt(1 + x²) over the line between samples to reduce aliasing.
    // Rationalising the difference of the two square roots also works at equal inputs.
    fn clip(&mut self, x: f32) -> f32 {
        let norm = (1.0 + x * x).sqrt();
        let y = (x + self.previous) / (norm + self.norm);
        self.previous = x;
        self.norm = norm;
        y
    }
}

#[derive(Default)]
struct Lfo(f32);

impl Lfo {
    fn next(&mut self, step: f32) -> f32 {
        self.0 = (self.0 + step).fract();
        0.5 + 0.5 * (TAU * self.0).sin()
    }
}

// The order matches toneParameters() in tones.js.
type Params = [f32; 28];
const FADE_SECONDS: f32 = 0.012;

// Convert the discrete selectors to continuous circuit values before smoothing.
#[derive(Clone, Copy)]
struct Tone {
    pedals: [f32; 8],
    amp: [f32; 10],
    eq: [f32; 3],
    cab: [f32; 6],
    modulation: [f32; 8],
    space: [f32; 5],
    delay_ms: f32,
    dry: bool,
}

impl Tone {
    fn new(p: Params) -> Self {
        let [_, gain, treble, wah, grunge, flange, tremolo, _, bass, mids, gate, comp, octave, boost, overdrive, fuzz, chorus, phaser, slap, echo, room, hall, _, feedback, ..] =
            p.map(|x| x.clamp(0.0, 1.0));
        let gain = gain * gain;
        // Drive, low cut, mid centre and emphasis, presence before clipping,
        // asymmetry, sag, second stage, parallel bass, and matching cabinet.
        let (drive, hp, hz, mid, bright, bias, sag, power, parallel, matched) = match p[0] as u32 {
            1 => (1.3 + 4.5 * gain, 48., 820., -0.28, 0., 0., 0., 0., 0., 2), // Clean
            2 => (4. + 23. * gain, 78., 820., 0.4, 0., 0., 0., 0., 0., 3),    // Crunch
            3 => (14. + 86. * gain, 130., 820., -0.1, 0., 0., 0., 0., 0., 5), // High gain
            4 => (0.7 + 1.5 * gain, 35., 460., 0.22, -0.48, 0., 0., 0., 0., 2), // Jazz
            5 => (3. + 15. * gain, 58., 580., 0.25, 0., 0.25, 4., 0., 0., 4), // Tweed
            6 => (1.8 + 9. * gain, 96., 1560., 0.32, 0.8, 0.12, 1., 0., 0., 3), // Chime
            7 => (
                2.8 + 18. * gain,
                89.,
                1050.,
                0.52,
                0.28,
                0.14,
                1.,
                0.74,
                0.,
                5,
            ), // British
            8 => (7. + 56. * gain, 185., 670., -0.6, 0.6, 0., 0., 1., 0., 5), // Metal
            9 => (
                2. + 13. * gain,
                26.,
                380.,
                0.18,
                -0.2,
                0.08,
                0.,
                0.,
                0.85,
                6,
            ), // Bass
            _ => (1., 48., 820., 0., 0., 0., 0., 0., 0., 1),                  // Direct
        };
        let amp = if matched == 1 { 0.0 } else { 1.0 };
        let cab = match p[7] as u32 {
            0 => matched,
            n => n,
        };
        // Mix, box resonance and depth, cone colour and emphasis, treble roll-off.
        let cab = match cab {
            2 => [1., 132., 0.14, 680., -0.12, 5500.], // 1×12
            3 => [1., 105., 0.2, 1800., 0.18, 4200.],  // 2×12
            4 => [1., 165., 0.3, 1100., 0.25, 4800.],  // 4×10
            5 => [1., 87., 0.28, 2100., -0.15, 3600.], // 4×12
            6 => [1., 62., 0.42, 620., -0.32, 2950.],  // 8×10
            _ => [0., 100., 0., 1000., 0., 4400.],
        };
        let pedals = [gate, comp, wah, octave, boost, overdrive, grunge, fuzz];
        let dry = amp == 0.0
            && cab[0] == 0.0
            && pedals == [0.0; 8]
            && [chorus, flange, phaser, tremolo, slap, echo, room, hall] == [0.0; 8];
        Self {
            pedals,
            amp: [
                amp,
                drive.sqrt(),
                hp,
                hz,
                mid,
                bright,
                bias,
                sag,
                power,
                parallel,
            ],
            eq: [bass - 0.5, mids - 0.5, (treble - 0.5) * amp],
            cab,
            modulation: [
                chorus,
                flange,
                phaser,
                tremolo,
                p[24].clamp(0.1, 5.0),
                p[25].clamp(0.05, 2.0),
                p[26].clamp(0.1, 4.0),
                p[27].clamp(0.5, 12.0),
            ],
            space: [slap, echo, room, hall, feedback],
            delay_ms: p[22].clamp(50.0, 1000.0),
            dry,
        }
    }

    fn approach(&mut self, target: &Self, step: f32) {
        let adjust = |a: &mut [f32], b: &[f32]| {
            for (x, y) in a.iter_mut().zip(b) {
                *x += (y - *x) * step;
            }
        };
        adjust(&mut self.pedals, &target.pedals);
        adjust(&mut self.amp, &target.amp);
        adjust(&mut self.eq, &target.eq);
        adjust(&mut self.cab, &target.cab);
        adjust(&mut self.modulation, &target.modulation);
        adjust(&mut self.space, &target.space);
        self.delay_ms = target.delay_ms; // The delay crossfades its own taps.
    }
}

#[derive(Default)]
struct Pedals {
    level: f32,
    gate: f32,
    envelope: f32,
    wah: Filter,
    rectified: f32,
    dc: f32,
    hump: Filter,
    overdrive: Drive,
    warm: Filter,
    grunge: Drive,
    scoop: Filter,
    grunge_tone: Filter,
    fuzz: Drive,
    fuzz_tone: Filter,
}

impl Pedals {
    fn sample(
        &mut self,
        mut x: f32,
        g: f32,
        [gate, comp, wah, octave, boost, overdrive, grunge, fuzz]: [f32; 8],
    ) -> f32 {
        // Follow the pick quickly. A soft knee and slower release keep the gate quiet between notes.
        let delta = x.abs() - self.level;
        self.level += g * delta * if delta > 0.0 { 650.0 } else { 6.0 };
        if gate > 0.0 {
            let threshold = gate * (0.0005 + 0.026 * gate * gate);
            let open = (self.level / threshold - 0.5).clamp(0.0, 1.0);
            self.gate += (open - self.gate) * g * if open > self.gate { 720.0 } else { 22.0 };
            x *= self.gate;
        }
        if comp > 0.0 {
            x *= 1.0 + comp * ((0.11 / (0.022 + self.level)).sqrt() - 1.0);
        }

        let delta = x.abs() - self.envelope;
        self.envelope += g * delta * if delta > 0.0 { 500.0 / PI } else { 13.0 / PI };
        let sweep = 300.0 + 2200.0 * self.envelope / (0.12 + self.envelope);
        let (_, band) = self.wah.split(x, g * sweep, 0.35);
        x += wah * (1.15 * band - 0.4 * x);

        // Full-wave rectification doubles the frequency. Remove its DC component.
        let rectified = 0.5 * (x.abs() + self.rectified);
        self.rectified = x.abs();
        self.dc += (rectified - self.dc) * (120.0 * g);
        x += octave * (1.7 * (rectified - self.dc) - 0.8 * x);
        x *= 1.0 + 2.0 * boost;

        // Push the mids into the overdrive, then soften the upper harmonics.
        let (low, mid) = self.hump.split(x, g * 750.0, 1.0);
        let driven = self
            .overdrive
            .clip((x - 0.52 * low + 0.7 * mid) * (3.0 + 22.0 * overdrive));
        let (soft, _) = self.warm.split(driven, g * 3200.0, 1.4);
        x += overdrive * (0.13 * soft - 0.84 * x);

        let clipped = self.grunge.clip(x * (9.0 + 58.0 * grunge));
        let (_, notch) = self.scoop.split(clipped, g * 820.0, 0.9);
        let (dirt, _) = self
            .grunge_tone
            .split(clipped - 0.66 * notch, g * 4100.0, 1.45);
        x += grunge * (0.11 * dirt - x);

        // The fuzz clips both peaks hard and cuts out as the note dies away.
        let square = self.fuzz.clip(x * (30.0 + 270.0 * fuzz));
        let (buzz, _) = self.fuzz_tone.split(square, g * 5800.0, 1.2);
        x + fuzz * (0.066 * buzz * (180.0 * self.level).min(1.0) - x)
    }
}

#[derive(Default)]
struct Head {
    bass: f32,
    presence: Filter,
    supply: f32,
    preamp: Drive,
    bias_dc: f32,
    power: Drive,
    crossover: Filter,
    bass_eq: Filter,
    mids: Filter,
    body: Filter,
    cone: Filter,
    speaker: Filter,
}

impl Head {
    fn sample(&mut self, x: f32, g: f32, tone: &Tone) -> (f32, f32) {
        let [amp, root_gain, hp, hz, mid, bright, bias, sag, power, parallel] = tone.amp;
        let [bass, mids, treble] = tone.eq;
        self.bass += (x - self.bass) * (2.0 * g * hp);
        let input = x - self.bass;
        let (warm, _) = self.presence.split(input, g * 1350.0, 1.6);
        let pushed = input + bright * (input - warm);

        // Supply sag reduces drive on sustained chords. Asymmetric clipping
        // adds even harmonics. Block the resulting DC before the power stage.
        let delta = pushed.abs() - self.supply;
        self.supply += g * delta * if delta > 0.0 { 18.0 } else { 2.0 };
        let gain = root_gain * root_gain;
        let clipped = self.preamp.clip(pushed * gain / (1.0 + sag * self.supply));
        let even = clipped * clipped;
        self.bias_dc += g * 52.0 * (even - self.bias_dc);
        let first = (clipped + bias * (even - self.bias_dc)) * (1.0 / gain + 0.091);
        let second = 0.126 * self.power.clip(first * (10.0 + 12.0 * power));
        let mut driven = first + power * (second - first);

        // The bass head blends clean lows back in after both gain stages.
        let (clean, _) = self.crossover.split(input - driven, g * 230.0, 1.2);
        driven += parallel * clean;
        let (bottom, _) = self.bass_eq.split(driven, g * 230.0, 1.4);
        let (low, body) = self.mids.split(driven, g * hz, 1.1);
        let tilted = driven + (mid + 1.6 * mids) * body + treble * (driven - 1.5 * low);
        let y = x + amp * (tilted + 1.45 * bass * bottom - x);

        let [mix, resonance, depth, colour, emphasis, cutoff] = tone.cab;
        let (_, box_tone) = self.body.split(y, g * resonance, 0.8);
        let (_, cone) = self.cone.split(y, g * colour, 1.0);
        let (cab, _) = self.speaker.split(
            y + depth * box_tone + emphasis * cone,
            g * cutoff * (1.0 + 0.9 * treble),
            1.3,
        );
        (y, y + mix * (cab - y))
    }
}

#[derive(Default)]
struct Modulation {
    chorus: Lfo,
    flange: Lfo,
    phaser: Lfo,
    tremolo: Lfo,
    stages: [f32; 4],
    feedback: f32,
}

fn delayed(line: &mut Line, x: f32, samples: f32, feedback: f32) -> f32 {
    let age = samples as usize;
    let a = line.tap(age);
    let b = line.tap(age + 1);
    let y = a + samples.fract() * (b - a);
    line.push(x + feedback * y);
    y
}

// Leave headroom for the boost pedal and soften peaks above the knee.
fn limit(x: f32) -> f32 {
    let excess = x.abs() - 0.8;
    if excess > 0.0 {
        (0.8 + excess / (1.0 + 5.0 * excess)).copysign(x)
    } else {
        x
    }
}

struct Chain {
    rate: f32,
    started: bool,
    tone: Tone,
    target: Tone,
    ramp: u32,
    pedals: Pedals,
    head: Head,
    cabinet: cabinet::Cabinet,
    motion: Modulation,
    chorus: Line,
    flange: Line,
    space: Space,
}

impl Chain {
    fn new(rate: f32) -> Self {
        let tone = Tone::new([0.0; 28]);
        Self {
            rate,
            tone,
            target: tone,
            started: false,
            ramp: 0,
            pedals: Pedals::default(),
            head: Head::default(),
            cabinet: cabinet::Cabinet::new((rate * FADE_SECONDS) as u32),
            motion: Modulation::default(),
            chorus: Line::new(0.024 * rate + 2.0),
            flange: Line::new(0.005 * rate + 2.0),
            space: Space::new(rate),
        }
    }

    fn clear(&mut self) {
        self.pedals = Pedals::default();
        self.head = Head::default();
        self.cabinet.clear();
        self.motion = Modulation::default();
        self.chorus.clear();
        self.flange.clear();
        self.space.clear();
        self.tone = self.target;
        self.ramp = 0;
        self.started = false;
    }

    fn configure(&mut self, knobs: Params) {
        let dry = self.ramp == 0 && self.target.dry;
        self.target = Tone::new(knobs);
        // Keep the outgoing speaker steady during a fade to a captured cabinet.
        if self.cabinet.selected() {
            self.target.dry = false;
            self.target.cab = self.tone.cab;
        } else if self.cabinet.entering_model() {
            self.tone.cab = self.target.cab;
        }
        if self.started && !(dry && self.target.dry) {
            // Engage an idle gate from unity to avoid cutting a sustained note.
            if self.tone.pedals[0] == 0.0 {
                self.pedals.gate = 1.0;
            }
            self.ramp = (self.rate * FADE_SECONDS) as u32;
        } else {
            self.tone = self.target;
        }
    }

    fn modulate(&mut self, mut x: f32) -> f32 {
        let [chorus, flange, phaser, tremolo, ch, fl, ph, tr] = self.tone.modulation;
        let m = &mut self.motion;
        // The chorus detunes a longer copy. The flanger feeds its short tap back.
        let seconds = 0.012 + 0.009 * m.chorus.next(ch / self.rate);
        let double = delayed(&mut self.chorus, x, seconds * self.rate, 0.0);
        x += chorus * (0.56 * double - 0.27 * x);
        let seconds = 0.0004 + 0.0044 * m.flange.next(fl / self.rate);
        let comb = delayed(&mut self.flange, x, seconds * self.rate, 0.43 * flange);
        x += flange * (0.52 * comb - 0.34 * x);

        // Four swept all-pass stages create two moving notches against the dry sound.
        let sweep = m.phaser.next(ph / self.rate);
        let g = PI * (190.0 + 2200.0 * sweep * sweep) / self.rate;
        let a = (g - 1.0) / (g + 1.0);
        let mut y = x + 0.32 * phaser * m.feedback;
        for state in &mut m.stages {
            let out = a * y + *state;
            *state = y - a * out;
            y = out;
        }
        m.feedback = y;
        x += phaser * (0.48 * y - 0.44 * x);
        // Compensate part of the drop in average level at deeper settings.
        x * (1.0 - tremolo * m.tremolo.next(tr / self.rate)) * (1.0 + 0.45 * tremolo)
    }

    fn sample(&mut self, input: f32) -> (f32, f32) {
        if self.ramp > 0 {
            self.tone.approach(&self.target, 1.0 / self.ramp as f32);
            self.ramp -= 1;
            if self.ramp == 0 && self.target.dry {
                self.clear();
            }
        }
        self.started = true;
        if self.ramp == 0 && self.target.dry {
            return (input, input);
        }

        let g = PI / self.rate;
        let x = self.pedals.sample(input, g, self.tone.pedals);
        let (preamp, modelled) = self.head.sample(x, g, &self.tone);
        let x = self.cabinet.sample(preamp, modelled);
        let x = self.modulate(x);
        let [slap, echo, room, hall, feedback] = self.tone.space;
        let (left, right) =
            self.space
                .sample(x, [slap, echo, room, hall], self.tone.delay_ms, feedback);
        (limit(left), limit(right))
    }
}

// The worklet writes the input over the left channel and reads two planar outputs.
// Only init allocates storage. All views stay valid across edits and channel resets.
struct Engine {
    chain: Option<Chain>,
    params: Params,
    audio: [f32; 2048],
    impulse: Vec<f32>,
}

thread_local! {
    static ENGINE: RefCell<Engine> = const { RefCell::new(Engine {
        chain: None,
        params: [0.0; 28],
        audio: [0.0; 2048],
        impulse: Vec::new(),
    }) };
}

#[no_mangle]
pub extern "C" fn init(rate: f32) -> *mut f32 {
    ENGINE.with_borrow_mut(|engine| {
        engine.chain = Some(Chain::new(rate.clamp(8000.0, 384000.0)));
        engine.impulse = vec![0.0; cabinet::CAPACITY];
        engine.audio.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn params() -> *mut f32 {
    ENGINE.with_borrow_mut(|engine| engine.params.as_mut_ptr())
}

#[no_mangle]
pub extern "C" fn impulse() -> *mut f32 {
    ENGINE.with_borrow_mut(|engine| engine.impulse.as_mut_ptr())
}

#[no_mangle]
pub extern "C" fn set_impulse(count: usize) {
    ENGINE.with_borrow_mut(|engine| {
        if let Some(chain) = &mut engine.chain {
            let taps = &engine.impulse[..count.min(engine.impulse.len())];
            chain.cabinet.set(taps, chain.started);
        }
    })
}

#[no_mangle]
pub extern "C" fn configure() {
    ENGINE.with_borrow_mut(|engine| {
        if let Some(chain) = &mut engine.chain {
            chain.configure(engine.params);
        }
    })
}

#[no_mangle]
pub extern "C" fn reset() {
    ENGINE.with_borrow_mut(|engine| {
        if let Some(chain) = &mut engine.chain {
            chain.clear();
        }
        engine.audio.fill(0.0);
    })
}

#[no_mangle]
pub extern "C" fn process(count: usize) {
    ENGINE.with_borrow_mut(|engine| {
        if let Some(chain) = &mut engine.chain {
            let (left, right) = engine.audio.split_at_mut(1024);
            for (l, r) in left.iter_mut().zip(right).take(count) {
                (*l, *r) = chain.sample(*l);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const DIRECT: Params = [
        0., 0.5, 0.5, 0., 0., 0., 0., 0., 0.5, 0.5, 0., 0., 0., 0., 0., 0., 0., 0., 0., 0., 0., 0.,
        320., 0.5, 0.8, 0.28, 0.5, 4.8,
    ];

    #[test]
    fn block_size_preserves_stereo_state_and_reset_retains_settings() {
        init(44100.0);
        ENGINE.with_borrow_mut(|e| e.params = [0.6; 28]);
        configure();
        let render = |size| {
            let mut out = Vec::new();
            let input: Vec<_> = (0..16384).map(|i| 0.15 * (0.06 * i as f32).sin()).collect();
            for chunk in input.chunks(size) {
                let n = chunk.len();
                ENGINE.with_borrow_mut(|e| e.audio[..n].copy_from_slice(chunk));
                process(n);
                ENGINE.with_borrow(|e| {
                    out.extend((0..n).map(|i| (e.audio[i], e.audio[1024 + i])));
                });
            }
            out
        };
        let first = render(128);
        assert!(first.iter().any(|(left, right)| left != right));
        reset();
        assert_eq!(first, render(317));
    }

    #[test]
    fn direct_with_ir_survives_reset_and_bypass_restores_dry() {
        init(48000.0);
        ENGINE.with_borrow_mut(|e| {
            e.params = DIRECT;
            e.params[7] = 1.0;
            e.impulse[0] = 0.5;
            e.impulse[2049] = -0.2;
        });
        set_impulse(2050);
        configure();
        let render = |size| {
            let mut out = vec![0.0; 3072];
            out[0] = 0.4;
            for chunk in out.chunks_mut(size) {
                let n = chunk.len();
                ENGINE.with_borrow_mut(|e| e.audio[..n].copy_from_slice(chunk));
                process(n);
                ENGINE.with_borrow(|e| {
                    chunk.copy_from_slice(&e.audio[..n]);
                    assert_eq!(chunk, &e.audio[1024..1024 + n]);
                });
            }
            out
        };
        let first = render(131);
        assert_eq!(first[0], 0.2);
        assert!((first[2049] + 0.08).abs() < 1e-6);
        ENGINE.with_borrow_mut(|e| e.audio.fill(0.1));
        process(1024);
        reset();
        assert_eq!(first, render(1024));
        set_impulse(0);
        configure();
        ENGINE.with_borrow_mut(|e| e.audio.fill(0.3));
        process(1024);
        ENGINE.with_borrow(|e| assert_eq!(e.audio[576..1024], [0.3; 448]));
    }

    #[test]
    fn captured_cabinet_crossfades_after_the_head_and_before_tremolo() {
        let mut knobs = DIRECT;
        knobs[0] = 2.0;
        let mut matched = Chain::new(48000.0);
        matched.configure(knobs);
        let mut bare = Chain::new(48000.0);
        knobs[7] = 1.0;
        bare.configure(knobs);

        let mut amp = Chain::new(48000.0);
        knobs[7] = 0.0;
        knobs[6] = 1.0;
        amp.configure(knobs);
        let mut tremolo = Lfo::default();
        let mut ir = [0.0; 193];
        ir[192] = 0.7;
        let mut head = Vec::new();
        let mut fade = 0_i32;
        const START: usize = 320;
        const STOP: usize = 1400;
        for i in 0..2100 {
            let captured = (START..STOP).contains(&i);
            if i == START || i == STOP {
                amp.cabinet.set(if captured { &ir } else { &[] }, true);
                knobs[7] = if captured { 1.0 } else { 0.0 };
                amp.configure(knobs);
            }
            let x = 0.12 * (0.05 * i as f32).sin();
            let model = matched.sample(x).0;
            head.push(bare.sample(x).0);
            let delayed = if i >= START + 192 {
                head[i - 192] * 0.7
            } else {
                0.0
            };
            fade = (fade + if captured { 1 } else { -1 }).clamp(0, 576);
            let mix = fade as f32 / 576.0;
            let level = 1.45 * (1.0 - tremolo.next(knobs[27] / 48000.0));
            let expected = (model + mix * (delayed - model)) * level;
            assert!((amp.sample(x).0 - expected).abs() < 1e-6);
        }
    }

    #[test]
    fn engaging_gate_and_switching_models_ramps_back_to_exact_dry() {
        let mut chain = Chain::new(48000.0);
        assert_eq!(chain.sample(0.4), (0.4, 0.4));
        let mut knobs = DIRECT;
        knobs[10] = 0.8;
        chain.configure(knobs);
        assert_eq!(chain.sample(0.4), (0.4, 0.4));
        knobs[0] = 3.0;
        chain.configure(knobs);
        assert!((chain.sample(0.4).0 - 0.4).abs() < 0.004);
        for _ in 0..576 {
            chain.sample(0.4);
        }
        assert!(chain.sample(0.4).0.abs() < 0.1);
        chain.configure(DIRECT);
        assert!(chain.sample(0.4).0.abs() < 0.1);
        for _ in 0..576 {
            chain.sample(0.4);
        }
        knobs = DIRECT;
        knobs[7] = 1.0;
        chain.configure(knobs);
        for x in [-1.2, -0.2, 0.0, 0.155, 0.4] {
            assert_eq!(chain.sample(x), (x, x));
        }
    }

    // Measure a harmonic over 44 complete periods of A3 after the attack.
    fn harmonic(knobs: Params, n: f32) -> f32 {
        let mut chain = Chain::new(48000.0);
        chain.configure(knobs);
        let (mut re, mut im) = (0.0, 0.0);
        for i in 0..14400 {
            let phase = TAU * 220.0 * i as f32 / 48000.0;
            let x = chain.sample(0.155 * phase.sin()).0;
            if i >= 4800 {
                re += x * (n * phase).cos();
                im += x * (n * phase).sin();
            }
        }
        re.hypot(im) / 4800.0
    }

    #[test]
    fn stronger_amps_add_progressively_more_harmonics() {
        let [clean, crunch, heavy] = [1.0, 2.0, 3.0].map(|model| {
            let mut knobs = DIRECT;
            knobs[0] = model;
            harmonic(knobs, 5.0)
        });
        assert!(clean < 0.001 && crunch > 0.003 && heavy > 2.0 * crunch);
    }

    #[test]
    fn octave_pedal_doubles_pitch_and_rejects_dc() {
        let mut octave = DIRECT;
        octave[12] = 1.0;
        assert!(harmonic(octave, 2.0) > 3.0 * harmonic(octave, 1.0));
        assert!(harmonic(octave, 0.0) < 0.0001);
    }

    #[test]
    fn full_chain_is_bounded_and_reset_clears_every_tail_at_different_rates() {
        for rate in [8000.0, 44100.0, 48000.0, 96000.0, 192000.0, 384000.0] {
            let mut chain = Chain::new(rate);
            let mut knobs = [1.0; 28];
            knobs[0] = 8.0;
            knobs[7] = 5.0;
            chain.configure(knobs);
            let n = (rate * 0.25) as usize;
            let mut energy = 0.0;
            for i in 0..n {
                let (l, r) = chain.sample(0.4 * (TAU * 196.0 * i as f32 / rate).sin());
                assert!(l.abs() <= 1.0 && r.abs() <= 1.0);
                energy += l * l;
            }
            assert!((0.001..0.3).contains(&(energy / n as f32).sqrt()));
            chain.clear();
            for _ in 0..n {
                assert_eq!(chain.sample(0.0), (0.0, 0.0));
            }
        }
    }
}
