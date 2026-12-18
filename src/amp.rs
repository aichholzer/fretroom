//! One mono signal chain per WebAssembly instance. All storage is fixed at initialisation.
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

const DELAY: usize = 2048;
type Controls = [f32; 10];

struct Chain {
    rate: f32,
    started: bool,
    controls: Controls,
    target: Controls,
    ramp: u32,
    envelope: f32,
    wah: Filter,
    pedal: Drive,
    scoop: Filter,
    pedal_tone: Filter,
    bass: f32,
    preamp: Drive,
    mids: Filter,
    cabinet: Filter,
    flange: Lfo,
    delay: [f32; DELAY],
    write: usize,
    tremolo: Lfo,
}

impl Chain {
    fn new(rate: f32) -> Self {
        let mut chain = Self {
            rate,
            started: false,
            controls: [0.0; 10],
            target: [0.0; 10],
            ramp: 0,
            envelope: 0.0,
            wah: Filter::default(),
            pedal: Drive::default(),
            scoop: Filter::default(),
            pedal_tone: Filter::default(),
            bass: 0.0,
            preamp: Drive::default(),
            mids: Filter::default(),
            cabinet: Filter::default(),
            flange: Lfo::default(),
            delay: [0.0; DELAY],
            write: 0,
            tremolo: Lfo::default(),
        };
        chain.configure(0, [0.0; 6]);
        chain
    }

    fn configure(&mut self, model: u32, knobs: [f32; 6]) {
        let [gain, tone, wah, grunge, flange, tremolo] = knobs.map(|n| n.clamp(0.0, 1.0));
        // Amp mix, preamp gain, input high-pass, mid emphasis, speaker roll-off.
        let (amp, drive, hp, mid, speaker) = match model {
            1 => (1.0, 1.3 + 4.5 * gain * gain, 48.0, -0.28, 5500.0),
            2 => (1.0, 4.0 + 23.0 * gain * gain, 78.0, 0.4, 4200.0),
            3 => (1.0, 14.0 + 86.0 * gain * gain, 130.0, -0.1, 3600.0),
            _ => (0.0, 1.0, 48.0, 0.0, 5500.0),
        };
        self.target = [
            amp,
            drive.sqrt(),
            hp,
            mid,
            speaker,
            tone,
            wah,
            grunge,
            flange,
            tremolo,
        ];
        // Set the initial sound before the first pick. Ramp subsequent edits over 12 ms.
        if self.started {
            self.ramp = (self.rate * 0.012) as u32;
        } else {
            self.controls = self.target;
        }
    }

    fn sample(&mut self, input: f32) -> f32 {
        self.started = true;
        if self.ramp > 0 {
            let step = 1.0 / self.ramp as f32;
            for (value, target) in self.controls.iter_mut().zip(self.target) {
                *value += (target - *value) * step;
            }
            self.ramp -= 1;
        }
        let [amp, root_gain, hp, mid, speaker, tone, wah, grunge, flange, tremolo] = self.controls;
        let g = PI / self.rate;
        let mut x = input;

        // A quick attack opens the wah on each pick. The slower release follows the decay.
        let delta = x.abs() - self.envelope;
        self.envelope += delta * (if delta > 0.0 { 500.0 } else { 13.0 } / self.rate);
        let sweep = 300.0 + 2200.0 * self.envelope / (0.12 + self.envelope);
        let (_, band) = self.wah.split(x, g * sweep, 0.35);
        x += wah * (1.15 * band - 0.4 * x);

        // Grunge pedal with a scooped midrange and a treble cut after distortion.
        let clipped = self.pedal.clip(x * (9.0 + 58.0 * grunge));
        let (_, notch) = self.scoop.split(clipped, g * 820.0, 0.9);
        let (fuzz, _) = self
            .pedal_tone
            .split(clipped - 0.66 * notch, g * 4100.0, 1.45);
        x += grunge * (0.11 * fuzz - x);

        // Tighten the low end before saturation. Compensate gain as the preamp breaks up.
        self.bass += (x - self.bass) * (2.0 * g * hp);
        let gain = root_gain * root_gain;
        let driven = self.preamp.clip((x - self.bass) * gain) * (1.0 / gain + 0.091);
        let (low, body) = self.mids.split(driven, g * 820.0, 1.1);
        let tilted = driven + mid * body + (tone - 0.5) * (driven - 1.5 * low);
        let (cab, _) = self
            .cabinet
            .split(tilted, g * speaker * (0.55 + 0.9 * tone), 1.3);
        x += amp * (cab - x);

        // Interpolate the moving tap between 0.4 and 4.8 ms. Feedback stays below unity.
        let seconds = 0.0004 + 0.0044 * self.flange.next(0.28 / self.rate);
        let delay = seconds * self.rate;
        let tap = (self.write + DELAY - delay as usize) % DELAY;
        let a = self.delay[tap];
        let b = self.delay[(tap + DELAY - 1) % DELAY];
        let delayed = a + delay.fract() * (b - a);
        self.delay[self.write] = x + 0.43 * flange * delayed;
        self.write = (self.write + 1) % DELAY;
        x += flange * (0.52 * delayed - 0.34 * x);

        x *= 1.0 - tremolo * self.tremolo.next(4.8 / self.rate);
        if amp + wah + grunge + flange + tremolo == 0.0 {
            input
        } else {
            x.clamp(-1.0, 1.0)
        }
    }
}

