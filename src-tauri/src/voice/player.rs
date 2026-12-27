//! Non-blocking WAV-only playback worker.
//!
//! Two tracks share one output: the cue queue speaks one phrase at a time,
//! and the countdown track plays digits over it, each on its second.
//!
//! Owns the audio output stream on a dedicated thread (rodio's stream handle
//! is not meant to hop threads) and exposes a bounded command channel so the
//! live event loop can `enqueue` cues without ever waiting on audio I/O.

use crate::live::runtime::events::monotonic_now_ms;
use parking_lot::Mutex;
use std::io::{Cursor, Read};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::mpsc::{Receiver, SyncSender, TryRecvError, TrySendError, sync_channel};
use std::time::{Duration, Instant};

use log::warn;
use rodio::{Decoder, DeviceSinkBuilder, MixerDeviceSink};

use super::error::{VoiceError, VoiceResult};
use super::mix::{Track, VoiceMix, VoiceTracks};
use super::models::{CastDigit, CastPlayback, CountdownId, PlaybackGuard, VoiceQueuePolicy};

const MAX_QUEUE_LEN: usize = 8;
const COMMAND_CHANNEL_CAPACITY: usize = 32;
const POLL_INTERVAL: Duration = Duration::from_millis(60);

/// Only resolved audio reaches the worker. The file can still disappear
/// before playback, in which case this cue is skipped.
#[derive(Debug, Clone)]
pub struct QueuedCue {
    pub rule_id: String,
    pub priority: u8,
    pub wav_path: PathBuf,
    pub(crate) guard: PlaybackGuard,
    pub countdown: Option<Arc<CastPlayback>>,
    /// When the cue stops being worth playing (a lead cue whose moment has
    /// come); a cue still waiting in the queue by then is dropped. `None`
    /// never expires.
    pub stale_at: Option<Instant>,
}

impl QueuedCue {
    fn is_stale(&self, now: Instant) -> bool {
        !self.guard.is_current()
            || self.stale_at.is_some_and(|stale_at| now >= stale_at)
            || self
                .countdown
                .as_ref()
                .is_some_and(|cast| !cast.is_live(monotonic_now_ms()))
    }
}

/// One digit of a countdown. It plays on the countdown track, over the cue
/// queue's speech, and never waits: on its second or not at all.
#[derive(Debug, Clone)]
pub struct QueuedTick {
    pub countdown: CountdownId,
    pub cast: Option<CastDigit>,
    pub priority: u8,
    pub wav_path: PathBuf,
    pub(crate) guard: PlaybackGuard,
    /// When the digit is no longer on its second.
    pub stale_at: Option<Instant>,
}

impl QueuedTick {
    fn can_play(&self, now: Instant) -> bool {
        self.guard.can_count_down()
            && self.stale_at.is_none_or(|deadline| now < deadline)
            && self
                .cast
                .as_ref()
                .is_none_or(|digit| digit.can_play(monotonic_now_ms()))
    }
}

/// How long after its last digit a countdown still owns the track; within
/// it, digits of another countdown are not counted unless they outrank it.
/// Two interleaved countdowns ("3, 3, 2, 2") would be noise.
const COUNTDOWN_HOLD: Duration = Duration::from_millis(1_500);

/// The countdown that last spoke on the countdown track.
#[derive(Debug)]
struct ActiveCountdown {
    id: CountdownId,
    guard: PlaybackGuard,
    cast: Option<Arc<CastPlayback>>,
    priority: u8,
    last_at: Instant,
}

/// Published atomically as one coherent settings snapshot.
#[derive(Debug, Clone, Copy)]
pub struct PlaybackSettings {
    pub enabled: bool,
    pub volume: f32,
    pub policy: VoiceQueuePolicy,
}

impl Default for PlaybackSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            volume: 1.0,
            policy: VoiceQueuePolicy::default(),
        }
    }
}

#[derive(Debug, Default, Clone, Copy)]
struct ControlState {
    settings: PlaybackSettings,
    stop_epoch: u64,
    shutdown: bool,
}

enum Playable {
    Cue(QueuedCue),
    Tick(QueuedTick),
}

struct PlaybackMessage {
    item: Playable,
    epoch: u64,
}

#[derive(Clone)]
pub struct PlayerHandle {
    tx: SyncSender<PlaybackMessage>,
    control: Arc<Mutex<ControlState>>,
}

pub trait PlaybackSink: Send + Sync {
    fn enqueue(&self, cue: QueuedCue);
    fn enqueue_tick(&self, tick: QueuedTick);
    fn apply_settings(&self, settings: PlaybackSettings);
    fn stop_all(&self);
    fn shutdown(&self);
}

impl PlayerHandle {
    pub fn spawn() -> VoiceResult<Self> {
        let (tx, rx) = sync_channel(COMMAND_CHANNEL_CAPACITY);
        let control = Arc::new(Mutex::new(ControlState::default()));
        let worker_control = Arc::clone(&control);
        std::thread::Builder::new()
            .name("voice-playback".into())
            .spawn(move || run_worker(rx, worker_control, RodioOutput::open_default()))
            .map_err(|error| {
                VoiceError::Internal(format!("failed to spawn voice playback thread: {error}"))
            })?;
        Ok(Self { tx, control })
    }

    pub fn enqueue(&self, cue: QueuedCue) {
        self.send(Playable::Cue(cue));
    }

    pub fn enqueue_tick(&self, tick: QueuedTick) {
        self.send(Playable::Tick(tick));
    }

