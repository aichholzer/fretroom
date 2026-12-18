//! NAM A2-Lite. The weights describe one 48 kHz, three-channel WaveNet stack.
//! Histories, the resampler and both sides of a capture fade belong to a voice.
use super::{Filter, FADE_SECONDS};
use std::f32::consts::{PI, SQRT_2};

pub(super) const WEIGHTS: usize = 1871;
const RATE: f32 = 48_000.;
const DILATIONS: [usize; 23] = [
    1, 3, 7, 17, 41, 101, 239, 1, 3, 7, 17, 41, 101, 239, 1, 13, 1, 3, 7, 17, 41, 101, 239,
];
type Frame = [f32; 3];
type Matrix = [Frame; 3];

#[inline(always)]
fn dot(row: Frame, x: Frame) -> f32 {
    row[0] * x[0] + row[1] * x[1] + row[2] * x[2]
}

struct Layer {
    dilation: usize,
    taps: Box<[Matrix]>,
    history: Box<[Frame]>,
    bias: Frame,
    condition: Frame,
    transform: Matrix,
    offset: Frame,
    idle: Frame,
}

impl Layer {
    fn new(index: usize, dilation: usize) -> Self {
        let width = if index == 14 || index == 15 { 15 } else { 6 };
        let size = (1 + (width - 1) * dilation).next_power_of_two();
        Self {
            dilation,
            taps: vec![[[0.; 3]; 3]; width].into_boxed_slice(),
            history: vec![[0.; 3]; size].into_boxed_slice(),
            bias: [0.; 3],
            condition: [0.; 3],
            transform: [[0.; 3]; 3],
            offset: [0.; 3],
            idle: [0.; 3],
        }
    }

    #[inline]
    fn sample(&mut self, clock: usize, input: f32, x: &mut Frame, sum: &mut Frame) {
        let mask = self.history.len() - 1;
        self.history[clock & mask] = *x;
        let mut pos = clock.wrapping_sub((self.taps.len() - 1) * self.dilation);
        let mut z = [0.; 3];
        for tap in &self.taps {
            let past = self.history[pos & mask];
            pos = pos.wrapping_add(self.dilation);
            for i in 0..3 {
                z[i] += dot(tap[i], past);
            }
        }
        for i in 0..3 {
            let y = z[i] + self.bias[i] + self.condition[i] * input;
            z[i] = if y >= 0. { y } else { y * 0.01 };
            sum[i] += z[i];
        }
        for i in 0..3 {
            x[i] += dot(self.transform[i], z) + self.offset[i];
        }
    }
}

struct Network {
    layers: Box<[Layer]>,
    projection: Frame,
    head: [Frame; 16],
    history: [Frame; 16],
    bias: f32,
    scale: f32,
    clock: usize,
    head_idle: Frame,
    silence: f32,
    input_scale: f32,
    output_scale: f32,
}

impl Network {
    fn new() -> Self {
        let layers = DILATIONS
            .into_iter()
            .enumerate()
            .map(|(i, d)| Layer::new(i, d))
            .collect();
        Self {
            layers,
            projection: [0.; 3],
            head: [[0.; 3]; 16],
            history: [[0.; 3]; 16],
            bias: 0.,
            scale: 0.,
            clock: 0,
            head_idle: [0.; 3],
            silence: 0.,
            input_scale: 1.,
            output_scale: 1.,
        }
    }

    fn load(&mut self, weights: &[f32], input_scale: f32, output_scale: f32) {
        let mut values = weights.iter().copied();
        let mut read = || values.next().unwrap();
        self.projection = std::array::from_fn(|_| read());
        for layer in &mut self.layers {
            // NAM serialises output, input, then tap, from oldest to newest.
            for i in 0..3 {
                for j in 0..3 {
                    for tap in &mut layer.taps {
                        tap[i][j] = read();
                    }
                }
            }
            layer.bias = std::array::from_fn(|_| read());
            layer.condition = std::array::from_fn(|_| read());
            layer.transform = std::array::from_fn(|_| std::array::from_fn(|_| read()));
            layer.offset = std::array::from_fn(|_| read());
        }
        for i in 0..3 {
            for tap in &mut self.head {
                tap[i] = read();
            }
        }
        self.bias = read();
        self.scale = read();
        self.input_scale = input_scale;
        self.output_scale = output_scale;
        // Silence produces a constant at each layer because the network is
        // feed-forward. One pass finds the exact history for a warm start.
        let mut x = [0.; 3];
        let mut sum = [0.; 3];
        for layer in &mut self.layers {
            layer.idle = x;
            layer.history.fill(x);
            layer.sample(0, 0., &mut x, &mut sum);
        }
        self.head_idle = sum;
        self.history.fill(sum);
        self.clock = 0;
        self.silence = self.readout();
    }

