//! Causal intersample peak protection. Each channel holds the contributions
//! of samples already sent to the device to all remaining interpolated points.
//! Keep every partial sum in range, so stopping at any frame is always safe.

use super::audio_policy::playback::{TRACK_PEAK_CEILING, TRUE_PEAK_CEILING};
use std::f64::consts::PI;

const TAPS: usize = 48;
type Window = [f32; TAPS];

pub(super) struct TruePeak {
    factor: usize,
    kernel: Window,
    future_weight: Window,
    pending: Box<[Window]>,
    tail: usize,
    quiet_limit: f32,
    loud_tail: usize,
}

impl TruePeak {
    pub(super) fn new(channels: usize, hz: u32) -> Self {
        // Match ebur128's 48-tap Hann-windowed sinc and rate bands. The
        // integer phase is already protected by the sample limiter.
        let factor = match hz {
            ..96_000 => 4,
            96_000..192_000 => 2,
            _ => 1,
        };
        let kernel = std::array::from_fn(|i| {
            if i % factor == 0 {
                return 0.0;
            }
            let x = (i as f64 - TAPS as f64 / 2.0) * PI / factor as f64;
            let window = (i as f64 * PI / TAPS as f64).sin().powi(2);
            (window * x.sin() / x) as f32
        });
        // Bound the contribution from the rest of the preview. Only points
        // that can reach the ceiling need an exact scan of the digit prefix.
        let mut future_weight = [0.0; TAPS];
        for i in factor..TAPS {
            future_weight[i] = future_weight[i - factor] + kernel[i - factor].abs();
        }
        // For quiet audio, the maximum absolute coefficient sum over all
        // phases proves even the worst possible alignment cannot clip.
        let phase_bound = future_weight[TAPS - factor..]
            .iter()
            .zip(&kernel[TAPS - factor..])
            .map(|(sum, last)| sum + last.abs())
            .fold(1.0, f32::max);
        Self {
            factor,
            kernel,
            future_weight,
            pending: vec![[0.0; TAPS]; channels].into_boxed_slice(),
            tail: 0,
            quiet_limit: TRACK_PEAK_CEILING / (phase_bound + TAPS as f32 * f32::EPSILON),
            loud_tail: 0,
        }
    }

    pub(super) fn preview_frames(&self) -> usize {
        if self.factor == 1 {
            0
        } else {
            TAPS / self.factor - 1
        }
    }

    pub(super) fn copy_history(&mut self, other: &Self) {
        self.pending.copy_from_slice(&other.pending);
        self.tail = other.tail;
        self.loud_tail = other.loud_tail;
    }

    // Find the largest linked gain for a single track.
    pub(super) fn limit(&self, samples: &[f32], mut gain: f32, ceiling: f32) -> f32 {
        if self.tail == 0
            || gain == 0.0
            || (self.loud_tail == 0 && samples.iter().all(|x| x.abs() * gain <= self.quiet_limit))
        {
            return gain;
        }
        for (&sample, history) in samples.iter().zip(&self.pending) {
            if sample == 0.0 {
                continue;
            }
            for (&prior, &weight) in history.iter().zip(&self.kernel) {
                let delta = weight * sample;
                let point = prior + delta * gain;
                if point.abs() > ceiling && delta != 0.0 {
                    gain = gain.min(((ceiling.copysign(point) - prior) / delta).max(0.0));
                }
            }
        }
        gain
    }

    // Reserve every prefix of the digit's next few samples. Even if it is
    // stopped mid-window, the sum of already emitted frames must remain safe.
    pub(super) fn reserve_digit(
        &self,
        cue: &[f32],
        ticks: &[f32],
        future: &[f32],
        mut gain: f32,
    ) -> f32 {
        if self.factor == 1 || gain == 0.0 {
            return gain;
        }
        let peak = future.iter().fold(0.0_f32, |p, x| p.max(x.abs()));
        if self.loud_tail == 0
            && peak <= self.quiet_limit
            && cue
                .iter()
                .zip(ticks)
                .all(|(x, d)| (x * gain + d).abs() <= self.quiet_limit)
        {
            return gain;
        }
        let width = cue.len();
        for (ch, &sample) in cue.iter().enumerate() {
            if sample == 0.0 {
                continue;
            }
            for (i, &weight) in self.kernel.iter().enumerate() {
                if weight == 0.0 {
                    continue;
                }
                let delta = weight * sample;
                let mut base = self.pending[ch][i] + weight * ticks[ch];
                if (base + delta * gain).abs() + self.future_weight[i] * peak <= TRUE_PEAK_CEILING {
                    continue;
                }
                // Only the boundary in the direction of the cue can bind.
                let mut room = TRUE_PEAK_CEILING - base * delta.signum();
                let mut j = i;
                for digit in future.chunks_exact(width) {
                    if j < self.factor {
                        break;
                    }
                    j -= self.factor;
                    base += self.kernel[j] * digit[ch];
                    room = room.min(TRUE_PEAK_CEILING - base * delta.signum());
                }
                gain = gain.min((room / delta.abs()).max(0.0));
            }
        }
        gain
    }

    pub(super) fn advance(&mut self, frame: &[f32]) {
        if self.factor == 1 {
            return;
        }
        let peak = frame.iter().fold(0.0_f32, |p, x| p.max(x.abs()));
        if peak == 0.0 {
            if self.tail == 0 {
                return;
            }
            self.tail -= 1;
        } else {
            self.tail = TAPS / self.factor - 1;
        }
        self.loud_tail = if peak > self.quiet_limit {
            self.tail
        } else {
            self.loud_tail.saturating_sub(1)
        };
        let end = TAPS - self.factor;
        for (&sample, history) in frame.iter().zip(&mut self.pending) {
            for i in 0..end {
                history[i] = history[i + self.factor] + self.kernel[i + self.factor] * sample;
            }
        }
    }
}