    fn send(&self, item: Playable) {
        let epoch = {
            let control = self.control.lock();
            if !control.settings.enabled || control.shutdown {
                return;
            }
            control.stop_epoch
        };
        // A stop racing this send makes the message stale, even if it arrives late.
        match self.tx.try_send(PlaybackMessage { item, epoch }) {
            Ok(()) => {}
            Err(TrySendError::Full(_)) => {
                warn!(target: "app::voice", "playback queue is full; dropping cue");
            }
            Err(TrySendError::Disconnected(_)) => {
                warn!(target: "app::voice", "playback worker is not running; dropping cue");
            }
        }
    }

    pub fn apply_settings(&self, mut settings: PlaybackSettings) {
        settings.volume = settings.volume.clamp(0.0, 1.0);
        let mut control = self.control.lock();
        if control.settings.enabled && !settings.enabled {
            control.stop_epoch = control.stop_epoch.wrapping_add(1);
        }
        control.settings = settings;
    }

    pub fn stop_all(&self) {
        let mut control = self.control.lock();
        control.stop_epoch = control.stop_epoch.wrapping_add(1);
    }

    pub fn shutdown(&self) {
        self.control.lock().shutdown = true;
    }
}

impl PlaybackSink for PlayerHandle {
    fn enqueue(&self, cue: QueuedCue) {
        PlayerHandle::enqueue(self, cue);
    }
    fn enqueue_tick(&self, tick: QueuedTick) {
        PlayerHandle::enqueue_tick(self, tick);
    }
    fn apply_settings(&self, settings: PlaybackSettings) {
        PlayerHandle::apply_settings(self, settings);
    }
    fn stop_all(&self) {
        PlayerHandle::stop_all(self);
    }
    fn shutdown(&self) {
        PlayerHandle::shutdown(self);
    }
}

/// Loads and applies the cue's audio to the device. Split out of
/// the worker so the queueing logic can be unit-tested with a fake output.
trait CueOutput {
    /// True while a sound is still playing.
    fn is_busy(&self) -> bool;
    /// Applies `volume` to the currently open output, if any.
    fn set_volume(&mut self, volume: f32);
    /// Starts `cue` immediately at `volume`. Must not block. The volume is
    /// passed explicitly because the underlying output may be (re)created
    /// lazily here, after any earlier `set_volume` call has been lost.
    /// Returns true only if a source was appended to the device.
    fn start(&mut self, cue: &QueuedCue, volume: f32) -> bool;
    /// Stops the cue that is playing and discards any pending sound. The
    /// countdown track keeps going.
    fn stop(&mut self);
    /// Starts `tick` immediately on the countdown track, mixed over the
    /// cue; a digit still sounding there is cut off. Returns true on playback.
    fn start_tick(&mut self, tick: &QueuedTick, volume: f32) -> bool;
    /// Silences the countdown track.
    fn stop_ticks(&mut self);
}

struct VoiceDevice {
    // Keep the stream alive until the worker exits.
    _sink: MixerDeviceSink,
    tracks: Arc<VoiceTracks>,
}

struct RodioOutput {
    device_sink: Option<VoiceDevice>,
    warned_no_device: bool,
}

impl RodioOutput {
    fn open_default() -> Self {
        let device_sink = match DeviceSinkBuilder::open_default_sink() {
            Ok(sink) => {
                let cfg = sink.config();
                let (tracks, source) = VoiceMix::new(cfg.channel_count(), cfg.sample_rate());
                sink.mixer().add(source);
                Some(VoiceDevice {
                    _sink: sink,
                    tracks,
                })
            }
            Err(e) => {
                warn!(target: "app::voice", "no audio output device available: {e}");
                None
            }
        };
        Self {
            device_sink,
            warned_no_device: false,
        }
    }

    fn tracks(&mut self, volume: f32) -> Option<&VoiceTracks> {
        if let Some(device) = &self.device_sink {
            device.tracks.set_volume(volume);
            return Some(&device.tracks);
        }
        if !self.warned_no_device {
            warn!(target: "app::voice", "no audio output device; voice cues cannot be played");
            self.warned_no_device = true;
        }
        None
    }
}

/// Read on the playback worker. The callback only sees memory-backed sources.
/// Recheck eligibility after opening the file and preparing the decoder.
fn start_audio(
    tracks: &VoiceTracks,
    track: &Track,
    path: &std::path::Path,
    can_start: impl FnOnce() -> bool,
) -> bool {
    let decoded = std::fs::File::open(path)
        .and_then(|file| {
            let mut bytes = Vec::new();
            file.take(super::import::MAX_IMPORT_FILE_BYTES + 1)
                .read_to_end(&mut bytes)?;
            if bytes.len() as u64 > super::import::MAX_IMPORT_FILE_BYTES {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    "oversized cue WAV",
                ));
            }
            Ok(bytes)
        })
        .map_err(|e| e.to_string())
        .and_then(|bytes| Decoder::new(Cursor::new(bytes)).map_err(|e| e.to_string()));
    match decoded {
        Ok(source) => tracks.start(track, source, can_start),
        Err(error) => {
            warn!(target: "app::voice", "cannot load cue wav {}: {error}", path.display());
            false
        }
    }
}

impl CueOutput for RodioOutput {
    fn is_busy(&self) -> bool {
        self.device_sink
            .as_ref()
            .is_some_and(|device| device.tracks.cue.busy())
    }

    fn set_volume(&mut self, volume: f32) {
        if let Some(device) = &self.device_sink {
            device.tracks.set_volume(volume);
        }
    }

