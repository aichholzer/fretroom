//! A validated permutation visits each stage once. The last three bytes split
//! the order into the common input, two parallel lanes, and the common output.
use super::{cabinet::Cabinet, limit, space::Space, Tone, Voice, FADE_SECONDS};

pub(super) type Route = [u8; 20];
pub(super) const SERIES: Route = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 17, 17,
];
type Stereo = (f32, f32);

fn mix(a: Stereo, b: Stereo, amount: f32) -> Stereo {
    if amount == 0.0 || a == b {
        return a;
    }
    if amount == 1.0 {
        return b;
    }
    let scale = 1.0 - amount;
    (a.0 * scale + b.0 * amount, a.1 * scale + b.1 * amount)
}

#[derive(Clone, Copy)]
struct Patch {
    order: Route,
    blend: f32,
    lanes: [u32; 2],
    stereo: bool,
    pickup: u8,
}

impl Patch {
    fn checked(order: Route, blend: f32) -> Option<Self> {
        let [.., a, b, c] = order;
        if !(0.0..=1.0).contains(&blend) || a > b || b > c || c > 17 {
            return None;
        }
        let mut seen = 0_u32;
        for &id in &order[..17] {
            if id >= 17 || seen & (1 << id) != 0 {
                return None;
            }
            seen |= 1 << id;
        }
        // A delay or reverb before a guitar effect needs two independent voices.
        // Share the original pickup detector up to the first reordered pedal.
        // In the original order, the gate sees the dry guitar on every lane.
        let stereo = order[..14].iter().any(|&id| id >= 14);
        let pickup = order[..8]
            .iter()
            .zip(&SERIES)
            .take_while(|(id, original)| id == original)
            .count() as u8;
        let mask = |start: u8, end: u8| {
            order[start as usize..end as usize]
                .iter()
                .fold(0u32, |bits, id| bits | (1 << id))
        };
        Some(Self {
            order,
            blend,
            lanes: [mask(a, b), mask(b, c)],
            stereo,
            pickup,
        })
    }
}

struct Board {
    voices: [Voice; 2],
    space: Space,
    patch: Patch,
    blend: f32,
    ramp: u32,
}

impl Board {
    fn new(rate: f32, patch: Patch) -> Self {
        Self {
            voices: [Voice::new(rate), Voice::new(rate)],
            space: Space::new(rate),
            patch,
            blend: patch.blend,
            ramp: 0,
        }
    }

    fn reset(&mut self, patch: Patch) {
        self.space.clear();
        for voice in &mut self.voices {
            voice.clear();
        }
        self.patch = patch;
        self.blend = patch.blend;
        self.ramp = 0;
    }

    fn lane(&mut self, mut pair: Stereo, stages: &[u8], tone: &Tone) -> Stereo {
        for &id in stages {
            if id >= 13 {
                pair = self.space.stage(id, pair, tone.space, tone.delay_ms);
            } else {
                let linked = id < self.patch.pickup;
                let l = self.voices[0].stage(id, pair.0, tone, linked);
                let r = if self.patch.stereo {
                    self.voices[1].stage(id, pair.1, tone, linked)
                } else {
                    l
                };
                pair = (l, r);
            }
        }
        pair
    }

    fn sample(&mut self, input: f32, tone: &Tone) -> Stereo {
        if self.ramp > 0 {
            self.blend += (self.patch.blend - self.blend) / self.ramp as f32;
            self.ramp -= 1;
        }
        let order = self.patch.order;
        let [.., a, b, c] = order;
        let dry = (input, input);
        let ceiling = |(l, r)| (limit(l), limit(r));
        if a == c {
            return ceiling(self.lane(dry, &order[..17], tone));
        }
        let [a, b, c] = [a, b, c].map(usize::from);
        let fork = self.lane(dry, &order[..a], tone);
        let path_a = self.lane(fork, &order[a..b], tone);
        let path_b = self.lane(fork, &order[b..c], tone);
        // In a dry/wet blend, give the processed lane its usual ceiling while
        // preserving the original samples all the way to the dry endpoint.
        let [only_a, only_b] = self.patch.lanes.map(|lane| tone.active & !lane == 0);
        let a = if only_a { ceiling(path_a) } else { path_a };
        let b = if only_b { ceiling(path_b) } else { path_b };
        let output = self.lane(mix(a, b, self.blend), &order[c..17], tone);
        if only_a || only_b {
            output
        } else {
            ceiling(output)
        }
    }
}

