//! Capture pipeline wiring.
//!
//! ```text
//! packet-capture thread            bounded RawBatch channel        packet-stream thread
//! driver batch read  ─▶ admission ───────────────────────────▶ TCP + frame reassembly ─▶ CaptureEmitter
//!                     ◀──────────── FlowControl (ignore flow) ──
//! ```
//!
//! The capture thread only reads the driver, picks game segments and copies
//! them out, so downstream backpressure or command fences fill the channel
//! (and then the enlarged driver queue) instead of stalling driver reads.

use super::capture_config::{CaptureMode, CapturePreference};
use super::capture_manager;
use super::capture_source::{CaptureError, PacketSource, ReadWaker, SourceDrops};
use super::game_connections::SharedGameConnections;
use super::probe::GameProbe;
use crate::live::runtime::events::CaptureEnvelope;
use crate::packets::flow_admission::{FlowAdmission, FlowControl, RawBatch};
use crate::packets::npcap::NpcapSource;
use crate::packets::packet_process::CaptureEmitter;
use crate::packets::stream_processor::StreamProcessor;
use crate::packets::windivert_source::WinDivertSource;
use log::{info, warn};
use parking_lot::Mutex;
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, AtomicU64, AtomicUsize, Ordering};
use std::sync::mpsc::{self, Receiver, Sender, SyncSender, TrySendError};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tokio_util::sync::CancellationToken;

const CAPTURE_CHANNEL_CAP: usize = 4096;
/// Batches in flight between the capture and stream threads.
const RAW_CHANNEL_BATCHES: usize = 256;
const STATS_INTERVAL: Duration = Duration::from_secs(60);
/// Waker of the source the capture thread is currently reading, if any.
type WakerSlot = Arc<Mutex<Option<ReadWaker>>>;

pub struct CaptureWorkerHandle {
    cancellation: CancellationToken,
    capture: Option<JoinHandle<()>>,
    stream: Option<JoinHandle<()>>,
}

impl Drop for CaptureWorkerHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

impl CaptureWorkerHandle {
    /// Cancels capture and releases a driver read that would otherwise wait
    /// for the next packet.
    fn stop(&self) {
        self.cancellation.cancel();
    }

    /// Cancels capture and waits for both threads. The stream thread exits
    /// after the capture thread, so the envelope sender closes last.
    pub fn join(mut self) -> std::thread::Result<()> {
        self.stop();
        let capture = self.capture.take().map_or(Ok(()), JoinHandle::join);
        let stream = self.stream.take().map_or(Ok(()), JoinHandle::join);
        capture.and(stream)
    }
}

pub struct CaptureRuntime {
    pub receiver: tokio::sync::mpsc::Receiver<CaptureEnvelope>,
    pub worker: CaptureWorkerHandle,
    pub outstanding: Arc<AtomicUsize>,
}

impl CaptureRuntime {
    pub fn into_parts(
        self,
    ) -> (
        tokio::sync::mpsc::Receiver<CaptureEnvelope>,
        CaptureWorkerHandle,
        Arc<AtomicUsize>,
    ) {
        (self.receiver, self.worker, self.outstanding)
    }
}

pub fn start_capture(app: &tauri::AppHandle, confirmed: Arc<AtomicU64>) -> CaptureRuntime {
    let (packet_sender, packet_receiver) =
        tokio::sync::mpsc::channel::<CaptureEnvelope>(CAPTURE_CHANNEL_CAP);
    let outstanding = Arc::new(AtomicUsize::new(0));
    let cancellation = CancellationToken::new();
    let (raw_sender, raw_receiver) = mpsc::sync_channel::<RawBatch>(RAW_CHANNEL_BATCHES);
    let (control_sender, control_receiver) = mpsc::channel::<FlowControl>();
    let backlog = Arc::new(AtomicUsize::new(0));
    let emitter = CaptureEmitter::new(
        packet_sender,
        cancellation.clone(),
        Arc::clone(&outstanding),
    );
    let stream_backlog = Arc::clone(&backlog);
    let stream = std::thread::Builder::new()
        .name("packet-stream".to_string())
        .spawn(move || {
            StreamProcessor::new(emitter, control_sender).run(raw_receiver, stream_backlog);
        })
        .expect("failed to spawn packet stream thread");

    let thread_cancellation = cancellation.clone();
    let app = app.clone();
    let channel = CaptureChannel {
        raw: raw_sender,
        control: Arc::new(Mutex::new(control_receiver)),
        backlog,
        game_pid: Arc::default(),
        connections: SharedGameConnections::default(),
    };
    let capture = std::thread::Builder::new()
        .name("capture-manager".to_string())
        .spawn(move || capture_manager::run(app, channel, confirmed, thread_cancellation))
        .expect("failed to spawn capture manager");

    CaptureRuntime {
        receiver: packet_receiver,
        worker: CaptureWorkerHandle {
            cancellation,
            capture: Some(capture),
            stream: Some(stream),
        },
        outstanding,
    }
}

