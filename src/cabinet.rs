//! Zero-latency mono cabinet convolution. Each block computes the first taps
//! directly and prepares the FFT contribution for the following block.
use std::f32::consts::TAU;

pub(super) const CAPACITY: usize = 8192;
const BLOCK: usize = 128;
const SIZE: usize = 2 * BLOCK;
const PARTS: usize = CAPACITY / BLOCK - 1;

type Bin = [f32; 2];
type Spectrum = [Bin; BLOCK + 1];
const ZERO: Spectrum = [[0.0; 2]; BLOCK + 1];

struct Fft {
    order: [usize; SIZE],
    roots: [Bin; BLOCK],
}

impl Fft {
    fn new() -> Self {
        Self {
            order: std::array::from_fn(|i| i.reverse_bits() >> (usize::BITS - SIZE.ilog2())),
            roots: std::array::from_fn(|i| {
                let (sin, cos) = (-TAU * i as f32 / SIZE as f32).sin_cos();
                [cos, sin]
            }),
        }
    }

    fn forward(&self, data: &mut [Bin; SIZE]) {
        for (i, &j) in self.order.iter().enumerate() {
            if i < j {
                data.swap(i, j);
            }
        }
        let mut width = 2;
        while width <= SIZE {
            for group in data.chunks_exact_mut(width) {
                let (a, b) = group.split_at_mut(width / 2);
                for (i, (x, y)) in a.iter_mut().zip(b).enumerate() {
                    let [c, s] = self.roots[i * (SIZE / width)];
                    let re = y[0] * c - y[1] * s;
                    let im = y[0] * s + y[1] * c;
                    *y = [x[0] - re, x[1] - im];
                    *x = [x[0] + re, x[1] + im];
                }
            }
            width *= 2;
        }
    }

    fn analyse(&self, signal: &[f32], bins: &mut Spectrum) {
        let mut data = [[0.0; 2]; SIZE];
        for (bin, &sample) in data.iter_mut().zip(signal) {
            bin[0] = sample;
        }
        self.forward(&mut data);
        bins.copy_from_slice(&data[..=BLOCK]);
    }
}

// Both sides of a cabinet change see the same preamp signal. Keep the most
// recent block first in a ring of 50% overlapping input spectra.
struct History {
    samples: [f32; SIZE],
    bins: Box<[Spectrum]>,
    newest: usize,
    valid: usize,
    pos: usize,
}

impl History {
    fn new() -> Self {
        Self {
            samples: [0.0; SIZE],
            bins: vec![ZERO; PARTS].into_boxed_slice(),
            newest: 0,
            valid: 0,
            pos: 0,
        }
    }

    fn clear(&mut self) {
        self.samples.fill(0.0);
        self.pos = 0;
        self.valid = 0;
    }

    fn advance(&mut self, fft: &Fft) {
        self.newest = (self.newest + PARTS - 1) % PARTS;
        self.valid = (self.valid + 1).min(PARTS);
        fft.analyse(&self.samples, &mut self.bins[self.newest]);
        self.samples.copy_within(BLOCK.., 0);
        self.pos = 0;
    }
}

// A path can also include part of the modelled speaker during a crossfade.
struct Kernel {
    model: f32,
    head: [f32; BLOCK],
    tail: Box<[Spectrum]>,
    parts: usize,
    ready: [f32; BLOCK],
}

impl Kernel {
    fn new() -> Self {
        Self {
            model: 1.0,
            head: [0.0; BLOCK],
            tail: vec![ZERO; PARTS].into_boxed_slice(),
            parts: 0,
            ready: [0.0; BLOCK],
        }
    }

    fn load(&mut self, taps: &[f32], fft: &Fft) {
        self.model = if taps.is_empty() { 1.0 } else { 0.0 };
        self.head.fill(0.0);
        for (tap, &x) in self.head.iter_mut().rev().zip(taps) {
            *tap = x;
        }
        let chunks = taps.get(BLOCK..).unwrap_or_default().chunks(BLOCK);
        if self.parts > chunks.len() {
            self.tail[chunks.len()..self.parts].fill(ZERO);
        }
        self.parts = chunks.len();
        for (partition, taps) in self.tail.iter_mut().zip(chunks) {
            fft.analyse(taps, partition);
        }
    }

    fn prepare(&mut self, history: &History, fft: &Fft) {
        let n = self.parts.min(history.valid);
        if n == 0 {
            self.ready.fill(0.0);
            return;
        }
        let mut sum = [[0.0; 2]; SIZE];
        for (i, response) in self.tail[..n].iter().enumerate() {
            let block = &history.bins[(history.newest + i) % PARTS];
            for ((acc, &[a, b]), &[c, d]) in sum.iter_mut().zip(block).zip(response) {
                acc[0] += a * c - b * d;
                acc[1] += a * d + b * c;
            }
        }
        // Conjugate the full spectrum to use the forward FFT for the inverse.
        // Overlap-save discards the first half, which contains circular wrap.
        for k in 1..BLOCK {
            sum[SIZE - k] = sum[k];
            sum[k][1] = -sum[k][1];
        }
        fft.forward(&mut sum);
        for (out, bin) in self.ready.iter_mut().zip(&sum[BLOCK..]) {
            *out = bin[0] / SIZE as f32;
        }
    }

    fn sample(&self, h: &History, modelled: f32) -> f32 {
        if self.model == 1.0 {
            return modelled;
        }
        let recent = &h.samples[h.pos + 1..][..BLOCK];
        let direct: f32 = recent.iter().zip(&self.head).map(|(x, tap)| x * tap).sum();
        direct + self.ready[h.pos] + self.model * modelled
    }

