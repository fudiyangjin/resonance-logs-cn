//! Two single-voice tracks feeding one device-format source. Scheduling stays
//! on the playback worker. This source never queues digits or waits for data.

use std::collections::VecDeque;
use std::sync::Arc;
use std::sync::atomic::{AtomicU8, AtomicU32, Ordering};
use std::time::Duration;

use parking_lot::Mutex;
use rodio::source::UniformSourceIterator;
use rodio::{ChannelCount, SampleRate, Source};

use super::audio_policy::playback::*;
use super::true_peak::TruePeak;

struct Clip {
    source: Box<dyn Iterator<Item = f32> + Send>,
    buffered: VecDeque<f32>,
}

fn clean(sample: f32) -> f32 {
    if sample.is_finite() {
        sample.clamp(-1.0, 1.0)
    } else {
        0.0
    }
}

const IDLE: u8 = 0;
const PENDING: u8 = 1;
const PLAYING: u8 = 2;

#[derive(Clone, Copy, PartialEq)]
enum Frame {
    Silent,
    First,
    Continuing,
}

/// One worker publishes replacements. Only the audio thread reads them.
/// A pending clip counts as busy before its first frame reaches the device.
#[derive(Default)]
pub(super) struct Track {
    state: AtomicU8,
    pending: Mutex<Option<Clip>>,
    preview_samples: usize,
}

impl Track {
    pub(super) fn busy(&self) -> bool {
        self.state.load(Ordering::Acquire) != IDLE
    }

    fn replace(&self, clip: Clip) {
        let mut pending = self.pending.lock();
        *pending = Some(clip);
        self.state.store(PENDING, Ordering::Release);
    }

    pub(super) fn stop(&self) {
        let mut pending = self.pending.lock();
        *pending = None;
        self.state.store(IDLE, Ordering::Release);
    }

    fn read(&self, current: &mut Option<Clip>, frame: &mut [f32]) -> Frame {
        let state = self.state.load(Ordering::Acquire);
        match state {
            IDLE => {
                if current.is_some() {
                    *current = None;
                }
                return Frame::Silent;
            }
            PENDING => {
                // The worker can still be publishing a newer clip or a stop.
                // Leave this frame silent if it is busy.
                let Some(mut pending) = self.pending.try_lock() else {
                    return Frame::Silent;
                };
                let Some(clip) = pending.take() else {
                    return Frame::Silent;
                };
                self.state.store(PLAYING, Ordering::Release);
                drop(pending);
                *current = Some(clip);
            }
            _ => {}
        }
        let Some(source) = current else {
            return Frame::Silent;
        };
        for sample in frame {
            let Some(value) = source.buffered.pop_front().or_else(|| source.source.next()) else {
                // A replacement published during the last frame must survive.
                let _ =
                    self.state
                        .compare_exchange(PLAYING, IDLE, Ordering::AcqRel, Ordering::Acquire);
                *current = None;
                return Frame::Silent;
            };
            *sample = clean(value);
        }
        if state == PENDING {
            Frame::First
        } else {
            Frame::Continuing
        }
    }
}

pub(super) struct VoiceTracks {
    pub cue: Track,
    pub digit: Track,
    channels: ChannelCount,
    rate: SampleRate,
    gain: AtomicU32,
}

impl VoiceTracks {
    pub(super) fn set_volume(&self, volume: f32) {
        self.gain
            .store(playback_gain(volume).to_bits(), Ordering::Relaxed);
    }

    pub(super) fn start(
        &self,
        track: &Track,
        source: impl Source + Send + 'static,
        can_start: impl FnOnce() -> bool,
    ) -> bool {
        let clip = UniformSourceIterator::new(source, self.channels, self.rate);
        if !can_start() {
            return false;
        }
        track.replace(Clip {
            source: Box::new(clip.fuse()),
            buffered: VecDeque::with_capacity(track.preview_samples),
        });
        true
    }
}

// Link all channels of one track, but never let a loud cue turn down a digit.
// Limit the first transient immediately and restore the boost smoothly.
struct BoostLimiter {
    available: f32,
    recovery: f32,
    peaks: TruePeak,
}