    fn start(&mut self, cue: &QueuedCue, volume: f32) -> bool {
        self.tracks(volume).is_some_and(|tracks| {
            start_audio(tracks, &tracks.cue, &cue.wav_path, || {
                !cue.is_stale(Instant::now())
            })
        })
    }

    fn start_tick(&mut self, tick: &QueuedTick, volume: f32) -> bool {
        self.tracks(volume).is_some_and(|tracks| {
            start_audio(tracks, &tracks.digit, &tick.wav_path, || {
                tick.can_play(Instant::now())
            })
        })
    }

    fn stop_ticks(&mut self) {
        if let Some(device) = &self.device_sink {
            device.tracks.digit.stop();
        }
    }

    fn stop(&mut self) {
        if let Some(device) = &self.device_sink {
            device.tracks.cue.stop();
        }
    }
}

struct WorkerState<O: CueOutput> {
    output: O,
    /// Pending cues in arrival order; dequeued by priority (see `pop_next`).
    queue: Vec<QueuedCue>,
    enabled: bool,
    volume: f32,
    policy: VoiceQueuePolicy,
    playing_priority: Option<u8>,
    playing_guard: PlaybackGuard,
    playing_countdown_phrase: Option<Arc<CastPlayback>>,
    /// Who holds the countdown track.
    countdown: Option<ActiveCountdown>,
    stop_epoch: u64,
}

impl<O: CueOutput> WorkerState<O> {
    fn new(output: O) -> Self {
        Self {
            output,
            queue: Vec::with_capacity(MAX_QUEUE_LEN),
            enabled: false,
            volume: 1.0,
            policy: VoiceQueuePolicy::default(),
            playing_priority: None,
            playing_guard: PlaybackGuard::default(),
            playing_countdown_phrase: None,
            countdown: None,
            stop_epoch: 0,
        }
    }

    fn handle(&mut self, item: Playable) {
        match item {
            Playable::Cue(cue) => self.handle_enqueue(cue),
            Playable::Tick(tick) => self.handle_tick(tick, Instant::now()),
        }
    }

    /// Plays `tick` now or drops it; a digit never waits. One countdown
    /// holds the track at a time: another one's digits are dropped while it
    /// is still counting, unless they outrank it.
    fn handle_tick(&mut self, tick: QueuedTick, now: Instant) {
        self.record_completed_phrase();
        if !self.enabled || !tick.can_play(now) {
            return;
        }
        let held_by_another = self.countdown.as_ref().is_some_and(|current| {
            current.id != tick.countdown
                && now.saturating_duration_since(current.last_at) < COUNTDOWN_HOLD
                && tick.priority <= current.priority
                && current
                    .cast
                    .as_ref()
                    .is_none_or(|round| round.is_live(monotonic_now_ms()))
        });
        if held_by_another || !self.output.start_tick(&tick, self.volume) {
            return;
        }
        self.countdown = Some(ActiveCountdown {
            id: tick.countdown,
            guard: tick.guard,
            cast: tick.cast.map(|digit| digit.playback),
            priority: tick.priority,
            last_at: now,
        });
    }

    fn is_playing(&self) -> bool {
        self.output.is_busy()
    }

    fn handle_enqueue(&mut self, cue: QueuedCue) {
        if !self.enabled || cue.is_stale(Instant::now()) {
            return;
        }

        if self.is_playing()
            && self.policy == VoiceQueuePolicy::InterruptForHigherPriority
            && cue.priority > self.playing_priority.unwrap_or(0)
        {
            self.output.stop();
            self.queue.clear();
            self.play_now(cue);
            return;
        }

        if self.queue.len() >= MAX_QUEUE_LEN {
            let now = Instant::now();
            self.queue.retain(|pending| !pending.is_stale(now));
        }
        if self.queue.len() >= MAX_QUEUE_LEN {
            // Both policies shed the lowest-priority pending cue when full,
            // and refuse the newcomer if it would itself be the lowest.
            let Some(min_idx) = self
                .queue
                .iter()
                .enumerate()
                .min_by_key(|(_, c)| c.priority)
                .map(|(idx, _)| idx)
            else {
                return;
            };
            if self.queue[min_idx].priority < cue.priority {
                self.queue.remove(min_idx);
            } else {
                warn!(
                    target: "app::voice",
                    "voice queue full; dropping cue for rule {} (priority {})",
                    cue.rule_id, cue.priority
                );
                return;
            }
        }
        // Even when idle, go through the queue so an older, higher-priority
        // cue that is waiting for the poll tick is never overtaken.
        self.queue.push(cue);
        self.advance_queue_if_idle();
    }

    fn play_now(&mut self, cue: QueuedCue) {
        let started = self.output.start(&cue, self.volume);
        if started || !cue.is_stale(Instant::now()) {
            cue.guard.set_phrase_available(started);
        }
        self.playing_priority = started.then_some(cue.priority);
        self.playing_guard = if started {
            cue.guard
        } else {
            PlaybackGuard::default()
        };
        self.playing_countdown_phrase = if started { cue.countdown } else { None };
    }

    /// Highest priority first; ties resolve to the oldest arrival. Cues that
    /// went stale while waiting are dropped first.
    fn pop_next(&mut self) -> Option<QueuedCue> {
        let now = Instant::now();
        self.queue.retain(|cue| !cue.is_stale(now));
        let idx = self
            .queue
            .iter()
            .enumerate()
            .rev() // max_by_key keeps the last max, so reversed = oldest
            .max_by_key(|(_, c)| c.priority)
            .map(|(idx, _)| idx)?;
        Some(self.queue.remove(idx))
    }

