//! Stereo ambience. Each effect keeps the dry stereo pair and feeds its wet path from the midpoint.
use std::f32::consts::TAU;

// Clearing a delay only resets the write head. Old samples stay inaccessible
// until the head wraps and every slot has been written again.
pub(super) struct Line {
    data: Box<[f32]>,
    head: usize,
    full: bool,
}

impl Line {
    pub(super) fn new(samples: f32) -> Self {
        Self {
            data: vec![0.0; samples.round() as usize].into_boxed_slice(),
            head: 0,
            full: false,
        }
    }

    pub(super) fn clear(&mut self) {
        self.head = 0;
        self.full = false;
    }

    pub(super) fn tap(&self, age: usize) -> f32 {
        debug_assert!((1..=self.data.len()).contains(&age));
        if age <= self.head {
            self.data[self.head - age]
        } else if self.full {
            self.data[self.head + self.data.len() - age]
        } else {
            0.0
        }
    }

    fn oldest(&self) -> f32 {
        if self.full {
            self.data[self.head]
        } else {
            0.0
        }
    }

    pub(super) fn push(&mut self, x: f32) {
        self.data[self.head] = x;
        self.head += 1;
        if self.head == self.data.len() {
            self.head = 0;
            self.full = true;
        }
    }
}

fn low_pass(rate: f32, hz: f32) -> f32 {
    1.0 - (-TAU * hz / rate).exp()
}

struct Reverb {
    diffusers: [Line; 3],
    tank: [Line; 8],
    decay: [f32; 8],
    damping: f32,
    filtered: [f32; 8],
    active: bool,
}

impl Reverb {
    fn new(rate: f32, size: f32, seconds: f32, cutoff: f32) -> Self {
        let line = |ms| Line::new(ms * size * rate / 1000.0);
        let tank = [7.91, 9.37, 11.83, 14.57, 16.63, 19.91, 22.79, 25.13].map(line);
        // Each path loses 60 dB in the same time, regardless of length.
        // 1 / sqrt(8) normalises the eight-way Hadamard mix below.
        let decay = tank.each_ref().map(|delay| {
            (-6.908 * delay.data.len() as f32 / (rate * seconds)).exp() / 8.0_f32.sqrt()
        });
        Self {
            diffusers: [1.11, 2.43, 5.17].map(line),
            tank,
            decay,
            damping: low_pass(rate, cutoff),
            filtered: [0.0; 8],
            active: false,
        }
    }

    fn clear(&mut self) {
        if self.active {
            for line in self.tank.iter_mut().chain(&mut self.diffusers) {
                line.clear();
            }
            self.filtered.fill(0.0);
            self.active = false;
        }
    }

    fn mix(&mut self, (l, r): (f32, f32), amount: f32) -> (f32, f32) {
        if amount == 0.0 {
            self.clear();
            return (l, r);
        }
        self.active = true;
        // All-pass sections scatter the attack before it enters the room.
        let mut x = (l + r) * 0.5;
        for line in &mut self.diffusers {
            let delayed = line.oldest();
            let input = x + 0.62 * delayed;
            line.push(input);
            x = delayed - 0.62 * input;
        }

        let mut taps = self.tank.each_ref().map(Line::oldest);
        for width in [1, 2, 4] {
            for block in taps.chunks_exact_mut(width * 2) {
                let (a, b) = block.split_at_mut(width);
                for (p, q) in a.iter_mut().zip(b) {
                    (*p, *q) = (*p + *q, *p - *q);
                }
            }
        }
        for (i, tap) in taps.iter().enumerate() {
            self.filtered[i] += self.damping * (tap - self.filtered[i]);
            self.tank[i].push(x + self.filtered[i] * self.decay[i]);
        }
        // Different orthogonal mixes give the two sides a shared space.
        let dry = 1.0 - 0.25 * amount * amount;
        let wet = 0.105 * amount;
        (dry * l + wet * taps[3], dry * r + wet * taps[5])
    }
}

pub(super) struct Space {
    rate: f32,
    slap: Line,
    low: f32,
    high: f32,
    bass: f32,
    treble: f32,
    echo: [Line; 2],
    repeats: [f32; 2],
    age: usize,
    next: usize,
    fade: f32,
    room: Reverb,
    hall: Reverb,
}

impl Space {
    pub(super) fn new(rate: f32) -> Self {
        Self {
            rate,
            slap: Line::new(rate * 0.094),
            low: low_pass(rate, 135.0),
            high: low_pass(rate, 4300.0),
            bass: 0.0,
            treble: 0.0,
            echo: [Line::new(rate), Line::new(rate)],
            repeats: [0.0; 2],
            age: 0,
            next: 0,
            fade: 0.0,
            room: Reverb::new(rate, 1.0, 0.65, 6300.0),
            hall: Reverb::new(rate, 2.85, 3.1, 3800.0),
        }
    }

    fn clear_slap(&mut self) {
        self.slap.clear();
        self.bass = 0.0;
        self.treble = 0.0;
    }

    fn clear_echo(&mut self) {
        for line in &mut self.echo {
            line.clear();
        }
        self.repeats = [0.0; 2];
        self.age = 0;
        self.next = 0;
    }