impl BoostLimiter {
    fn new(channels: usize, rate: SampleRate) -> Self {
        Self {
            available: MAX_GAIN,
            recovery: (MAX_GAIN - 1.0) / (LIMITER_RECOVERY_SEC * rate.get() as f32),
            peaks: TruePeak::new(channels, rate.get()),
        }
    }

    fn apply(&mut self, samples: &mut [f32], frame: Frame, requested: f32) {
        if frame == Frame::Silent {
            samples.fill(0.0);
            self.peaks.advance(samples);
            return;
        }
        self.available = if frame == Frame::First {
            MAX_GAIN
        } else {
            (self.available + self.recovery).min(MAX_GAIN)
        };
        let peak = samples.iter().fold(0.0_f32, |p, x| p.max(x.abs()));
        if peak * requested.min(self.available) > SAMPLE_CEILING {
            self.available = SAMPLE_CEILING / peak;
        }
        let requested = requested.min(self.available);
        let gain = self.peaks.limit(samples, requested, TRACK_PEAK_CEILING);
        if gain < requested {
            self.available = gain;
        }
        for sample in &mut *samples {
            *sample *= gain;
        }
        self.peaks.advance(samples);
    }
}

// Forecast from the current in-memory clip without committing playback.
// The raw frames belong to the clip, so stop/replacement immediately
// invalidates them. Recompute the forecast when the slider changes.
struct DigitPreview {
    limiter: BoostLimiter,
    gain: f32,
    samples: Box<[f32]>,
    used: usize,
}

impl DigitPreview {
    fn read(&mut self, clip: &mut Clip, actual: &BoostLimiter, gain: f32, width: usize) -> &[f32] {
        if self.used == 0 || self.gain != gain {
            self.limiter.available = actual.available;
            self.limiter.peaks.copy_history(&actual.peaks);
            self.gain = gain;
            self.used = 0;
        } else {
            self.samples.copy_within(width..self.used, 0);
            self.used -= width;
        }
        while clip.buffered.len() < self.samples.len() {
            let Some(x) = clip.source.next() else {
                break;
            };
            clip.buffered.push_back(clean(x));
        }
        while self.used + width <= clip.buffered.len() {
            let frame = &mut self.samples[self.used..self.used + width];
            for (i, x) in frame.iter_mut().enumerate() {
                *x = clip.buffered[self.used + i];
            }
            self.limiter.apply(frame, Frame::Continuing, gain);
            self.used += width;
        }
        &self.samples[..self.used]
    }
}

struct Envelope {
    gain: f32,
    protection: f32,
    attack: f32,
    release: f32,
    hold: u32,
    hold_frames: u32,
}

impl Envelope {
    fn new(rate: SampleRate) -> Self {
        let hz = rate.get() as f32;
        Self {
            gain: 1.0,
            protection: 1.0,
            attack: (1.0 - DUCK) / (ATTACK_SEC * hz),
            release: 1.0 / (RELEASE_SEC * hz),
            hold: 0,
            // Bridge speech zero crossings, independently of countdown ownership.
            hold_frames: (HOLD_SEC * hz).ceil() as u32,
        }
    }

    fn reset(&mut self) {
        self.hold = 0;
        self.gain = 1.0;
        self.protection = 1.0;
    }

    fn detect(&mut self, frame: Frame, digit: &[f32]) {
        if frame != Frame::Continuing {
            self.hold = 0;
        }
        if frame != Frame::Silent && digit.iter().any(|x| x.abs() >= DIGIT_GATE) {
            self.hold = self.hold_frames;
        }
        if self.hold > 0 {
            self.hold -= 1;
            self.gain = (self.gain - self.attack).max(DUCK);
        } else {
            self.gain = (self.gain + (1.0 - DUCK) * self.release).min(1.0);
        }
    }