    fn advance_queue_if_idle(&mut self) {
        if self.is_playing() {
            return;
        }
        self.record_completed_phrase();
        match self.pop_next() {
            Some(cue) => self.play_now(cue),
            None => self.playing_priority = None,
        }
    }

    fn record_completed_phrase(&mut self) {
        if !self.is_playing() {
            self.playing_guard = PlaybackGuard::default();
            if let Some(countdown) = self.playing_countdown_phrase.take() {
                countdown.finish_phrase();
            }
        }
    }

    /// Release only the tracks owned by a superseded binding. Pending
    /// messages are checked again on arrival and when dequeued.
    fn stop_superseded(&mut self) {
        if !self.playing_guard.is_current() {
            self.output.stop();
            self.playing_guard = PlaybackGuard::default();
            self.playing_priority = None;
            self.playing_countdown_phrase = None;
        }
        if self
            .countdown
            .as_ref()
            .is_some_and(|current| !current.guard.can_count_down())
        {
            self.output.stop_ticks();
            self.countdown = None;
        }
    }

    fn stop_all(&mut self) {
        self.output.stop();
        self.output.stop_ticks();
        self.queue.clear();
        self.playing_priority = None;
        self.playing_guard = PlaybackGuard::default();
        self.playing_countdown_phrase = None;
        self.countdown = None;
    }
}

fn run_worker<O: CueOutput>(
    rx: Receiver<PlaybackMessage>,
    control: Arc<Mutex<ControlState>>,
    output: O,
) {
    let mut state = WorkerState::new(output);
    loop {
        if !sync_control(&mut state, &control) {
            return;
        }
        let received = rx.recv_timeout(POLL_INTERVAL);
        if !sync_control(&mut state, &control) {
            return;
        }
        match received {
            Ok(message) => {
                if !apply_message(&mut state, &control, message) {
                    return;
                }
                // Bound each drain so sustained traffic cannot postpone control checks.
                for _ in 1..COMMAND_CHANNEL_CAPACITY {
                    match rx.try_recv() {
                        Ok(message) => {
                            if !apply_message(&mut state, &control, message) {
                                return;
                            }
                        }
                        Err(TryRecvError::Empty) => break,
                        Err(TryRecvError::Disconnected) => {
                            state.stop_all();
                            return;
                        }
                    }
                }
            }
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                state.stop_all();
                return;
            }
        }
        if !sync_control(&mut state, &control) {
            return;
        }
        state.advance_queue_if_idle();
    }
}

/// Copy under a short lock; all output operations happen after releasing it.
fn sync_control<O: CueOutput>(state: &mut WorkerState<O>, control: &Mutex<ControlState>) -> bool {
    let current = *control.lock();
    if current.shutdown {
        state.stop_all();
        return false;
    }
    if current.stop_epoch != state.stop_epoch {
        state.stop_all();
        state.stop_epoch = current.stop_epoch;
    }
    state.stop_superseded();
    state.enabled = current.settings.enabled;
    state.policy = current.settings.policy;
    if state.volume != current.settings.volume {
        state.volume = current.settings.volume;
        state.output.set_volume(state.volume);
    }
    true
}