    // If another change arrives mid-fade, collapse the two linear filters
    // at their current weights, including the already computed output block.
    fn blend(&mut self, other: &Self, amount: f32) {
        let mix = |a: &mut f32, b: f32| *a += amount * (b - *a);
        mix(&mut self.model, other.model);
        for (a, &b) in self
            .head
            .iter_mut()
            .zip(&other.head)
            .chain(self.ready.iter_mut().zip(&other.ready))
        {
            mix(a, b);
        }
        self.parts = self.parts.max(other.parts);
        for (a, b) in self.tail[..self.parts].iter_mut().zip(&other.tail) {
            for (x, y) in a.iter_mut().zip(b) {
                mix(&mut x[0], y[0]);
                mix(&mut x[1], y[1]);
            }
        }
    }
}

pub(super) struct Cabinet {
    fft: Fft,
    history: History,
    previous: Kernel,
    current: Kernel,
    duration: u32,
    remaining: u32,
}

impl Cabinet {
    pub(super) fn new(duration: u32) -> Self {
        Self {
            fft: Fft::new(),
            history: History::new(),
            previous: Kernel::new(),
            current: Kernel::new(),
            duration,
            remaining: 0,
        }
    }

    pub(super) fn clear(&mut self) {
        self.history.clear();
        self.current.ready.fill(0.0);
        self.remaining = 0;
    }

    pub(super) fn selected(&self) -> bool {
        self.current.model == 0.0
    }

    pub(super) fn entering_model(&self) -> bool {
        !self.selected() && self.remaining == self.duration && self.previous.model == 0.0
    }

    pub(super) fn set(&mut self, taps: &[f32], playing: bool) {
        if taps.is_empty() && !self.selected() {
            return;
        }
        if self.remaining > 0 {
            let amount = 1.0 - self.remaining as f32 / self.duration as f32;
            self.previous.blend(&self.current, amount);
        } else {
            std::mem::swap(&mut self.previous, &mut self.current);
        }
        self.current.load(taps, &self.fft);
        self.current.prepare(&self.history, &self.fft);
        self.remaining = if playing { self.duration } else { 0 };
    }

    pub(super) fn sample(&mut self, x: f32, modelled: f32) -> f32 {
        let selected = self.selected();
        if self.remaining == 0 && !selected {
            return modelled;
        }

        let h = &mut self.history;
        h.samples[BLOCK + h.pos] = x;
        let mut y = self.current.sample(h, modelled);
        if self.remaining > 0 {
            self.remaining -= 1;
            let old = self.previous.sample(h, modelled);
            y += (old - y) * (self.remaining as f32 / self.duration as f32);
            if self.remaining == 0 && !selected {
                h.clear();
                return modelled;
            }
        }
        h.pos += 1;
        if h.pos == BLOCK {
            h.advance(&self.fft);
            self.current.prepare(h, &self.fft);
            if self.remaining > 0 {
                self.previous.prepare(h, &self.fft);
            }
        }
        y
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(y: f32, reference: f32) {
        assert!((y - reference).abs() < 3e-6, "{y} vs {reference}");
    }

    #[test]
    fn an_impulse_reproduces_all_taps_with_no_added_latency() {
        let taps: Vec<_> = (0..CAPACITY)
            .map(|i| (i as f32 * 0.128).cos() * 0.35)
            .collect();
        for n in [1, BLOCK, BLOCK + 1, BLOCK * 3 + 17, CAPACITY] {
            let mut cab = Cabinet::new(576);
            cab.set(&taps[..n], false);
            // Straddle the block boundary to exercise both halves of overlap-save.
            for i in 0..n + 2 * BLOCK {
                let t = i as isize - (BLOCK as isize - 7);
                let x = if t == 0 { 1.0 } else { 0.0 };
                let expected = taps[..n].get(t as usize).copied().unwrap_or_default();
                near(cab.sample(x, x), expected);
            }
        }
    }

    #[test]
    fn history_wraps_and_matches_direct_convolution() {
        let taps: Vec<_> = (0..731).map(|i| (i as f32 * 0.27).sin() * 0.015).collect();
        let signal: Vec<_> = (0..CAPACITY * 3)
            .map(|i| (i as f32 * 0.125).cos())
            .collect();
        let mut cab = Cabinet::new(576);
        cab.set(&taps, false);
        for (i, &x) in signal.iter().enumerate() {
            let y = cab.sample(x, x);
            if i % 13 == 0 {
                let expected = signal[..=i]
                    .iter()
                    .rev()
                    .zip(&taps)
                    .map(|(x, h)| x * h)
                    .sum();
                near(y, expected);
            }
        }
    }

    #[test]
    fn rapid_retargeting_keeps_the_current_blend_and_pending_tail() {
        let mut cab = Cabinet::new(576);
        let mut a = [0.0; BLOCK * 2 + 2];
        a[0] = 0.3;
        a[BLOCK + 7] = 0.2;
        a[BLOCK * 2 + 1] = -0.1;
        let mut b = [0.0; BLOCK + 1];
        b[0] = -0.4;
        b[BLOCK] = 0.1;
        cab.set(&a, false);
        for _ in 0..511 {
            cab.sample(1.0, 0.9);
        }
        let mut start = 0.4;
        for (ir, end, samples) in [
            (&b[..], -0.3, 47),
            (&a[..], 0.4, 173),
            (&[], 0.9, 253),
            (&b[..], -0.3, 576),
            (&[], 0.9, 576),
        ] {
            cab.set(ir, true);
            for i in 1..=samples {
                let expected = start + (end - start) * (i as f32 / 576.0);
                near(cab.sample(1.0, 0.9), expected);
            }
            start += (end - start) * (samples as f32 / 576.0);
        }
        assert_eq!(cab.sample(1.0, 0.9), 0.9);
    }
}