    fn mix_gain(&mut self, cue: &[f32], digit: &[f32], ceiling: f32) -> f32 {
        // Enforce the sample ceiling even on the very first overlapping
        // transient. Attenuate only the cue, with one gain for all channels.
        self.protection = (self.protection + self.release).min(1.0);
        for (&speech, &tick) in cue.iter().zip(digit) {
            if speech != 0.0 && (speech * self.protection + tick).abs() > ceiling {
                self.protection = (ceiling - speech.signum() * tick).max(0.0) / speech.abs();
            }
        }
        self.gain.min(self.protection)
    }
}

pub(super) struct VoiceMix {
    tracks: Arc<VoiceTracks>,
    cue: Option<Clip>,
    digit: Option<Clip>,
    envelope: Envelope,
    cue_limiter: BoostLimiter,
    digit_limiter: BoostLimiter,
    preview: DigitPreview,
    peaks: TruePeak,
    #[cfg(test)]
    reductions: (u64, u64),
    output: Box<[f32]>,
    ticks: Box<[f32]>,
    channel: usize,
}

impl VoiceMix {
    pub(super) fn new(channels: ChannelCount, rate: SampleRate) -> (Arc<VoiceTracks>, Self) {
        let width = usize::from(channels.get());
        let peaks = TruePeak::new(width, rate.get());
        let preview_samples = width * peaks.preview_frames();
        let tracks = Arc::new(VoiceTracks {
            cue: Track::default(),
            digit: Track {
                preview_samples,
                ..Track::default()
            },
            channels,
            rate,
            gain: AtomicU32::new(playback_gain(1.0).to_bits()),
        });
        let source = Self {
            tracks: tracks.clone(),
            cue: None,
            digit: None,
            envelope: Envelope::new(rate),
            cue_limiter: BoostLimiter::new(width, rate),
            digit_limiter: BoostLimiter::new(width, rate),
            preview: DigitPreview {
                limiter: BoostLimiter::new(width, rate),
                samples: vec![0.0; preview_samples].into_boxed_slice(),
                gain: 0.0,
                used: 0,
            },
            peaks,
            #[cfg(test)]
            reductions: (0, 0),
            output: vec![0.0; width].into_boxed_slice(),
            ticks: vec![0.0; width].into_boxed_slice(),
            channel: width,
        };
        (tracks, source)
    }

    #[cfg(test)]
    pub(super) fn peak_reductions(&self) -> (u64, u64) {
        self.reductions
    }

    fn render_frame(&mut self) {
        let speech = self.tracks.cue.read(&mut self.cue, &mut self.output);
        let digit = self.tracks.digit.read(&mut self.digit, &mut self.ticks);
        if digit != Frame::Continuing || speech == Frame::Silent {
            self.preview.used = 0;
        }
        if speech == Frame::Silent && digit == Frame::Silent {
            self.output.fill(0.0);
            self.cue_limiter.peaks.advance(&self.output);
            self.digit_limiter.peaks.advance(&self.output);
            self.peaks.advance(&self.output);
            return;
        }
        if speech == Frame::First {
            self.envelope.reset();
        }
        // Detect activity at device rate before the slider or either limiter.
        self.envelope.detect(digit, &self.ticks);
        let gain = f32::from_bits(self.tracks.gain.load(Ordering::Relaxed));
        self.cue_limiter.apply(&mut self.output, speech, gain);
        self.digit_limiter.apply(&mut self.ticks, digit, gain);
        // Prior mixed frames can constrain even a digit played on its own.
        // Reserve its full safe range before allocating the rest to speech.
        // Allow for a different addition order in the forecast and output.
        let tick_gain = self
            .peaks
            .limit(&self.ticks, 1.0, TRUE_PEAK_CEILING + FORECAST_TOLERANCE);
        if tick_gain < 1.0 {
            #[cfg(test)]
            {
                self.reductions.1 += 1;
            }
            for x in &mut self.ticks {
                *x *= tick_gain;
            }
            self.output.fill(0.0);
        }
        let requested = self
            .envelope
            .mix_gain(&self.output, &self.ticks, SAMPLE_CEILING);
        let allowed = if speech == Frame::Silent {
            requested
        } else if digit == Frame::Silent {
            self.peaks.limit(&self.output, requested, TRUE_PEAK_CEILING)
        } else {
            let future = self.preview.read(
                self.digit.as_mut().unwrap(),
                &self.digit_limiter,
                gain,
                self.ticks.len(),
            );
            self.peaks
                .reserve_digit(&self.output, &self.ticks, future, requested)
        };
        if allowed < requested {
            #[cfg(test)]
            {
                self.reductions.0 += 1;
            }
            self.envelope.protection = allowed;
        }
        for (speech, &tick) in self.output.iter_mut().zip(&self.ticks) {
            *speech = *speech * allowed + tick;
        }
        self.peaks.advance(&self.output);
    }
}