// The worklet copies mono samples into this buffer and reads them back in place.
thread_local! {
    static ENGINE: RefCell<(Chain, [f32; 1024])> = RefCell::new((Chain::new(48000.0), [0.0; 1024]));
}

#[no_mangle]
pub extern "C" fn init(rate: f32) -> *mut f32 {
    ENGINE.with_borrow_mut(|(chain, buffer)| {
        *chain = Chain::new(rate.clamp(8000.0, 384000.0));
        buffer.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn configure(
    model: u32,
    gain: f32,
    tone: f32,
    wah: f32,
    grunge: f32,
    flanger: f32,
    tremolo: f32,
) {
    ENGINE.with_borrow_mut(|(chain, _)| {
        chain.configure(model, [gain, tone, wah, grunge, flanger, tremolo])
    })
}

#[no_mangle]
pub extern "C" fn process(count: usize) {
    ENGINE.with_borrow_mut(|(chain, buffer)| {
        for sample in buffer.iter_mut().take(count) {
            *sample = chain.sample(*sample);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn changing_blocks_preserves_filter_and_delay_state() {
        let render = |block| {
            init(44100.0);
            configure(2, 0.6, 0.4, 0.7, 0.8, 0.9, 0.5);
            let mut signal: Vec<_> = (0..4096).map(|i| 0.15 * (0.06 * i as f32).sin()).collect();
            for chunk in signal.chunks_mut(block) {
                let n = chunk.len();
                ENGINE.with_borrow_mut(|(_, buf)| buf[..n].copy_from_slice(chunk));
                process(n);
                ENGINE.with_borrow(|(_, buf)| chunk.copy_from_slice(&buf[..n]));
            }
            signal
        };
        assert_eq!(render(128), render(317));
    }

    #[test]
    fn switching_models_ramps_back_to_exact_dry() {
        let mut chain = Chain::new(48000.0);
        assert_eq!(chain.sample(0.4), 0.4);
        chain.configure(3, [1.0; 6]);
        // Enabling every stage together changes the first sample by less than 1%.
        assert!((chain.sample(0.4) - 0.4).abs() < 0.004);
        for _ in 0..576 {
            chain.sample(0.4);
        }
        assert!(chain.sample(0.4).abs() < 0.1);
        chain.configure(0, [0.0; 6]);
        assert!(chain.sample(0.4).abs() < 0.1);
        for _ in 0..576 {
            chain.sample(0.4);
        }
        for x in [-1.2, -0.2, 0.0, 0.155, 0.4] {
            assert_eq!(chain.sample(x), x);
        }
    }

    #[test]
    fn stronger_amps_add_progressively_more_harmonics() {
        // Measure the fifth harmonic over 44 complete periods of A3 after the attack.
        let fifth = |model| {
            let mut chain = Chain::new(48000.0);
            chain.configure(model, [0.5, 0.5, 0.0, 0.0, 0.0, 0.0]);
            let (mut re, mut im) = (0.0, 0.0);
            for i in 0..14400 {
                let phase = TAU * 220.0 * i as f32 / 48000.0;
                let x = chain.sample(0.155 * phase.sin());
                if i >= 4800 {
                    re += x * (5.0 * phase).cos();
                    im += x * (5.0 * phase).sin();
                }
            }
            re.hypot(im) / 4800.0
        };
        let [clean, crunch, heavy] = [1, 2, 3].map(fifth);
        assert!(clean < 0.001 && crunch > 0.003 && heavy > 2.0 * crunch);
    }

    #[test]
    fn full_chain_is_bounded_and_decays_at_different_rates() {
        for rate in [8000.0, 44100.0, 48000.0, 96000.0, 192000.0, 384000.0] {
            let mut chain = Chain::new(rate);
            chain.configure(3, [1.0; 6]);
            let n = (rate * 0.25) as usize;
            let mut energy = 0.0;
            for i in 0..n {
                let x = chain.sample(0.4 * (TAU * 196.0 * i as f32 / rate).sin());
                assert!(x.abs() <= 1.0);
                energy += x * x;
            }
            assert!((0.01..0.2).contains(&(energy / n as f32).sqrt()));
            for _ in 0..n {
                chain.sample(0.0);
            }
            assert!(chain.sample(0.0).abs() < 0.00001);
        }
    }
}
