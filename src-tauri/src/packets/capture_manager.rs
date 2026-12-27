//! The capture manager alone chooses who feeds the persistent stream. Driver
//! reads and the live command gate are independent of this control loop.
use super::capture_config::{CaptureConfig, CaptureMode, CapturePreference, ConfigFile};
use super::game_connections::game_network_state;
use super::npcap::{Device, NpcapContext};
use super::packet_capture::{CaptureChannel, Reader, ReaderEvent};
use parking_lot::Mutex;
use serde::Serialize;
use specta::Type;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio_util::sync::CancellationToken;

const SILENCE: Duration = Duration::from_secs(30);
const ROUND: Duration = Duration::from_secs(4);
const MAX_PROBES: usize = 3;
const RETRY: Duration = Duration::from_secs(5);

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CapturePhase {
    #[default]
    Starting,
    Waiting,
    Probing,
    Receiving,
    Unavailable,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CaptureStatus {
    revision: u32,
    preference: CapturePreference,
    active: Option<CapturePreference>,
    phase: CapturePhase,
    pending: Option<CapturePreference>,
    error: Option<String>,
    fallback: Option<String>,
}

#[derive(Default)]
struct Shared {
    status: CaptureStatus,
    current: CapturePreference,
    request_id: u64,
    retry: bool,
    stopped: bool,
}

#[derive(Default, Clone)]
pub struct CaptureService(Arc<Mutex<Shared>>);

impl CaptureService {
    pub(crate) fn stop(&self, app: &AppHandle) {
        let mut shared = self.0.lock();
        shared.stopped = true;
        shared.status.revision += 1;
        shared.status.active = None;
        shared.status.pending = None;
        shared.status.error = Some("serviceUnavailable".into());
        shared.status.phase = CapturePhase::Unavailable;
        let status = shared.status.clone();
        drop(shared);
        emit(app, status);
    }

    fn submit(&self, preference: Option<CapturePreference>) -> Result<CaptureStatus, String> {
        let mut shared = self.0.lock();
        if shared.stopped {
            return Err("serviceUnavailable".into());
        }
        let retry = preference.is_none();
        let target = preference
            .or_else(|| shared.status.pending.clone())
            .unwrap_or_else(|| shared.current.clone());
        if !target.valid() {
            return Err("deviceUnavailable".into());
        }
        shared.request_id += 1;
        shared.retry = retry;
        shared.status.revision += 1;
        shared.status.pending = Some(target);
        shared.status.error = None;
        Ok(shared.status.clone())
    }
}

fn emit(app: &AppHandle, status: CaptureStatus) {
    let _ = app.emit_to(crate::WINDOW_MAIN_LABEL, "capture-status-changed", status);
}

#[tauri::command]
#[specta::specta]
pub fn get_capture_status(service: State<'_, CaptureService>) -> CaptureStatus {
    service.0.lock().status.clone()
}

#[tauri::command]
#[specta::specta]
pub fn apply_capture_settings(
    app: AppHandle,
    service: State<'_, CaptureService>,
    preference: CapturePreference,
) -> Result<CaptureStatus, String> {
    let status = service.submit(Some(preference))?;
    emit(&app, status.clone());
    Ok(status)
}

#[tauri::command]
#[specta::specta]
pub fn retry_capture(
    app: AppHandle,
    service: State<'_, CaptureService>,
) -> Result<CaptureStatus, String> {
    let status = service.submit(None)?;
    emit(&app, status.clone());
    Ok(status)
}

trait Drivers {
    fn devices(&self) -> Result<Vec<Device>, &'static str>;
    fn open(&self, id: u64, method: CapturePreference, probe: bool)
    -> Result<Reader, &'static str>;
}

struct SystemDrivers {
    channel: CaptureChannel,
    events: mpsc::Sender<ReaderEvent>,
}

impl Drivers for SystemDrivers {
    fn devices(&self) -> Result<Vec<Device>, &'static str> {
        let context = NpcapContext::new().map_err(|e| {
            log::warn!(target:"app::capture","Npcap unavailable: {e}");
            "npcapMissing"
        })?;
        context.list_devices().map_err(|e| {
            log::warn!(target:"app::capture","cannot list Npcap devices: {e}");
            "npcapEnumeration"
        })
    }

    fn open(
        &self,
        id: u64,
        method: CapturePreference,
        probe: bool,
    ) -> Result<Reader, &'static str> {
        self.channel.open(id, method, probe, self.events.clone())
    }
}