// Only a change in wiring needs a second board. Preallocate both at init.
// During a crossfade, keep just the last requested patch for the next fade.
pub(super) struct Router {
    boards: [Board; 2],
    active: usize,
    target: Patch,
    duration: u32,
    remaining: u32,
}

impl Router {
    pub(super) fn new(rate: f32) -> Self {
        let target = Patch::checked(SERIES, 0.5).unwrap();
        Self {
            boards: [Board::new(rate, target), Board::new(rate, target)],
            active: 0,
            duration: (rate * FADE_SECONDS) as u32,
            remaining: 0,
            target,
        }
    }

    pub(super) fn clear(&mut self) {
        for board in &mut self.boards {
            board.reset(self.target);
        }
        self.remaining = 0;
    }

    pub(super) fn set(&mut self, order: Route, blend: f32, playing: bool) -> bool {
        let Some(patch) = Patch::checked(order, blend) else {
            return false;
        };
        self.target = patch;
        if playing {
            self.apply();
        } else {
            self.clear();
        }
        true
    }

    fn apply(&mut self) {
        let current = if self.remaining > 0 {
            1 - self.active
        } else {
            self.active
        };
        let board = &mut self.boards[current];
        if board.patch.order == self.target.order {
            if board.patch.blend != self.target.blend {
                board.patch.blend = self.target.blend;
                board.ramp = self.duration;
            }
        } else if self.remaining == 0 {
            self.boards[1 - self.active].reset(self.target);
            self.remaining = self.duration;
        }
    }

    pub(super) fn open_gate(&mut self) {
        for board in &mut self.boards {
            for voice in &mut board.voices {
                voice.pedals.gate = 1.0;
            }
        }
    }

    pub(super) fn cabinet(&self) -> &Cabinet {
        &self.boards[self.active].voices[0].cabinet
    }

    pub(super) fn set_impulse(&mut self, taps: &[f32], playing: bool) {
        for (i, board) in self.boards.iter_mut().enumerate() {
            let running = playing && (i == self.active || self.remaining > 0);
            board.voices[0].cabinet.set(taps, running);
            board.voices[1]
                .cabinet
                .set(taps, running && board.patch.stereo);
        }
    }

    pub(super) fn set_neural(&mut self, weights: &[f32], input: f32, output: f32, playing: bool) {
        for (i, board) in self.boards.iter_mut().enumerate() {
            let running = playing && (i == self.active || self.remaining > 0);
            board.voices[0].neural.set(weights, input, output, running);
            board.voices[1]
                .neural
                .set(weights, input, output, running && board.patch.stereo);
        }
    }