impl Iterator for VoiceMix {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        if self.channel == self.output.len() {
            self.render_frame();
            self.channel = 0;
        }
        let sample = self.output[self.channel];
        self.channel += 1;
        Some(sample)
    }
}

impl Source for VoiceMix {
    fn current_span_len(&self) -> Option<usize> {
        None
    }
    fn channels(&self) -> ChannelCount {
        self.tracks.channels
    }
    fn sample_rate(&self) -> SampleRate {
        self.tracks.rate
    }
    fn total_duration(&self) -> Option<Duration> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;

    fn mixer(channels: u16, rate: u32) -> (Arc<VoiceTracks>, VoiceMix) {
        VoiceMix::new(
            ChannelCount::new(channels).unwrap(),
            SampleRate::new(rate).unwrap(),
        )
    }

    fn clip(data: Vec<f32>) -> SamplesBuffer {
        SamplesBuffer::new(
            ChannelCount::new(1).unwrap(),
            SampleRate::new(24_000).unwrap(),
            data,
        )
    }

    #[test]
    fn moving_the_slider_cannot_turn_digit_noise_into_an_announcement() {
        let (tracks, mut mix) = mixer(1, 24_000);
        let tone = |amplitude| {
            clip(
                (0..4800)
                    .map(|i| amplitude * (std::f32::consts::TAU * (i % 24) as f32 / 24.0).sin())
                    .collect(),
            )
        };
        assert!(tracks.start(&tracks.cue, tone(0.20), || true));
        assert!(tracks.start(&tracks.digit, tone(0.004), || true));
        for (volume, expected) in [(0.85, 0.2805), (0.90, 0.306)] {
            tracks.set_volume(volume);
            let peak = mix
                .by_ref()
                .take(2400)
                .skip(2160)
                .fold(0f32, |p, x| p.max(x.abs()));
            assert!((peak - expected).abs() < 1e-6, "{volume}: {peak}");
        }
    }

    #[test]
    fn high_level_inputs_do_not_drop_at_unity_gain() {
        let mut previous = [0.0; 2];
        for volume in [0.5, 0.65, 0.7, 0.75, 0.85, 0.9, 1.0] {
            let (tracks, mut mix) = mixer(1, 24_000);
            tracks.set_volume(volume);
            assert!(tracks.start(&tracks.cue, clip(vec![0.98, 0.1]), || true));
            for old in &mut previous {
                let value = mix.next().unwrap();
                assert!(value >= *old, "{volume}: {value} < {old}");
                *old = value;
            }
        }
    }

    #[test]
    fn digit_preview_tracks_live_volume_and_cannot_replay_stopped_samples() {
        let (tracks, mut mix) = mixer(1, 24_000);
        let cue = clip(vec![0.0; 128]);
        assert!(tracks.start(&tracks.cue, cue, || true));
        let digit = |level| tracks.start(&tracks.digit, clip(vec![level; 64]), || true);
        assert!(digit(0.1));
        for (volume, gain) in [(0.5, 0.5), (0.0, 0.0), (1.0, 1.75)] {
            tracks.set_volume(volume);
            assert_eq!(mix.next(), Some(0.1 * gain));
            assert!(mix.preview.used > 0);
            assert_eq!(mix.preview.samples[0], 0.1 * gain);
        }
        assert!(digit(-0.125));
        assert_eq!(mix.next(), Some(-0.125 * 1.75));
        tracks.digit.stop();
        assert_eq!(mix.next(), Some(0.0));
        assert!(tracks.start(&tracks.digit, clip(vec![0.25, -0.25]), || true));
        assert_eq!(mix.next(), Some(0.25 * 1.75));
        assert!(tracks.digit.busy());
        assert_eq!(mix.next(), Some(-0.25 * 1.75));
        assert_eq!(mix.next(), Some(0.0));
        assert!(!tracks.digit.busy());
    }