#[derive(Clone)]
pub(super) struct CaptureChannel {
    raw: SyncSender<RawBatch>,
    control: Arc<Mutex<Receiver<FlowControl>>>,
    game_pid: Arc<AtomicU32>,
    connections: SharedGameConnections,
    /// Batches sent to the stream thread and not yet received.
    backlog: Arc<AtomicUsize>,
}

/// Publishes the open source's waker for the worker handle and withdraws it
/// when the read loop ends, whichever way it ends.
struct WakerRegistration<'a>(&'a WakerSlot);

impl<'a> WakerRegistration<'a> {
    fn new(slot: &'a WakerSlot, waker: Option<ReadWaker>) -> Self {
        *slot.lock() = waker;
        Self(slot)
    }
}

impl Drop for WakerRegistration<'_> {
    fn drop(&mut self) {
        *self.0.lock() = None;
    }
}

struct CaptureStats {
    since: Instant,
    packets: u64,
    reads: u64,
    forwarded_segments: u64,
    max_backlog: usize,
    send_blocked: Duration,
    last_drops: Option<SourceDrops>,
}

impl CaptureStats {
    fn new() -> Self {
        let now = Instant::now();
        Self {
            since: now,
            packets: 0,
            reads: 0,
            forwarded_segments: 0,
            max_backlog: 0,
            send_blocked: Duration::ZERO,
            last_drops: None,
        }
    }

    fn record_forward(&mut self, segments: usize, backlog: usize, blocked: Duration) {
        self.forwarded_segments += segments as u64;
        self.max_backlog = self.max_backlog.max(backlog);
        self.send_blocked += blocked;
    }

    fn due(&self, now: Instant) -> bool {
        now.saturating_duration_since(self.since) >= STATS_INTERVAL
    }

    fn log(&mut self, drops: Option<SourceDrops>, ignored_flows: usize) {
        if self.packets > 0 {
            let avg_batch = self.packets as f64 / self.reads.max(1) as f64;
            let dropped = match (drops, self.last_drops) {
                (Some(now), Some(before)) => format!(
                    " driver_drop={} interface_drop={}",
                    now.buffer.saturating_sub(before.buffer),
                    now.interface.saturating_sub(before.interface)
                ),
                (Some(now), None) => format!(
                    " driver_drop={} interface_drop={}",
                    now.buffer, now.interface
                ),
                (None, _) => String::new(),
            };
            info!(
                target: "app::capture",
                "capture_stats packets={} reads={} avg_batch={:.1} forwarded_segments={} max_backlog={} send_blocked_ms={} ignored_flows={}{}",
                self.packets,
                self.reads,
                avg_batch,
                self.forwarded_segments,
                self.max_backlog,
                self.send_blocked.as_millis(),
                ignored_flows,
                dropped
            );
        }
        let now = Instant::now();
        *self = Self {
            since: now,
            last_drops: drops.or(self.last_drops),
            ..Self::new()
        };
    }
}

/// Only the manager can promote a reader. A candidate never holds a sender
/// to the protocol decoder and cannot advance the live sequence or fences.
#[derive(Debug, Clone, Copy)]
pub(super) enum ReaderEvent {
    Opened(u64),
    Verified(u64),
    Failed(u64, &'static str),
}

pub(super) struct Reader {
    pub id: u64,
    pub method: CapturePreference,
    cancel: CancellationToken,
    wake: WakerSlot,
    promote: Option<Sender<()>>,
    thread: Option<JoinHandle<()>>,
}

impl Reader {
    pub fn activate(&mut self) {
        if let Some(tx) = self.promote.take() {
            let _ = tx.send(());
        }
    }

    pub fn cancel(&self) {
        self.cancel.cancel();
        if let Some(wake) = self.wake.lock().take() {
            wake();
        }
    }