    pub(super) fn sample(&mut self, input: f32, tone: &Tone) -> Stereo {
        let current = self.boards[self.active].sample(input, tone);
        if self.remaining == 0 {
            return current;
        }
        let other = 1 - self.active;
        let next = self.boards[other].sample(input, tone);
        self.remaining -= 1;
        let output = mix(next, current, self.remaining as f32 / self.duration as f32);
        if self.remaining == 0 {
            self.active = other;
            self.apply();
        }
        output
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{init, set_route, Chain, Params, ENGINE};

    const DIRECT: Params = [
        0., 0.5, 0.5, 0., 0., 0., 0., 0., 0.5, 0.5, 0., 0., 0., 0., 0., 0., 0., 0., 0., 0., 0., 0.,
        50., 0.8, 0.8, 0.28, 0.5, 4.8,
    ];

    fn split(a: u8, b: u8, c: u8) -> Route {
        let mut order = SERIES;
        order[17..].copy_from_slice(&[a, b, c]);
        order
    }

    #[test]
    fn invalid_routes_leave_the_previous_patch_intact() {
        init(48000.);
        let valid = split(4, 5, 8);
        let submit = |bytes, blend| {
            ENGINE.with_borrow_mut(|e| e.route = bytes);
            set_route(blend)
        };
        assert_eq!(submit(valid, 0.65), 1);
        for (index, value) in [(0, 1), (16, 17), (8, 255), (17, 6), (18, 9), (19, 18)] {
            let mut bad = valid;
            bad[index] = value;
            assert_eq!(submit(bad, 0.2), 0);
        }
        for value in [f32::NAN, f32::INFINITY, -0.1, 1.1] {
            assert_eq!(submit(SERIES, value), 0);
        }
        ENGINE.with_borrow(|e| {
            let patch = e.chain.as_ref().unwrap().router.target;
            assert_eq!(patch.order, valid);
            assert_eq!(patch.blend, 0.65);
        });
    }

    #[test]
    fn moving_boost_after_the_amp_changes_the_breakup() {
        let mut knobs = DIRECT;
        knobs[0] = 2.0;
        knobs[13] = 1.0;
        let mut before = Chain::new(48000.);
        let mut after = Chain::new(48000.);
        before.configure(knobs);
        after.configure(knobs);
        let mut order = SERIES;
        order.swap(4, 8);
        assert!(after.router.set(order, 0.5, false));
        let mut head = Chain::new(48000.);
        knobs[13] = 0.0;
        head.configure(knobs);
        let mut difference = 0.0;
        for i in 0..4096 {
            let x = (0.04 * i as f32).sin() * 0.12;
            let y = after.sample(x).0;
            assert!((y - 3.0 * head.sample(x).0).abs() < 1e-6);
            difference += (y - before.sample(x).0).abs();
        }
        assert!(difference / 4096.0 > 0.02);
    }

    #[test]
    fn both_lanes_receive_the_same_filtered_input_and_mix_before_tremolo() {
        let mut knobs = DIRECT;
        knobs[3] = 0.8;
        knobs[6] = 0.6;
        knobs[13] = 0.5;
        knobs[14] = 0.9;
        let mut lanes = [0.0, 0.25, 1.0].map(|blend| {
            let mut chain = Chain::new(48000.);
            chain.configure(knobs);
            assert!(chain.router.set(split(4, 5, 6), blend, false));
            chain
        });
        let mut isolated = [14, 13].map(|off| {
            let mut chain = Chain::new(48000.);
            let mut solo = knobs;
            solo[off] = 0.0;
            chain.configure(solo);
            chain
        });
        for i in 0..2048 {
            let input = (0.12 * i as f32).sin() * 0.055;
            let [a, b] = isolated.each_mut().map(|p| p.sample(input).0);
            let [only_a, both, only_b] = lanes.each_mut().map(|p| p.sample(input).0);
            assert_eq!((only_a, only_b), (a, b));
            assert!((both - (0.75 * a + 0.25 * b)).abs() < 1e-6);
        }
    }

    #[test]
    fn a_dry_lane_preserves_loud_samples_across_the_blend() {
        let mut knobs = DIRECT;
        knobs[13] = 1.0;
        let mut chain = Chain::new(48000.);
        chain.configure(knobs);
        let order = split(4, 4, 5);
        for blend in [0.0, 0.2, 0.7, 1.0] {
            assert!(chain.router.set(order, blend, false));
            let expected = (1.0 - blend) * 0.95 + blend * limit(0.95 * 3.0);
            assert_eq!(chain.sample(0.95), (expected, expected));
        }
    }

    #[test]
    fn a_muted_delay_keeps_ringing_and_stays_stereo_through_a_moved_boost() {
        let mut chain = Chain::new(8000.);
        let mut knobs = DIRECT;
        knobs[13] = 0.5;
        knobs[19] = 1.0;
        chain.configure(knobs);
        let mut order = split(4, 5, 5);
        order.swap(4, 14);
        assert!(chain.router.set(order, 1.0, false));
        assert_eq!(chain.sample(0.1), (0.2, 0.2));
        for _ in 1..200 {
            chain.sample(0.0);
        }
        assert!(chain.router.set(order, 0.0, true));
        for _ in 200..400 {
            chain.sample(0.0);
        }
        let (left, right) = chain.sample(0.0);
        assert!(left > 0.1 && right == 0.0);
        for _ in 401..800 {
            chain.sample(0.0);
        }
        let (left, right) = chain.sample(0.0);
        assert!(left.abs() < 1e-6 && right > 0.04);
    }

    #[test]
    fn rapid_edits_finish_on_the_latest_patch_and_reset_keeps_its_cabinet() {
        let mut chain = Chain::new(48000.);
        chain.router.set_impulse(&[0.25], false);
        chain.configure(DIRECT);
        let mut previous = chain.sample(0.4).0;
        for i in 0..63 {
            let order = if i % 2 == 0 { split(8, 9, 9) } else { SERIES };
            assert!(chain.router.set(order, 0.75, true));
            for _ in 0..39 {
                let y = chain.sample(0.4).0;
                assert!((y - previous).abs() < 0.002);
                previous = y;
            }
        }
        for _ in 0..1152 {
            chain.sample(0.4);
        }
        let expected = 0.25 * 0.1 + 0.75 * 0.4;
        assert_eq!(chain.sample(0.4).0, expected);
        chain.clear();
        assert_eq!(chain.sample(0.4).0, expected);
    }
}