fn apply_message<O: CueOutput>(
    state: &mut WorkerState<O>,
    control: &Mutex<ControlState>,
    message: PlaybackMessage,
) -> bool {
    if !sync_control(state, control) {
        return false;
    }
    if message.epoch == state.stop_epoch {
        state.handle(message.item);
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct FakeOutput {
        busy: bool,
        started: Vec<String>,
        /// Volume passed to each `start`, parallel to `started`.
        start_volumes: Vec<f32>,
        stops: usize,
        /// Countdown each digit started on the countdown track belonged to.
        ticks: Vec<u64>,
        tick_stops: usize,
    }

    impl CueOutput for FakeOutput {
        fn is_busy(&self) -> bool {
            self.busy
        }
        fn set_volume(&mut self, _volume: f32) {}
        fn start(&mut self, cue: &QueuedCue, volume: f32) -> bool {
            self.started.push(cue.rule_id.clone());
            self.start_volumes.push(volume);
            self.busy = true;
            true
        }
        fn stop(&mut self) {
            self.stops += 1;
            self.busy = false;
        }
        fn start_tick(&mut self, tick: &QueuedTick, _volume: f32) -> bool {
            self.ticks.push(tick.countdown.0);
            true
        }
        fn stop_ticks(&mut self) {
            self.tick_stops += 1;
        }
    }

    fn tick(countdown: u64, priority: u8) -> QueuedTick {
        QueuedTick {
            countdown: CountdownId(countdown),
            cast: None,
            priority,
            wav_path: PathBuf::new(),
            guard: PlaybackGuard::default(),
            stale_at: None,
        }
    }

    fn cue_of(message: PlaybackMessage) -> QueuedCue {
        match message.item {
            Playable::Cue(cue) => cue,
            Playable::Tick(_) => panic!("expected a cue"),
        }
    }

    fn cue(rule_id: &str, priority: u8) -> QueuedCue {
        QueuedCue {
            rule_id: rule_id.to_string(),
            priority,
            wav_path: PathBuf::new(),
            guard: PlaybackGuard::default(),
            countdown: None,
            stale_at: None,
        }
    }

    /// A lead cue whose moment is `offset` away (negative: already passed).
    fn lead_cue(rule_id: &str, priority: u8, offset_ms: i64) -> QueuedCue {
        let now = Instant::now();
        let magnitude = Duration::from_millis(offset_ms.unsigned_abs());
        QueuedCue {
            stale_at: if offset_ms >= 0 {
                now.checked_add(magnitude)
            } else {
                now.checked_sub(magnitude)
            },
            ..cue(rule_id, priority)
        }
    }

    fn finish_current(state: &mut WorkerState<FakeOutput>) {
        state.output.busy = false;
        state.advance_queue_if_idle();
    }

    #[test]
    fn absent_corrupt_or_superseded_audio_never_appends_a_tone() {
        let (tracks, _output) = VoiceMix::new(
            rodio::ChannelCount::new(1).unwrap(),
            rodio::SampleRate::new(48_000).unwrap(),
        );
        let play =
            |path: &std::path::Path, valid| start_audio(&tracks, &tracks.cue, path, || valid);
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("voice-prompts");
        assert!(!play(&root.join("missing.wav"), true));
        assert!(!play(&root.join("prompts.json"), true));
        let valid = root.join("countdown/1.ja-JP.wav");
        assert!(!play(&valid, false));
        assert!(!tracks.cue.busy());
        assert!(play(&valid, true));
        assert!(tracks.cue.busy());
    }

    #[test]
    fn bundled_digit_keeps_its_timing_and_the_announcement_recovers() {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("voice-prompts");
        let cue = root.join("alerts/matchReady.zh-CN.wav");
        let tick = root.join("countdown/1.zh-CN.wav");
        for hz in [24_000, 44_100, 48_000] {
            let bus = || {
                VoiceMix::new(
                    rodio::ChannelCount::new(2).unwrap(),
                    rodio::SampleRate::new(hz).unwrap(),
                )
            };
            let (speech, mut ordinary) = bus();
            let (digit, mut number) = bus();
            let (both, mut mixed) = bus();
            for input in [&speech, &both] {
                assert!(start_audio(input, &input.cue, &cue, || true));
            }
            let mut ducked = false;
            let mut recovered = false;
            let mut output = Vec::new();
            for index in 0..hz * 4 {
                // The digit starts 100 ms into the announcement.
                if index == hz / 5 {
                    for input in [&digit, &both] {
                        assert!(start_audio(input, &input.digit, &tick, || true));
                    }
                }
                let c = ordinary.next().unwrap();
                let d = number.next().unwrap();
                let y = mixed.next().unwrap();
                output.push(y);
                assert!(y.abs() <= 1.0);
                // The residual after removing the unmodified digit can
                // only be the current cue sample at a gain between 0 and 1.
                let residual = y - d;
                assert!(residual >= c.min(0.0) - 1e-6 && residual <= c.max(0.0) + 1e-6);
                ducked |= d.abs() > 0.01 && residual.abs() + 0.001 < c.abs();
                if index > hz && c.abs() > 0.01 {
                    assert_eq!(y, c);
                    recovered = true;
                }
            }
            assert!(ducked && recovered);
            assert!(!both.cue.busy() && !both.digit.busy());
            assert_eq!(mixed.peak_reductions().1, 0);
            let mut meter = ebur128::EbuR128::new(2, hz, ebur128::Mode::TRUE_PEAK).unwrap();
            meter.add_frames_f32(&output).unwrap();
            meter.add_frames_f32(&[0.0; 24]).unwrap();
            for channel in 0..2 {
                assert!(
                    meter.true_peak(channel).unwrap() <= 1.0,
                    "{hz} Hz, channel {channel}"
                );
            }
        }
    }

    #[test]
    fn missing_phrase_suppresses_digits_until_the_cue_can_play_again() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        let binding = crate::voice::models::PlaybackBinding::default();
        let digit = QueuedTick {
            guard: binding.guard(),
            ..tick(1, 9)
        };
        binding.guard().set_phrase_available(false);
        state.handle_tick(digit.clone(), Instant::now());
        assert!(state.output.ticks.is_empty());
        state.handle_enqueue(QueuedCue {
            guard: binding.guard(),
            ..cue("recovered", 9)
        });
        state.handle_tick(digit, Instant::now());
        assert_eq!(state.output.ticks, [1]);
    }

    #[test]
    fn revoked_bindings_release_both_tracks_and_skip_pending_or_late_messages() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        let owner = crate::voice::models::PlaybackBinding::default();
        let guard = owner.guard();
        let old = QueuedCue {
            guard: guard.clone(),
            ..cue("old", 9)
        };
        let digit = QueuedTick {
            guard,
            ..tick(1, 9)
        };
        state.handle_enqueue(old.clone());
        state.handle_tick(digit.clone(), Instant::now());
        state.handle_enqueue(old.clone());
        state.handle_enqueue(cue("other", 1));
        drop(owner);
        state.stop_superseded();
        assert_eq!(state.output.stops, 1);
        assert_eq!(state.output.tick_stops, 1);
        state.handle_enqueue(old);
        state.handle_tick(digit, Instant::now());
        state.handle_tick(tick(2, 1), Instant::now());
        state.advance_queue_if_idle();
        assert_eq!(state.output.started, ["old", "other"]);
        assert_eq!(state.output.ticks, [1, 2]);
        assert!(state.queue.is_empty());
    }

    #[test]
    fn full_command_channel_drops_new_cue() {
        let (tx, rx) = sync_channel(1);
        let handle = PlayerHandle {
            tx,
            control: Arc::new(Mutex::new(ControlState::default())),
        };
        handle.apply_settings(PlaybackSettings {
            enabled: true,
            ..Default::default()
        });
        let first = QueuedCue {
            rule_id: "first".to_string(),
            priority: 1,
            wav_path: PathBuf::from("first.wav"),
            guard: PlaybackGuard::default(),
            countdown: None,
            stale_at: None,
        };
        let second = QueuedCue {
            rule_id: "second".to_string(),
            priority: 2,
            wav_path: PathBuf::from("second.wav"),
            guard: PlaybackGuard::default(),
            countdown: None,
            stale_at: None,
        };

        handle.enqueue(first);
        handle.enqueue(second);

        let received = cue_of(rx.try_recv().unwrap());
        assert_eq!(received.rule_id, "first");
        assert!(rx.try_recv().is_err());
    }

    #[test]
    fn controls_survive_full_channel_and_new_epoch_cues_survive_stop() {
        let (tx, rx) = sync_channel(1);
        let handle = PlayerHandle {
            tx,
            control: Arc::new(Mutex::new(ControlState::default())),
        };
        handle.apply_settings(PlaybackSettings {
            enabled: true,
            ..Default::default()
        });
        let mut state = WorkerState::new(FakeOutput::default());
        handle.enqueue(cue("old", 1));
        handle.stop_all();
        assert!(apply_message(
            &mut state,
            &handle.control,
            rx.try_recv().unwrap()
        ));
        assert!(state.output.started.is_empty());
        handle.enqueue(cue("new", 1));
        assert!(apply_message(
            &mut state,
            &handle.control,
            rx.try_recv().unwrap()
        ));
        assert_eq!(state.output.started, ["new"]);
        handle.enqueue(cue("stale", 1));
        handle.apply_settings(PlaybackSettings::default());
        handle.apply_settings(PlaybackSettings {
            enabled: true,
            volume: 0.25,
            ..Default::default()
        });
        assert!(apply_message(
            &mut state,
            &handle.control,
            rx.try_recv().unwrap()
        ));
        assert!(!state.output.busy);
        assert!(state.queue.is_empty());
        assert_eq!(state.volume, 0.25);
        handle.enqueue(cue("pending", 1));
        handle.shutdown();
        assert!(!sync_control(&mut state, &handle.control));
        handle.enqueue(cue("rejected", 1));
        assert_eq!(cue_of(rx.try_recv().unwrap()).rule_id, "pending");
        assert!(rx.try_recv().is_err());
    }

    #[test]
    fn worker_observes_stop_between_messages_and_shutdown_under_sustained_traffic() {
        struct BusyProducer {
            handle: PlayerHandle,
            starts: Arc<Mutex<Vec<String>>>,
        }
        impl CueOutput for BusyProducer {
            fn is_busy(&self) -> bool {
                false
            }
            fn set_volume(&mut self, _: f32) {}
            fn stop(&mut self) {}
            fn start_tick(&mut self, _: &QueuedTick, _: f32) -> bool {
                true
            }
            fn stop_ticks(&mut self) {}
            fn start(&mut self, current: &QueuedCue, _: f32) -> bool {
                let count = {
                    let mut starts = self.starts.lock();
                    starts.push(current.rule_id.clone());
                    starts.len()
                };
                if count == 1 {
                    self.handle.stop_all();
                    self.handle.enqueue(cue("new", 1));
                } else if count < 40 {
                    // The worker never gets an empty channel until it sees shutdown.
                    for _ in 0..COMMAND_CHANNEL_CAPACITY {
                        self.handle.enqueue(cue("new", 1));
                    }
                } else {
                    self.handle.shutdown();
                }
                true
            }
        }
        let (tx, rx) = sync_channel(COMMAND_CHANNEL_CAPACITY);
        let control = Arc::new(Mutex::new(ControlState::default()));
        let handle = PlayerHandle {
            tx,
            control: Arc::clone(&control),
        };
        handle.apply_settings(PlaybackSettings {
            enabled: true,
            ..Default::default()
        });
        for _ in 0..COMMAND_CHANNEL_CAPACITY {
            handle.enqueue(cue("old", 1));
        }
        let starts = Arc::new(Mutex::new(Vec::new()));
        run_worker(
            rx,
            control,
            BusyProducer {
                handle,
                starts: Arc::clone(&starts),
            },
        );
        let starts = starts.lock();
        assert_eq!(starts.len(), 40);
        assert_eq!(starts[0], "old");
        assert!(starts[1..].iter().all(|id| id == "new"));
    }

    #[test]
    fn dequeues_by_priority_then_arrival_order() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        state.handle_enqueue(cue("playing", 1));
        state.handle_enqueue(cue("low-a", 1));
        state.handle_enqueue(cue("high", 5));
        state.handle_enqueue(cue("low-b", 1));
        assert_eq!(state.output.started, vec!["playing"]);

        finish_current(&mut state);
        finish_current(&mut state);
        finish_current(&mut state);
        assert_eq!(
            state.output.started,
            vec!["playing", "high", "low-a", "low-b"]
        );
        assert!(state.queue.is_empty());
        finish_current(&mut state);
        assert_eq!(state.playing_priority, None);
    }

    #[test]
    fn stale_lead_cues_are_dropped_on_arrival_and_while_waiting() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        // Arrives after the moment it warns about: never played.
        state.handle_enqueue(lead_cue("late", 5, -1));
        assert!(state.output.started.is_empty());

        state.handle_enqueue(cue("playing", 1));
        state.handle_enqueue(lead_cue("expires-while-queued", 9, 5));
        state.handle_enqueue(lead_cue("still-valid", 1, 60_000));
        std::thread::sleep(Duration::from_millis(20));
        finish_current(&mut state);
        assert_eq!(state.output.started, vec!["playing", "still-valid"]);
        assert!(state.queue.is_empty());
    }

    #[test]
    fn countdown_digits_play_over_speech_and_never_queue() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        state.policy = VoiceQueuePolicy::InterruptForHigherPriority;
        let now = Instant::now();
        state.handle_enqueue(cue("speaking", 1));

        // A digit starts while the phrase is still playing, without
        // touching it or the queue, whatever its priority.
        state.handle_tick(tick(1, 200), now);
        assert_eq!(state.output.ticks, [1]);
        assert_eq!(state.output.started, ["speaking"]);
        assert_eq!(state.output.stops, 0);
        assert!(state.queue.is_empty());

        // A digit that is no longer on its second is not played late.
        let late = QueuedTick {
            stale_at: now.checked_sub(Duration::from_millis(1)),
            ..tick(1, 200)
        };
        state.handle_tick(late, now);
        assert_eq!(state.output.ticks, [1]);

        // Interrupting the speech leaves the countdown counting.
        state.handle_enqueue(cue("urgent", 250));
        assert_eq!(state.output.stops, 1);
        assert_eq!(state.output.tick_stops, 0);

        // Stopping playback silences both tracks.
        state.stop_all();
        assert_eq!(state.output.tick_stops, 1);
        assert!(state.countdown.is_none());
    }

    #[test]
    fn cast_countdown_waits_for_its_queued_phrase_to_finish() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        let now = Instant::now();
        state.handle_enqueue(cue("other", 1));
        let expires = crate::live::runtime::events::MonoTimeMs(u64::MAX);
        let playback = Arc::new(CastPlayback::new(expires));
        state.handle_enqueue(QueuedCue {
            countdown: Some(playback.clone()),
            ..cue("cast", 1)
        });
        let digit = QueuedTick {
            cast: Some(CastDigit {
                playback,
                expires,
                speak_before: expires,
            }),
            ..tick(1, 1)
        };
        state.handle_tick(digit.clone(), now);
        finish_current(&mut state);
        state.handle_tick(digit.clone(), now);
        assert!(state.output.ticks.is_empty());

        finish_current(&mut state);
        state.handle_tick(digit, now);
        assert_eq!(state.output.ticks, [1]);
    }

    #[test]
    fn a_cast_can_finish_after_expiry_but_cannot_start_after_it() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        let expires = monotonic_now_ms().saturating_add(1_000);
        let round = Arc::new(CastPlayback::new(expires));
        let phrase = QueuedCue {
            countdown: Some(round.clone()),
            ..cue("cast", 1)
        };
        state.handle_enqueue(cue("blocker", 2));
        state.handle_enqueue(phrase.clone());
        finish_current(&mut state);
        assert_eq!(state.output.started, ["blocker", "cast"]);
        state.handle_enqueue(phrase);
        round.invalidate();
        state.advance_queue_if_idle();
        assert!(state.output.busy);
        finish_current(&mut state);
        state.handle_tick(
            QueuedTick {
                cast: Some(CastDigit {
                    playback: round,
                    expires,
                    speak_before: expires,
                }),
                ..tick(1, 1)
            },
            Instant::now(),
        );
        assert_eq!(state.output.started, ["blocker", "cast"]);
        assert!(state.output.ticks.is_empty());
    }

    #[test]
    fn interrupted_or_discarded_cast_phrases_never_unlock_digits() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        state.policy = VoiceQueuePolicy::InterruptForHigherPriority;
        let expires = monotonic_now_ms().saturating_add(10_000);
        let rounds = [1, 2].map(|_| Arc::new(CastPlayback::new(expires)));
        for round in &rounds {
            state.handle_enqueue(QueuedCue {
                countdown: Some(round.clone()),
                ..cue("cast", 1)
            });
        }
        state.handle_enqueue(cue("urgent", 2));
        finish_current(&mut state);
        for playback in rounds {
            state.handle_tick(
                QueuedTick {
                    cast: Some(CastDigit {
                        playback,
                        expires,
                        speak_before: expires,
                    }),
                    ..tick(1, 1)
                },
                Instant::now(),
            );
        }
        assert_eq!(state.output.started, ["cast", "urgent"]);
        assert!(state.output.ticks.is_empty());
    }

    /// Manual listening check with the production device and bundled Mandarin recordings.
    #[test]
    #[ignore = "plays two countdowns on the default audio device"]
    fn audition_cast_countdown_at_the_third_second() {
        let prompts = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("voice-prompts");
        // This phrase is 1.337 s long. Queue delays place its end on either side of t=3.
        let phrase = prompts.join("alerts/matchReady.zh-CN.wav");
        assert!(phrase.is_file());
        let mut state = WorkerState::new(RodioOutput::open_default());
        assert!(
            state.output.device_sink.is_some(),
            "audition requires an audio device"
        );
        state.enabled = true;
        state.volume = 0.5;
        for (start_ms, first) in [(1_450, 7), (1_900, 6)] {
            let start = Instant::now();
            let expires = monotonic_now_ms().saturating_add(10_000);
            let playback = Arc::new(CastPlayback::new(expires));
            let mut spoken = Vec::new();
            std::thread::sleep(Duration::from_millis(start_ms));
            state.handle_enqueue(QueuedCue {
                countdown: Some(playback.clone()),
                wav_path: phrase.clone(),
                ..cue("cast", 1)
            });
            for n in (1..=8).rev() {
                let due = start + Duration::from_secs(10 - n);
                std::thread::sleep(due.saturating_duration_since(Instant::now()));
                let wav_path = prompts.join(format!("countdown/{n}.zh-CN.wav"));
                assert!(wav_path.is_file());
                let now = Instant::now();
                state.handle_tick(
                    QueuedTick {
                        cast: Some(CastDigit {
                            playback: playback.clone(),
                            expires,
                            speak_before: expires.saturating_sub(n * 1_000).saturating_add(300),
                        }),
                        wav_path,
                        ..tick(1, 1)
                    },
                    now,
                );
                if state
                    .countdown
                    .as_ref()
                    .is_some_and(|current| current.last_at == now)
                {
                    spoken.push(n);
                }
            }
            std::thread::sleep(
                (start + Duration::from_secs(10)).saturating_duration_since(Instant::now()),
            );
            eprintln!("phrase start {start_ms} ms; spoken digits {spoken:?}");
            assert_eq!(spoken, (1..=first).rev().collect::<Vec<_>>());
            state.stop_all();
        }
    }

    #[test]
    fn one_countdown_holds_the_track_at_a_time() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        let start = Instant::now();
        let at = |ms: u64| start + Duration::from_millis(ms);

        state.handle_tick(tick(1, 5), at(0));
        // Another countdown of the same rank is not interleaved...
        state.handle_tick(tick(2, 5), at(500));
        state.handle_tick(tick(1, 5), at(1_000));
        assert_eq!(state.output.ticks, [1, 1]);
        // ...a higher-ranked one takes the track over, and keeps it...
        state.handle_tick(tick(3, 9), at(1_200));
        state.handle_tick(tick(1, 5), at(2_000));
        assert_eq!(state.output.ticks, [1, 1, 3]);
        // ...until it has been silent for a while.
        state.handle_tick(tick(1, 5), at(1_200 + 1_500));
        assert_eq!(state.output.ticks, [1, 1, 3, 1]);

        state.enabled = false;
        state.handle_tick(tick(1, 5), at(4_000));
        assert_eq!(state.output.ticks.len(), 4);
    }

    #[test]
    fn idle_worker_does_not_let_new_cue_overtake_pending_higher_one() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        state.handle_enqueue(cue("first", 1));
        state.handle_enqueue(cue("pending-high", 9));
        // Sound ends, but the poll tick has not run yet when a new cue lands.
        state.output.busy = false;
        state.handle_enqueue(cue("late-low", 1));
        assert_eq!(state.output.started, vec!["first", "pending-high"]);
    }

    #[test]
    fn interrupt_policy_replaces_output_and_clears_queue() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        state.policy = VoiceQueuePolicy::InterruptForHigherPriority;
        state.handle_enqueue(cue("playing", 1));
        state.handle_enqueue(cue("queued", 1));
        state.handle_enqueue(cue("urgent", 200));
        assert_eq!(state.output.stops, 1);
        assert_eq!(state.output.started, vec!["playing", "urgent"]);
        assert!(state.queue.is_empty());
        assert_eq!(state.playing_priority, Some(200));
    }

    #[test]
    fn full_queue_sheds_lowest_priority_and_refuses_lower_newcomer() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        state.handle_enqueue(cue("playing", 5));
        for i in 0..MAX_QUEUE_LEN {
            state.handle_enqueue(cue(&format!("q{i}"), 5));
        }
        assert_eq!(state.queue.len(), MAX_QUEUE_LEN);
        state.handle_enqueue(cue("too-low", 1));
        assert_eq!(state.queue.len(), MAX_QUEUE_LEN);
        assert!(state.queue.iter().all(|c| c.rule_id != "too-low"));
        state.handle_enqueue(cue("higher", 9));
        assert_eq!(state.queue.len(), MAX_QUEUE_LEN);
        assert!(state.queue.iter().any(|c| c.rule_id == "higher"));
    }

    #[test]
    fn first_cue_and_rebuilt_output_start_at_configured_volume() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        state.policy = VoiceQueuePolicy::InterruptForHigherPriority;
        state.volume = 0.25;

        // First cue after startup: output is created lazily inside `start`.
        state.handle_enqueue(cue("first", 1));
        // Interrupt discards the output; the replacement must not reset to 1.0.
        state.handle_enqueue(cue("urgent", 200));
        // Explicit stop, then a fresh cue once idle.
        state.stop_all();
        state.handle_enqueue(cue("after-stop", 1));

        assert_eq!(state.output.started, vec!["first", "urgent", "after-stop"]);
        assert_eq!(state.output.start_volumes, vec![0.25, 0.25, 0.25]);
    }

    #[test]
    fn disabling_stops_and_clears() {
        let mut state = WorkerState::new(FakeOutput::default());
        state.enabled = true;
        state.handle_enqueue(cue("playing", 1));
        state.handle_enqueue(cue("queued", 1));
        let control = Mutex::new(ControlState {
            stop_epoch: 1,
            ..Default::default()
        });
        assert!(sync_control(&mut state, &control));
        assert!(state.queue.is_empty());
        assert_eq!(state.playing_priority, None);
        state.handle_enqueue(cue("ignored", 1));
        assert_eq!(state.output.started, vec!["playing"]);
    }
}