fn rank(mut devices: Vec<Device>, local: &[[u8; 4]], hint: Option<&str>) -> VecDeque<String> {
    devices.retain(|d| !d.name.trim().is_empty());
    devices.sort_by_key(|d| {
        (
            !d.ipv4.iter().any(|ip| local.contains(ip)),
            Some(d.name.as_str()) != hint,
        )
    });
    devices.into_iter().map(|d| d.name).collect()
}

struct Active {
    reader: Reader,
    verified: bool,
    last_message: Option<Instant>,
}

/// One direct open or a sweep of adapters. Only verified probes can be
/// promoted. A successful open alone suffices for the idle readiness check.
struct Attempt {
    target: CapturePreference,
    fallback: Option<&'static str>,
    probes: Vec<Reader>,
    remaining: VecDeque<String>,
    opened: bool,
    any_opened: bool,
    verify_win: bool,
    // Background trial alongside the initial WinDivert reader.
    background: bool,
    started: Instant,
    round: Instant,
}

impl Attempt {
    fn discovery(&self) -> bool {
        self.target.discovers() || self.fallback.is_some()
    }

    fn clear(&mut self) {
        for reader in &self.probes {
            reader.cancel();
        }
        self.probes.clear();
    }
}

impl Drop for Attempt {
    fn drop(&mut self) {
        self.clear();
    }
}

struct Controller<D> {
    drivers: D,
    service: CaptureService,
    file: ConfigFile,
    config: CaptureConfig,
    config_error: Option<&'static str>,
    request_id: u64,
    retry: bool,
    pending: Option<CapturePreference>,
    next_id: u64,
    active: Option<Active>,
    attempt: Option<Attempt>,
    fallback: Option<&'static str>,
    error: Option<&'static str>,
    action_error: Option<&'static str>,
    failed_fallback: Option<&'static str>,
    ready: bool,
    process: bool,
    local: Vec<[u8; 4]>,
    connected_since: Option<Instant>,
    retry_at: Instant,
    delay: Duration,
}