    #[cfg(test)]
    pub(super) fn mock(id: u64, method: CapturePreference) -> Self {
        Self {
            id,
            method,
            cancel: CancellationToken::new(),
            wake: Arc::default(),
            promote: None,
            thread: None,
        }
    }
}

impl Drop for Reader {
    fn drop(&mut self) {
        self.cancel();
        // A direct source or a verified probe may be waiting to be promoted.
        self.promote.take();
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn driver_error(error: &CaptureError) -> &'static str {
    match error {
        CaptureError::WinDivertOpen(e) | CaptureError::WinDivertRecv(e) => match e.raw_os_error() {
            Some(2 | 3 | 126) => "windivertMissing",
            Some(5) => "windivertDenied",
            Some(577 | 1275 | 225 | 226) => "windivertBlocked",
            _ => "windivertFailed",
        },
        CaptureError::InvalidFilter(_) => "windivertFailed",
        CaptureError::Npcap(_) => "npcapFailed",
    }
}

fn open_source(
    method: &CapturePreference,
    probe: bool,
) -> Result<Box<dyn PacketSource>, CaptureError> {
    match method.mode {
        CaptureMode::WinDivert => Ok(Box::new(WinDivertSource::open()?)),
        CaptureMode::Npcap => {
            let name = method.device.as_deref().expect("resolved adapter");
            let source = if probe {
                NpcapSource::open_probe(name)?
            } else {
                NpcapSource::open(name)?
            };
            Ok(Box::new(source))
        }
        CaptureMode::Auto => unreachable!("auto is a policy, not a driver"),
    }
}

struct ReadSession {
    id: u64,
    events: Sender<ReaderEvent>,
    promote: Receiver<()>,
    cancel: CancellationToken,
    wake: WakerSlot,
    output: CaptureChannel,
}

impl CaptureChannel {
    pub fn open(
        &self,
        id: u64,
        method: CapturePreference,
        probe: bool,
        events: Sender<ReaderEvent>,
    ) -> Result<Reader, &'static str> {
        let (tx, rx) = mpsc::channel();
        let mut reader = Reader {
            id,
            method: method.clone(),
            cancel: CancellationToken::new(),
            wake: Arc::default(),
            promote: Some(tx),
            thread: None,
        };
        let session = ReadSession {
            id,
            events,
            promote: rx,
            cancel: reader.cancel.clone(),
            wake: reader.wake.clone(),
            output: self.clone(),
        };
        reader.thread = Some(std::thread::Builder::new()
            .name(format!("packet-source-{id}"))
            .spawn(move || {
                let result = open_source(&method, probe).and_then(|source| session.read(source, probe));
                if let Err(e) = result && !session.cancel.is_cancelled() {
                    warn!(target:"app::capture","source_failed id={id} method={method:?} error={e:?}");
                    let _ = session.events.send(ReaderEvent::Failed(id, driver_error(&e)));
                }
            }).map_err(|_| "serviceUnavailable")?);
        Ok(reader)
    }
}

impl ReadSession {
    fn read(&self, mut source: Box<dyn PacketSource>, probing: bool) -> Result<(), CaptureError> {
        let _registration = WakerRegistration::new(&self.wake, source.read_waker());
        if self.cancel.is_cancelled() || self.events.send(ReaderEvent::Opened(self.id)).is_err() {
            return Ok(());
        }
        let mut probe = probing.then(GameProbe::new);
        if !probing && self.promote.recv().is_err() {
            return Ok(());
        }
        let pid = self.output.game_pid.load(Ordering::Acquire);
        let mut admission =
            FlowAdmission::with_shared((pid != 0).then_some(pid), self.output.connections.clone());
        let mut stats = CaptureStats::new();
        let mut batch = RawBatch::new();
        while !self.cancel.is_cancelled() {
            if probe.is_none() {
                for control in self.output.control.lock().try_iter() {
                    if control.source_id() == self.id {
                        admission.apply(control);
                    }
                }
            }
            let count = source.pump(&mut |packet| {
                stats.packets += 1;
                if let Some(mut segment) = admission.admit(&packet) {
                    segment.source_id = self.id;
                    batch.push(segment);
                }
            })?;
            stats.reads += u64::from(count > 0);
            let now = Instant::now();
            admission.maintain(now);
            if stats.due(now) {
                stats.log(source.drops(), admission.ignored_flows());
            }
            if batch.is_empty() {
                continue;
            }
            if let Some(observer) = &mut probe {
                let Some(index) = batch.iter().position(|segment| observer.observe(segment)) else {
                    batch.clear();
                    continue;
                };
                let active_pid = self.output.game_pid.load(Ordering::Acquire);
                if active_pid != 0
                    && active_pid != batch[index].game.pid
                    && super::game_connections::process_alive(active_pid)
                {
                    // The live reader chose a client after this probe opened.
                    admission = FlowAdmission::with_shared(
                        Some(active_pid),
                        self.output.connections.clone(),
                    );
                    probe = Some(GameProbe::new());
                    batch.clear();
                    continue;
                }
                if self.events.send(ReaderEvent::Verified(self.id)).is_err()
                    || self.promote.recv().is_err()
                {
                    return Ok(());
                }
                // The winner keeps the same open handle. Replay up to and including
                // the matching segment, then forward the rest of this pump once.
                let mut replay = probe.take().unwrap().into_replay();
                replay.extend(batch.drain(index + 1..));
                batch = replay;
            }
            let size = batch.len();
            let mut ready = std::mem::replace(&mut batch, Vec::with_capacity(size.min(256)));
            self.output
                .game_pid
                .store(ready.last().unwrap().game.pid, Ordering::Release);
            let started = Instant::now();
            let depth = self.output.backlog.fetch_add(1, Ordering::Relaxed) + 1;
            loop {
                match self.output.raw.try_send(ready) {
                    Ok(()) => break,
                    Err(TrySendError::Full(returned)) if !self.cancel.is_cancelled() => {
                        ready = returned;
                        std::thread::sleep(Duration::from_millis(1));
                    }
                    Err(_) => {
                        self.output.backlog.fetch_sub(1, Ordering::Relaxed);
                        return Ok(());
                    }
                }
            }
            stats.record_forward(size, depth, started.elapsed());
        }
        Ok(())
    }
}

#[cfg(test)]
#[path = "packet_capture_tests.rs"]
mod tests;