    #[test]
    fn true_peak_history_survives_replacement_mute_and_abrupt_stops() {
        use rand::{Rng, SeedableRng};

        for hz in [24_000, 48_000, 96_000] {
            let (tracks, mut mix) = mixer(2, hz);
            let mut rng = rand::rngs::StdRng::seed_from_u64(42);
            let mut audio = Vec::new();
            for i in 0..128 {
                let track = if i % 2 == 0 {
                    &tracks.cue
                } else {
                    &tracks.digit
                };
                if i % 5 == 0 {
                    track.stop();
                } else {
                    let samples = (0..80)
                        .map(|_| rng.random_range(-1.0..=1.0))
                        .collect::<Vec<f32>>();
                    let clip = SamplesBuffer::new(mix.channels(), mix.sample_rate(), samples);
                    assert!(tracks.start(track, clip, || true));
                }
                let volume = [1.0, 0.7, 0.0, 0.9, 1.0, 0.5][i % 6];
                tracks.set_volume(volume);
                let before = audio.len();
                audio.extend(mix.by_ref().take(2 * (1 + i % 31)));
                if volume == 0.0 {
                    assert!(audio[before..].iter().all(|x| *x == 0.0));
                }
            }
            tracks.cue.stop();
            tracks.digit.stop();
            audio.extend(mix.take(48));
            assert!(audio.iter().all(|x| x.abs() <= SAMPLE_CEILING + 1e-6));
            let mut meter = ebur128::EbuR128::new(2, hz, ebur128::Mode::TRUE_PEAK).unwrap();
            meter.add_frames_f32(&audio).unwrap();
            for ch in 0..2 {
                assert!(meter.true_peak(ch).unwrap() <= 1.0, "{hz}, channel {ch}");
            }
        }
    }

    #[test]
    fn sample_safe_transients_are_true_peak_safe_at_the_device() {
        for hz in [24_000, 44_100, 48_000, 96_000, 192_000] {
            for (speech, digit) in [(0.53, 0.0), (0.0, 0.53), (0.26, 0.27)] {
                let (tracks, mut mix) = mixer(2, hz);
                let transient = |level: f32| {
                    let samples = [1., 1., -1., -1.]
                        .into_iter()
                        .cycle()
                        .take(66)
                        .flat_map(|x| [x * level, x * level * -0.5])
                        .collect::<Vec<_>>();
                    SamplesBuffer::new(mix.channels(), mix.sample_rate(), samples)
                };
                if speech != 0.0 {
                    assert!(tracks.start(&tracks.cue, transient(speech), || true));
                }
                if digit != 0.0 {
                    assert!(tracks.start(&tracks.digit, transient(digit), || true));
                }
                let audio: Vec<_> = mix.by_ref().take(2 * (66 + 24)).collect();
                assert!(audio[0] > 0.9);
                assert!(
                    audio
                        .chunks_exact(2)
                        .all(|x| (x[0] * 0.5 + x[1]).abs() < 1e-6)
                );
                assert!(audio[132..].iter().all(|&x| x == 0.0));
                let mut meter = ebur128::EbuR128::new(2, hz, ebur128::Mode::TRUE_PEAK).unwrap();
                meter.add_frames_f32(&audio).unwrap();
                for ch in 0..2 {
                    let peak = meter.true_peak(ch).unwrap();
                    assert!(peak <= 1.0, "{hz} Hz, {speech} + {digit}: {peak}");
                }
            }
        }
    }