    fn reset(&mut self) {
        for layer in &mut self.layers {
            layer.history.fill(layer.idle);
        }
        self.history.fill(self.head_idle);
        self.clock = 0;
    }

    #[inline]
    fn readout(&self) -> f32 {
        let mut out = 0.;
        for (i, tap) in self.head.iter().enumerate() {
            out += dot(*tap, self.history[(self.clock.wrapping_add(i + 1)) & 15]);
        }
        (out + self.bias) * self.scale
    }

    #[inline]
    fn sample(&mut self, input: f32) -> f32 {
        let input = input * self.input_scale;
        let mut x = self.projection.map(|p| p * input);
        let mut sum = [0.; 3];
        for layer in &mut self.layers {
            layer.sample(self.clock, input, &mut x, &mut sum);
        }
        self.history[self.clock & 15] = sum;
        let raw = self.readout();
        self.clock = self.clock.wrapping_add(1);
        let out = (raw - self.silence) * self.output_scale;
        // Keep malformed captures from contaminating downstream delay lines.
        if out.is_finite() {
            out.clamp(-8., 8.)
        } else {
            0.
        }
    }
}

pub(super) struct Neural {
    networks: [Network; 2],
    current: usize,
    queued: Box<[f32]>,
    scales: Option<(f32, f32)>,
    remaining: u32,
    duration: u32,
    rate: f32,
    g: f32,
    filter: Filter,
    phase: f32,
    input: f32,
    previous: f32,
    output: f32,
}

impl Neural {
    pub(super) fn new(rate: f32) -> Self {
        let cutoff = 0.45 * rate.min(RATE) / rate.max(RATE);
        Self {
            networks: [Network::new(), Network::new()],
            current: 0,
            queued: vec![0.; WEIGHTS].into_boxed_slice(),
            scales: None,
            remaining: 0,
            duration: (RATE * FADE_SECONDS) as u32,
            rate,
            g: (PI * cutoff).tan(),
            filter: Filter::default(),
            phase: 0.,
            input: 0.,
            previous: 0.,
            output: 0.,
        }
    }

    fn reset_rate(&mut self) {
        self.filter = Filter::default();
        self.phase = 0.;
        self.input = 0.;
        self.previous = 0.;
        self.output = 0.;
    }

    pub(super) fn reset(&mut self) {
        self.remaining = 0;
        self.reset_rate();
        if let Some((input, output)) = self.scales.take() {
            self.networks[self.current].load(&self.queued, input, output);
        } else if self.networks[self.current].scale != 0. {
            self.networks[self.current].reset();
        }
    }

    pub(super) fn set(&mut self, weights: &[f32], input: f32, output: f32, playing: bool) {
        self.scales = None;
        if weights.is_empty() {
            // The amp mix will release the outgoing voice in configure().
            return;
        }
        self.queued.copy_from_slice(weights);
        self.scales = Some((input, output));
        if !playing {
            self.reset();
        } else {
            self.advance();
        }
    }

    // Finish the current fade before starting the most recent request.
    fn advance(&mut self) {
        if self.remaining == 0 {
            if let Some((input, output)) = self.scales.take() {
                self.current = 1 - self.current;
                self.networks[self.current].load(&self.queued, input, output);
                self.remaining = self.duration;
            }
        }
    }

    #[inline]
    fn step(&mut self, x: f32) -> f32 {
        let y = self.networks[self.current].sample(x);
        if self.remaining == 0 {
            return y;
        }
        self.remaining -= 1;
        let old = self.networks[1 - self.current].sample(x);
        let mix = self.remaining as f32 / self.duration as f32;
        self.advance();
        y + (old - y) * mix
    }