    pub(super) fn clear(&mut self) {
        self.clear_slap();
        self.clear_echo();
        self.room.clear();
        self.hall.clear();
    }

    fn ping_pong(&mut self, (l, r): (f32, f32), mix: f32, ms: f32, feedback: f32) -> (f32, f32) {
        if mix == 0.0 {
            self.clear_echo();
            return (l, r);
        }

        // Crossfade two read heads during time edits to keep the pitch steady.
        let time = ms.clamp(50.0, 1000.0) / 1000.0;
        let target = (time * self.rate).round() as usize;
        if self.age == 0 {
            self.age = target;
            self.next = target;
        } else if self.age == self.next && target != self.age {
            self.next = target;
            self.fade = 0.0;
        }
        if self.age != self.next {
            self.fade += 1.0 / (self.rate * 0.018);
            if self.fade >= 1.0 {
                self.age = self.next;
            }
        }
        for (line, repeat) in self.echo.iter().zip(&mut self.repeats) {
            let mut tap = line.tap(self.age);
            if self.age != self.next {
                tap += (line.tap(self.next) - tap) * self.fade;
            }
            *repeat += self.high * (tap - *repeat);
        }
        let [left, right] = self.repeats;
        // Cap regeneration more tightly for long delays to bound the tail.
        let gain = feedback * (0.85 - 0.48 * time);
        self.echo[0].push((l + r) * 0.5 + gain * right);
        self.echo[1].push(gain * left);
        let dry = 1.0 - 0.15 * mix * mix;
        (l * dry + 0.65 * mix * left, r * dry + 0.65 * mix * right)
    }

    pub(super) fn stage(
        &mut self,
        id: u8,
        (l, r): (f32, f32),
        [slap, delay, room, hall, feedback]: [f32; 5],
        delay_ms: f32,
    ) -> (f32, f32) {
        match id {
            13 if slap > 0.0 => {
                let tap = self.slap.oldest();
                let x = (l + r) * 0.5;
                self.bass += self.low * (x - self.bass);
                self.treble += self.high * (x - self.bass - self.treble);
                self.slap.push(self.treble);
                let mix = |x| x + slap * (0.58 * tap - 0.10 * slap * x);
                (mix(l), mix(r))
            }
            13 => {
                self.clear_slap();
                (l, r)
            }
            14 => self.ping_pong((l, r), delay, delay_ms, feedback),
            15 => self.room.mix((l, r), room),
            16 => self.hall.mix((l, r), hall),
            _ => unreachable!(),
        }
    }

    #[cfg(test)]
    fn sample(
        &mut self,
        x: f32,
        [slap, delay, room, hall]: [f32; 4],
        delay_ms: f32,
        feedback: f32,
    ) -> (f32, f32) {
        (13..=16).fold((x, x), |pair, id| {
            self.stage(id, pair, [slap, delay, room, hall, feedback], delay_ms)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ping_pong_alternates_at_the_requested_time() {
        for rate in [8000.0, 44100.0, 48000.0, 96000.0, 384000.0] {
            let mut space = Space::new(rate);
            let step = (rate * 0.125).round() as usize;
            let echo = [0.0, 1.0, 0.0, 0.0];
            space.sample(1.0, echo, 125.0, 1.0);
            for _ in 1..step {
                assert_eq!(space.sample(0.0, echo, 125.0, 1.0), (0.0, 0.0));
            }
            let (first, silent) = space.sample(0.0, echo, 125.0, 1.0);
            assert!(first > 0.0 && silent == 0.0);
            for _ in 1..step {
                assert_eq!(space.sample(0.0, echo, 125.0, 1.0).1, 0.0);
            }
            let (left, right) = space.sample(0.0, echo, 125.0, 1.0);
            assert!(left.abs() < 1e-7 && right > 0.0 && right < first);
        }
    }

    #[test]
    fn hall_and_room_spread_the_sound_and_decay_at_different_rates() {
        let render = |amounts| {
            let mut space = Space::new(24000.0);
            space.sample(1.0, amounts, 400.0, 0.5);
            let mut width = 0.0;
            let mut late = 0.0;
            for i in 1..48000 {
                let (l, r) = space.sample(0.0, amounts, 400.0, 0.5);
                width += (l - r).powi(2);
                if i >= 24000 {
                    late += l * l + r * r;
                }
            }
            assert!(width > 0.01);
            late
        };
        let room = render([0.0, 0.0, 1.0, 0.0]);
        let hall = render([0.0, 0.0, 0.0, 1.0]);
        assert!(room < 1e-6 && hall > 0.0001);
    }

    #[test]
    fn channel_reset_and_pedal_bypass_both_discard_old_audio() {
        let mut space = Space::new(8000.0);
        for reset in [true, false] {
            for i in 0..9000 {
                let x = (i as f32 * 0.3).sin() * 0.2;
                space.sample(x, [1.0; 4], 250.0, 1.0);
            }
            if reset {
                space.clear();
            } else {
                assert_eq!(space.sample(0.1, [0.0; 4], 250.0, 1.0), (0.1, 0.1));
            }
            for i in 0..9000 {
                let time = if i < 100 { 250.0 } else { 1000.0 };
                assert_eq!(space.sample(0.0, [1.0; 4], time, 1.0), (0.0, 0.0));
            }
        }
    }
}