    #[test]
    fn idle_and_solo_tracks_match_rodio_at_device_rate_with_one_volume_control() {
        for hz in [24_000, 44_100, 48_000] {
            for (volume, gain) in [(0.0, 0.0), (0.5, 0.5), (0.7, 1.0), (0.9, 1.5), (1.0, 1.75)] {
                let (tracks, mut mix) = mixer(2, hz);
                tracks.set_volume(volume);
                for input in [&tracks.cue, &tracks.digit] {
                    assert!(mix.by_ref().take(12).all(|x| x == 0.0));
                    let data = clip(vec![-0.25, 0.125, 0.5, 0.0, -0.5, 0.3]);
                    let expected =
                        UniformSourceIterator::new(data.clone(), mix.channels(), mix.sample_rate());
                    assert!(tracks.start(input, data, || true));
                    assert!(input.busy());
                    for value in expected {
                        assert_eq!(mix.next(), Some(value * gain));
                    }
                    assert_eq!(mix.next(), Some(0.0));
                    assert_eq!(mix.next(), Some(0.0));
                    assert!(!input.busy());
                }
            }
        }
    }

    #[test]
    fn boosted_peaks_preserve_stereo_balance_and_recover_before_the_next_clip() {
        for hz in [24_000, 44_100, 48_000] {
            let (tracks, mut mix) = mixer(2, hz);
            let stereo = |samples| SamplesBuffer::new(mix.channels(), mix.sample_rate(), samples);
            let mut input = vec![-1.0, 0.5];
            input.extend(vec![0.25; hz as usize / 10]);
            let input = stereo(input);
            assert!(tracks.start(&tracks.cue, input, || true));
            assert_eq!(mix.next(), Some(-SAMPLE_CEILING));
            assert_eq!(mix.next(), Some(SAMPLE_CEILING * 0.5));
            let recovery: Vec<_> = mix.by_ref().take(hz as usize / 16).collect();
            assert!(
                recovery
                    .windows(2)
                    .all(|x| x[1] >= x[0] && x[1] - x[0] < 0.001)
            );
            assert_eq!(recovery.last(), Some(&(0.25 * 1.75)));
        }
    }

    #[test]
    fn boosted_digit_keeps_priority_and_replacements_reset_the_limiter() {
        let (tracks, mut mix) = mixer(1, 24_000);
        assert!(tracks.start(&tracks.cue, clip(vec![0.5; 32]), || true));
        assert!(tracks.start(&tracks.digit, clip(vec![1.0; 32]), || true));
        assert_eq!(mix.next(), Some(SAMPLE_CEILING));
        tracks.cue.stop();
        assert!(tracks.start(&tracks.digit, clip(vec![0.25; 32]), || true));
        assert_eq!(mix.next(), Some(0.25 * 1.75));
        tracks.set_volume(f32::NAN);
        assert_eq!(mix.next(), Some(0.0));
        tracks.set_volume(0.5);
        assert_eq!(mix.next(), Some(0.125));
    }

    #[test]
    fn even_the_first_peak_is_safe_and_stereo_gain_is_linked() {
        let rate = SampleRate::new(48_000).unwrap();
        for sign in [-1.0, 1.0] {
            let mut envelope = Envelope::new(rate);
            let cue = [0.8 * sign, 0.4];
            let gain = envelope.mix_gain(&cue, &[0.8 * sign, 0.0], 1.0);
            assert_eq!(cue[0] * gain + 0.8 * sign, sign);
            assert!((cue[1] * gain - 0.1).abs() < 1e-6);
            assert_eq!(
                Envelope::new(rate).mix_gain(&[-0.8 * sign], &[0.8 * sign], 1.0),
                1.0
            );
        }
    }