impl<D: Drivers> Controller<D> {
    fn new(
        drivers: D,
        service: CaptureService,
        (file, config, config_error): (ConfigFile, CaptureConfig, Option<&'static str>),
        now: Instant,
    ) -> Self {
        service.0.lock().current = config.preference.clone();
        Self {
            drivers,
            service,
            file,
            config,
            config_error,
            request_id: 0,
            retry: false,
            pending: None,
            next_id: 0,
            active: None,
            attempt: None,
            fallback: None,
            error: None,
            action_error: None,
            failed_fallback: None,
            ready: false,
            process: false,
            local: Vec::new(),
            connected_since: None,
            retry_at: now,
            delay: RETRY,
        }
    }

    fn network(&mut self, process: bool, local: Vec<[u8; 4]>, now: Instant) {
        if local.is_empty() {
            self.connected_since = None;
            if let Some(active) = &mut self.active {
                active.last_message = None;
            }
            if self.failed_fallback == Some("windivertSilent") && self.action_error.is_none() {
                self.failed_fallback = None;
                self.error = None;
            }
            if self.attempt.as_ref().is_some_and(|a| a.background) {
                self.attempt = None;
            }
        } else if self.connected_since.is_none() {
            self.connected_since = Some(now);
        }
        self.process = process;
        self.local = local;
    }

    fn status(&self, now: Instant) -> CaptureStatus {
        let probing = self.attempt.as_ref().is_some_and(Attempt::discovery);
        let receiving = self
            .active
            .as_ref()
            .and_then(|a| a.last_message)
            .is_some_and(|time| now.saturating_duration_since(time) < SILENCE);
        let silent = self
            .connected_since
            .is_some_and(|at| now.duration_since(at) >= SILENCE);
        let phase = if probing && !self.local.is_empty() {
            CapturePhase::Probing
        } else if receiving {
            CapturePhase::Receiving
        } else if self.active.is_some()
            || self.ready
            || self.attempt.as_ref().is_some_and(|a| a.opened)
        {
            CapturePhase::Waiting
        } else if self.attempt.is_some() {
            CapturePhase::Starting
        } else {
            CapturePhase::Unavailable
        };
        let fallback = self
            .attempt
            .as_ref()
            .and_then(|a| a.fallback)
            .or(self.failed_fallback)
            .or(self.fallback);
        CaptureStatus {
            revision: 0,
            preference: self.config.preference.clone(),
            pending: self.pending.clone(),
            active: self.active.as_ref().map(|a| a.reader.method.clone()),
            phase,
            fallback: fallback.map(str::to_owned),
            error: self
                .action_error
                .or(self.error)
                .or(self.config_error)
                .or_else(|| {
                    (silent && !receiving && !probing && self.active.is_some())
                        .then_some("noGameData")
                })
                .map(str::to_owned),
        }
    }

    fn publish(&self, app: &AppHandle, now: Instant) {
        let mut shared = self.service.0.lock();
        if shared.request_id != self.request_id {
            return;
        }
        let mut next = self.status(now);
        next.revision = shared.status.revision;
        if next != shared.status {
            next.revision += 1;
            shared.status = next.clone();
            drop(shared);
            emit(app, next);
        }
    }

    fn backoff(&mut self, now: Instant) {
        self.retry_at = now + self.delay;
        self.delay = (2 * self.delay).min(Duration::from_secs(60));
    }

    fn fail(&mut self, reason: &'static str, now: Instant) {
        let Some(attempt) = self.attempt.take() else {
            return;
        };
        if attempt.target.mode == CaptureMode::Auto && !attempt.discovery() {
            // This branch also handles returning to Auto from fixed Npcap.
            // If the old adapter is still producing valid data, keep it and
            // commit only the change of policy.
            if attempt.verify_win
                && self
                    .active
                    .as_ref()
                    .and_then(|a| a.last_message)
                    .is_some_and(|time| now.saturating_duration_since(time) < SILENCE)
            {
                let mut attempt = attempt;
                attempt.fallback = Some(reason);
                self.attempt = Some(attempt);
                self.commit(None, now);
                return;
            }
            drop(attempt);
            self.begin(CapturePreference::default(), Some(reason), now);
            return;
        }
        log::warn!(target:"app::capture","capture_attempt_failed target={:?} reason={reason}",attempt.target);
        self.failed_fallback = attempt.fallback;
        if self.pending.take().is_none() {
            self.error = Some(reason);
            if !attempt.background {
                self.fallback = attempt.fallback;
                self.ready = false;
            }
            self.backoff(now);
        } else {
            // An unsuccessful explicit request must leave the old policy intact.
            self.action_error = Some(reason);
            self.retry_at = now;
        }
    }

    fn begin(&mut self, target: CapturePreference, fallback: Option<&'static str>, now: Instant) {
        // Switching back to Auto during a session must not interrupt a
        // functioning Npcap stream while WinDivert is still unproven.
        let verify_win = target.mode == CaptureMode::Auto
            && fallback.is_none()
            && !self.local.is_empty()
            && self
                .active
                .as_ref()
                .is_some_and(|a| a.reader.method.mode == CaptureMode::Npcap && a.verified);
        let attempt = Attempt {
            target,
            fallback,
            probes: Vec::new(),
            remaining: VecDeque::new(),
            opened: false,
            any_opened: false,
            verify_win,
            background: self.pending.is_none()
                && fallback == Some("windivertSilent")
                && self
                    .active
                    .as_ref()
                    .is_some_and(|a| a.reader.method.mode == CaptureMode::WinDivert),
            started: now,
            round: now,
        };
        let discovery = attempt.discovery();
        let direct = if attempt.target.mode == CaptureMode::Auto {
            CapturePreference::windivert()
        } else {
            attempt.target.clone()
        };
        self.attempt = Some(attempt);
        if !discovery
            && !self.retry
            && self
                .active
                .as_ref()
                .is_some_and(|a| a.reader.method == direct)
        {
            self.commit(None, now);
            return;
        }
        if discovery || direct.mode == CaptureMode::Npcap {
            let devices = match self.drivers.devices() {
                Ok(devices) if !devices.is_empty() => devices,
                Ok(_) => return self.fail("noDevices", now),
                Err(e) => return self.fail(e, now),
            };
            let names = rank(
                devices,
                &self.local,
                self.config.preferred_device.as_deref(),
            );
            if discovery {
                self.attempt.as_mut().unwrap().remaining = names;
                self.fill(now);
                return;
            }
            if !names
                .iter()
                .any(|name| Some(name) == direct.device.as_ref())
            {
                return self.fail("deviceUnavailable", now);
            }
        }
        self.next_id += 1;
        match self.drivers.open(self.next_id, direct, verify_win) {
            Ok(reader) => self.attempt.as_mut().unwrap().probes.push(reader),
            Err(e) => self.fail(e, now),
        }
    }

    fn fill(&mut self, now: Instant) {
        let attempt = self.attempt.as_mut().unwrap();
        while attempt.probes.len() < MAX_PROBES {
            let Some(name) = attempt.remaining.pop_front() else {
                break;
            };
            self.next_id += 1;
            match self
                .drivers
                .open(self.next_id, CapturePreference::npcap(Some(name)), true)
            {
                Ok(reader) => attempt.probes.push(reader),
                Err(e) => return self.fail(e, now),
            }
        }
        if attempt.probes.is_empty() {
            if attempt.any_opened {
                // A failed final group does not invalidate earlier groups.
                attempt.round = now.checked_sub(ROUND).unwrap_or(now);
            } else {
                self.fail("npcapFailed", now);
            }
        }
    }

    /// Linearization point for preference changes. A newer command invalidates
    /// every old candidate, including one whose verification is already queued.
    fn commit(&mut self, winner: Option<usize>, now: Instant) {
        let service = self.service.clone();
        let mut shared = service.0.lock();
        if shared.request_id != self.request_id {
            return;
        }
        let attempt = self.attempt.as_ref().unwrap();
        let discovery = attempt.discovery();
        let verified = discovery || attempt.verify_win;
        let keep_active = attempt.verify_win && winner.is_none();
        let mut config = self.config.clone();
        config.preference = attempt.target.clone();
        if keep_active {
            config.preferred_device = self
                .active
                .as_ref()
                .and_then(|a| a.reader.method.device.clone());
        } else if discovery && let Some(i) = winner {
            config.preferred_device = attempt.probes[i].method.device.clone();
        }
        if self.pending.is_some()
            && (self.config != config || self.config_error.is_some())
            && !(self.retry && self.config_error == Some("configInvalid"))
        {
            if let Err(e) = self.file.save(&config) {
                drop(shared);
                self.attempt = None;
                self.pending = None;
                self.action_error = Some(e);
                self.retry_at = now;
                return;
            }
            self.config_error = None;
        } else if self.config != config && self.config_error.is_none() {
            // A hint is optional. A failed hint write cannot disable capture.
            self.config_error = self.file.save(&config).err();
        }
        self.config = config;
        // The command endpoint may be called again before publication.
        shared.current = self.config.preference.clone();
        if self.pending.take().is_some() {
            self.action_error = None;
        }
        self.retry = false;
        self.failed_fallback = None;
        self.error = None;
        self.fallback = attempt.fallback;
        self.delay = RETRY;
        self.retry_at = now;
        self.ready = discovery && winner.is_none() && !keep_active;
        drop(shared);

        if let Some(index) = winner {
            let mut reader = self.attempt.as_mut().unwrap().probes.swap_remove(index);
            // Dropping the old writer joins it. Its last batch is therefore
            // always before the new reader's replay, even under backpressure.
            self.active = None;
            reader.activate();
            log::info!(target:"app::capture","capture_active id={} method={:?} fallback={:?}",reader.id,reader.method,self.fallback);
            self.active = Some(Active {
                reader,
                verified,
                last_message: verified.then_some(now),
            });
            self.connected_since = (!self.local.is_empty()).then_some(now);
        } else if discovery && !keep_active {
            self.active = None;
            if self.process {
                // Policy accepted before login. Keep these handles ready for
                // the first game packet while the process is starting.
                return;
            }
        }
        self.attempt = None;
    }

    fn event(&mut self, event: ReaderEvent, now: Instant) {
        let id = match event {
            ReaderEvent::Opened(id) | ReaderEvent::Verified(id) | ReaderEvent::Failed(id, _) => id,
        };
        if let ReaderEvent::Failed(_, reason) = event
            && self.active.as_ref().is_some_and(|a| a.reader.id == id)
        {
            let reader = self.active.take().unwrap();
            let fallback = self.config.preference.mode == CaptureMode::Auto
                && reader.reader.method.mode == CaptureMode::WinDivert;
            drop(reader);
            if fallback {
                self.fallback = Some(reason);
            }
            if let Some(attempt) = &mut self.attempt {
                if attempt.background {
                    attempt.fallback = Some(reason);
                    attempt.background = false;
                }
            } else if fallback {
                self.begin(self.config.preference.clone(), Some(reason), now);
            } else {
                self.error = Some(reason);
                self.backoff(now);
            }
            return;
        }
        let Some(attempt) = &mut self.attempt else {
            return;
        };
        let Some(i) = attempt.probes.iter().position(|r| r.id == id) else {
            return;
        };
        match event {
            ReaderEvent::Opened(_) if !attempt.discovery() && !attempt.verify_win => {
                self.commit(Some(i), now)
            }
            ReaderEvent::Opened(_) => {
                attempt.opened = true;
                attempt.any_opened = true;
                if attempt.verify_win {
                    return;
                }
                if self.local.is_empty()
                    && !attempt.background
                    && (!self.process || self.pending.is_some())
                {
                    self.commit(None, now);
                }
            }
            ReaderEvent::Verified(_) => self.commit(Some(i), now),
            ReaderEvent::Failed(_, reason) if !attempt.discovery() => self.fail(reason, now),
            ReaderEvent::Failed(_, _) => {
                attempt.probes.swap_remove(i);
                self.fill(now);
            }
        }
    }

    fn step(
        &mut self,
        now: Instant,
        confirmed: u64,
        events: impl IntoIterator<Item = ReaderEvent>,
    ) {
        if let Some(active) = &mut self.active
            && active.reader.id == confirmed
        {
            active.verified = true;
            active.last_message = Some(now);
            if self.attempt.as_ref().is_some_and(|a| a.background) {
                self.attempt = None;
            }
            if self.pending.is_none() && self.config.preference.mode == CaptureMode::Auto {
                self.error = None;
                if self.action_error.is_none() {
                    self.failed_fallback = None;
                }
            }
        }
        let request = {
            let shared = self.service.0.lock();
            if shared.request_id != self.request_id {
                self.request_id = shared.request_id;
                self.retry = shared.retry;
                shared.status.pending.clone()
            } else {
                None
            }
        };
        let new_request = request.is_some();
        if let Some(preference) = request {
            self.attempt = None;
            self.pending = Some(preference.clone());
            self.action_error = None;
            self.failed_fallback = None;
            self.error = None;
            self.delay = RETRY;
            self.begin(preference, None, now);
        }
        // A newer request or the active reader's recovery takes priority.
        // Drain ready events before a deadline can retire their probe group.
        for event in events {
            self.event(event, now);
        }
        if new_request {
            return;
        }
        if let Some(attempt) = &mut self.attempt {
            if attempt.verify_win {
                if now.duration_since(attempt.started) >= SILENCE || self.local.is_empty() {
                    self.fail("windivertSilent", now);
                }
                return;
            }
            if !attempt.discovery() {
                return;
            }
            if attempt.opened
                && self.local.is_empty()
                && !attempt.background
                && (!self.process || self.pending.is_some())
            {
                self.commit(None, now);
                return;
            }
            if now.duration_since(attempt.round) >= ROUND {
                if attempt.remaining.is_empty() && attempt.any_opened {
                    // A sweep with no match never forces an unverified switch.
                    // While waiting for first startup, keep trying indefinitely.
                    if attempt.background
                        || (self.pending.is_some()
                            && now.duration_since(attempt.started) >= SILENCE)
                    {
                        self.fail("noGameData", now);
                        return;
                    }
                    let devices = match self.drivers.devices() {
                        Ok(devices) if !devices.is_empty() => devices,
                        Ok(_) => return self.fail("noDevices", now),
                        Err(e) => return self.fail(e, now),
                    };
                    let names = rank(
                        devices,
                        &self.local,
                        self.config.preferred_device.as_deref(),
                    );
                    if names.len() == attempt.probes.len()
                        && attempt.probes.iter().all(|reader| {
                            reader
                                .method
                                .device
                                .as_ref()
                                .is_some_and(|name| names.contains(name))
                        })
                    {
                        // Do not interrupt a split frame when every card is already open.
                        attempt.round = now;
                        return;
                    }
                    attempt.remaining = names;
                    attempt.any_opened = false;
                }
                attempt.clear();
                attempt.round = now;
                attempt.opened = false;
                self.fill(now);
            }
            return;
        }
        if now < self.retry_at {
            return;
        }
        if let Some(active) = &self.active {
            if self.config.preference.mode == CaptureMode::Auto
                && !active.verified
                && active.reader.method.mode == CaptureMode::WinDivert
                && self
                    .connected_since
                    .is_some_and(|start| now.duration_since(start) >= SILENCE)
            {
                self.begin(self.config.preference.clone(), Some("windivertSilent"), now);
            }
        } else if !self.ready || self.process {
            let reason = if self.ready { self.fallback } else { None };
            self.begin(self.config.preference.clone(), reason, now);
        }
    }
}

pub(super) fn run(
    app: AppHandle,
    channel: CaptureChannel,
    confirmed: Arc<AtomicU64>,
    cancel: CancellationToken,
) {
    let service = app.state::<CaptureService>().inner().clone();
    let (events, rx) = mpsc::channel();
    let mut next_poll = Instant::now();
    let mut controller = Controller::new(
        SystemDrivers { channel, events },
        service.clone(),
        ConfigFile::load(&app),
        next_poll,
    );
    let mut lookup_failed = false;
    let mut wake_event = None;
    while !cancel.is_cancelled() {
        let now = Instant::now();
        if now >= next_poll || service.0.lock().request_id != controller.request_id {
            match game_network_state() {
                Ok((process, addresses)) => {
                    lookup_failed = false;
                    controller.network(process, addresses, now);
                }
                Err(e) => {
                    // Unknown is not offline. Keep probes available, but do
                    // not start the silence timer based on a failed lookup.
                    controller.process = true;
                    if !lookup_failed {
                        log::warn!(target:"app::capture","game connection lookup failed: {e}");
                        lookup_failed = true;
                    }
                }
            }
            next_poll = now
                + Duration::from_secs(
                    if controller.attempt.is_none()
                        && controller.active.as_ref().is_some_and(|a| a.verified)
                    {
                        5
                    } else {
                        1
                    },
                );
        }
        let events = wake_event.into_iter().chain(rx.try_iter());
        controller.step(now, confirmed.swap(0, Ordering::Acquire), events);
        controller.publish(&app, now);
        wake_event = rx.recv_timeout(Duration::from_millis(50)).ok();
    }
    service.stop(&app);
    drop(controller);
    log::info!(target:"app::capture","capture manager stopped");
}

#[cfg(test)]
#[path = "capture_manager_tests.rs"]
mod tests;