    // Run every capture on its 48 kHz clock. Interpolate at both boundaries
    // and low-pass on the high-rate side before decimation.
    pub(super) fn sample(&mut self, mut x: f32) -> f32 {
        if self.rate == RATE {
            return self.step(x);
        }
        if self.rate > RATE {
            x = self.filter.split(x, self.g, SQRT_2).0;
        }
        self.phase += RATE;
        while self.phase >= self.rate {
            self.phase -= self.rate;
            let sample = x + (self.input - x) * (self.phase / RATE);
            self.previous = self.output;
            self.output = self.step(sample);
            if self.rate < RATE {
                self.output = self.filter.split(self.output, self.g, SQRT_2).0;
            }
        }
        self.input = x;
        self.previous + (self.output - self.previous) * (self.phase / self.rate)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{configure, init, process, reset, set_neural, set_route, ENGINE};

    // Keep one active channel and one kernel tap to make latency, activation,
    // and calibration observable without a dependency on a bundled model.
    fn single_tap(layer: usize, tap: usize, gain: f32) -> [f32; WEIGHTS] {
        let mut weights = [0.; WEIGHTS];
        weights[0] = 1.;
        weights[3 + layer * (54 + 18) + tap] = gain;
        weights[WEIGHTS - 50 + 15] = 1.;
        weights[WEIGHTS - 1] = 1.;
        weights
    }

    #[test]
    fn dilated_layer_and_head_have_independent_histories() {
        let mut weights = single_tap(1, 3, 1.);
        weights[WEIGHTS - 50 + 12] = 0.5;
        weights[WEIGHTS - 2] = 0.125;
        let mut model = Network::new();
        model.load(&weights, 2., 0.5);
        assert_eq!(model.silence, 0.125);
        for i in 0..24 {
            let x = if i == 0 {
                0.2
            } else if i == 1 {
                -0.4
            } else {
                0.
            };
            let expected = match i {
                6 => 0.2,
                7 => -0.004,
                9 => 0.1,
                10 => -0.002,
                _ => 0.,
            };
            assert!((model.sample(x) - expected).abs() < 1e-6);
        }
        model.sample(0.25);
        model.reset();
        assert!((0..24).all(|_| model.sample(0.) == 0.));
    }

    #[test]
    fn neural_clock_tracks_device_time() {
        // Dilation 239 and five samples of lookback give a 1195-frame delay.
        let weights = single_tap(6, 0, 1.);
        for rate in [8000., 22050., 44100., 48000., 96000., 192000., 384000.] {
            let mut model = Neural::new(rate);
            model.set(&weights, 1., 1., false);
            let start = (0..(rate * 0.03) as usize)
                .find(|_| model.sample(0.2) > 0.1)
                .unwrap();
            let delay = 1195. * rate / RATE;
            assert!((start as f32 - delay).abs() < 2.0 + 2.0 * rate / RATE);
            for _ in 0..(rate * 0.002) as usize {
                model.sample(0.2);
            }
            assert!((model.sample(0.2) - 0.2).abs() < 1e-5);
            model.reset();
            assert!((0..128).all(|_| model.sample(0.) == 0.));
        }
    }

    fn last_after(n: usize, x: f32) -> f32 {
        ENGINE.with_borrow_mut(|e| e.audio[..n].fill(x));
        process(n);
        ENGINE.with_borrow(|e| e.audio[n - 1])
    }

    #[test]
    fn capture_gain_rejection_and_bypass() {
        init(RATE);
        ENGINE.with_borrow_mut(|e| {
            e.params.fill(0.);
            e.params[0] = 10.;
            for i in [1, 2, 8, 9] {
                e.params[i] = 0.5;
            }
            e.params[7] = 1.;
            e.neural = single_tap(0, 5, 0.5);
        });
        configure();
        assert_eq!(last_after(1, 0.1), 0.1);
        assert_eq!(set_neural(WEIGHTS, 0.5, 2.), 1);
        for gain in [0., 0.5, 1.] {
            ENGINE.with_borrow_mut(|e| e.params[1] = gain);
            configure();
            reset();
            let expected = 0.05 * 10.0f32.powf(1.8 * (gain - 0.5));
            assert!((last_after(1, 0.1) - expected).abs() < 1e-6);
        }
        let previous = last_after(1, 0.1);
        assert_eq!(set_neural(WEIGHTS - 1, 1., 1.), 0);
        assert_eq!(set_neural(WEIGHTS, f32::NAN, 1.), 0);
        ENGINE.with_borrow_mut(|e| e.neural[0] = f32::INFINITY);
        assert_eq!(set_neural(WEIGHTS, 1., 1.), 0);
        assert_eq!(last_after(1, 0.1), previous);
        assert_eq!(set_neural(0, 1., 1.), 1);
        configure();
        assert!((last_after(1, 0.1) - previous).abs() < 0.005);
        assert_eq!(last_after(576, 0.1), 0.1);
    }

    #[test]
    fn rapid_capture_changes_keep_the_last_model_across_rewiring() {
        init(RATE);
        let switch = |level| {
            ENGINE.with_borrow_mut(|e| {
                e.params.fill(0.);
                e.params[0] = 10.;
                e.params[7] = 1.;
                for i in [1, 2, 8, 9] {
                    e.params[i] = 0.5;
                }
                e.neural = single_tap(0, 5, level);
            });
            assert_eq!(set_neural(WEIGHTS, 1., 1.), 1);
            configure();
        };
        switch(0.2);
        let initial = last_after(1, 0.1);
        switch(1.);
        assert!((last_after(1, 0.1) - initial).abs() < 0.001);
        let mid = last_after(230, 0.1);
        switch(0.4);
        switch(0.6);
        assert!((last_after(1, 0.1) - mid).abs() < 0.001);
        ENGINE.with_borrow_mut(|e| e.route[17..].copy_from_slice(&[8, 9, 9]));
        assert_eq!(set_route(0.5), 1);
        assert!((last_after(640, 0.1) - 0.08).abs() < 1e-6);
        reset();
        assert_eq!(last_after(512, 0.), 0.);
        assert!((last_after(1, 0.1) - 0.08).abs() < 1e-6);
    }
}