    #[test]
    fn audible_digits_duck_speech_and_silent_gaps_release_it() {
        let (tracks, mut mix) = mixer(1, 24_000);
        tracks.set_volume(0.7);
        let mut ticks = vec![0.0; 6_000];
        ticks[1_000..2_000].fill(0.25);
        ticks[1_400] = 0.0; // A zero crossing should not lift the underlying speech.
        assert!(tracks.start(&tracks.cue, clip(vec![0.5; ticks.len()]), || true));
        assert!(tracks.start(&tracks.digit, clip(ticks.clone()), || true));
        let cue: Vec<_> = mix
            .by_ref()
            .zip(ticks)
            .map(|(out, digit)| out - digit)
            .collect();
        assert!(cue[..1_000].iter().all(|x| *x == 0.5));
        assert!(cue[1_000..1_120].windows(2).all(|s| s[1] <= s[0]));
        assert!(
            cue[1_121..2_000]
                .iter()
                .all(|v| (*v - 0.5 * DUCK).abs() < 1e-6)
        );
        assert!(cue[2_000..4_000].windows(2).all(|s| s[1] >= s[0]));
        assert!(cue[4_000..].iter().all(|v| *v == 0.5));
    }

    #[test]
    fn replacement_cancel_and_volume_changes_take_effect_at_frame_boundaries() {
        let (tracks, mut mix) = mixer(2, 24_000);
        let play_digit = |n| tracks.start(&tracks.digit, clip(vec![n; 2048]), || true);
        assert!(play_digit(0.2));
        assert!(play_digit(0.5));
        assert_eq!(mix.next(), Some(0.875));
        assert!(play_digit(-0.25));
        tracks.set_volume(0.5);
        assert_eq!(mix.next(), Some(0.875));
        assert!(!tracks.start(&tracks.digit, clip(vec![0.1]), || false));
        assert_eq!(mix.next(), Some(-0.125));
        assert_eq!(mix.next(), Some(-0.125));
        assert!(tracks.start(&tracks.cue, clip(vec![0.25; 4096]), || true));
        assert!(mix.by_ref().take(600).all(|x| x < 0.0));
        tracks.digit.stop();
        assert!(!tracks.digit.busy());
        assert!(tracks.cue.busy());
        let after = mix.by_ref().take(3_000).last();
        assert_eq!(after, Some(0.125));
        tracks.cue.stop();
        assert_eq!(mix.next(), Some(0.0));
        assert!(!tracks.cue.busy());
        assert!(play_digit(0.5));
        tracks.digit.stop();
        assert!(mix.take(64).all(|sample| sample == 0.0));
    }

    #[test]
    fn in_flight_replacement_never_blocks_and_new_cues_do_not_inherit_ducking() {
        let (tracks, mut mix) = mixer(1, 24_000);
        let cue = || tracks.start(&tracks.cue, clip(vec![0.25; 1_000]), || true);
        assert!(cue());
        let publishing = tracks.cue.pending.lock();
        assert_eq!(mix.next(), Some(0.0));
        assert!(tracks.cue.busy());
        drop(publishing);
        assert_eq!(mix.next(), Some(0.25 * 1.75));
        assert!(tracks.start(&tracks.digit, clip(vec![0.2; 1_000]), || true));
        let _ = mix.by_ref().nth(200);
        tracks.digit.stop();
        tracks.cue.stop();
        assert!(cue());
        assert_eq!(mix.next(), Some(0.25 * 1.75));
    }

    #[test]
    fn non_finite_input_and_overload_cannot_escape_to_the_device() {
        let (tracks, mut mix) = mixer(1, 24_000);
        let samples = vec![f32::NAN, f32::INFINITY, 2.5, -3.0, 0.0];
        assert!(tracks.start(&tracks.cue, clip(samples.clone()), || true));
        assert!(tracks.start(&tracks.digit, clip(samples), || true));
        let (clean_tracks, clean_mix) = mixer(1, 24_000);
        for track in [&clean_tracks.cue, &clean_tracks.digit] {
            let finite = clip(vec![0., 0., 1., -1., 0.]);
            assert!(clean_tracks.start(track, finite, || true));
        }
        let out: Vec<_> = mix.by_ref().take(5).collect();
        assert_eq!(out, clean_mix.take(5).collect::<Vec<_>>());
        assert_eq!(out[2], SAMPLE_CEILING);
        // The adjacent opposite peak may require intersample protection.
        assert!((-SAMPLE_CEILING..0.0).contains(&out[3]));
        assert_eq!([out[0], out[1], out[4]], [0.0; 3]);
    }
}
