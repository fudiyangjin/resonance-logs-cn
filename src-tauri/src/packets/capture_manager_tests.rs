//! Virtual time and fake drivers keep policy tests independent of local drivers,
//! network traffic, and real sleeps.
use super::*;
use ReaderEvent::{Failed, Opened, Verified};

const IP: [u8; 4] = [10, 1, 1, 23];
struct Fake {
    devices: Result<Vec<Device>, &'static str>,
}

impl Drivers for Fake {
    fn devices(&self) -> Result<Vec<Device>, &'static str> {
        self.devices.clone()
    }

    fn open(
        &self,
        id: u64,
        method: CapturePreference,
        _probe: bool,
    ) -> Result<Reader, &'static str> {
        Ok(Reader::mock(id, method))
    }
}

fn device(name: &str) -> Device {
    Device {
        name: name.into(),
        description: None,
        ipv4: if name == "virtual" {
            vec![IP]
        } else {
            Vec::new()
        },
    }
}

fn fixed(name: &str) -> CapturePreference {
    CapturePreference::npcap(Some(name.into()))
}

fn setup(pref: CapturePreference, now: Instant) -> (Controller<Fake>, tempfile::TempDir) {
    let dir = tempfile::tempdir().unwrap();
    let file = ConfigFile {
        path: Some(dir.path().join("packetCapture.json")),
    };
    let mut config = CaptureConfig::default();
    config.preference = pref;
    file.save(&config).unwrap();
    let drivers = Fake {
        devices: Ok(vec![device("wired"), device("virtual")]),
    };
    let controller = Controller::new(
        drivers,
        CaptureService::default(),
        (file, config, None),
        now,
    );
    (controller, dir)
}

impl Controller<Fake> {
    fn tick(&mut self, now: Instant, confirmed: u64) {
        self.step(now, confirmed, []);
    }

    fn request(&mut self, pref: CapturePreference, now: Instant) {
        self.service.submit(Some(pref)).unwrap();
        self.tick(now, 0);
    }

    fn saved(&self) -> CaptureConfig {
        serde_json::from_slice(&std::fs::read(self.file.path.as_ref().unwrap()).unwrap()).unwrap()
    }

    fn ids(&self) -> Vec<u64> {
        self.attempt
            .as_ref()
            .unwrap()
            .probes
            .iter()
            .map(|p| p.id)
            .collect()
    }

    fn active_id(&self) -> u64 {
        self.active.as_ref().unwrap().reader.id
    }
}

#[test]
fn late_launch_waits_indefinitely_and_chooses_only_the_verified_adapter() {
    let start = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::default(), start);
    c.tick(start, 0);
    assert_eq!(c.ids(), [1]);
    c.event(Failed(1, "windivertMissing"), start);
    assert_eq!(c.ids(), [2, 3]);
    c.event(Opened(2), start);
    let login = start + Duration::from_secs(7200);
    c.tick(login, 0);
    assert_eq!(c.status(login).phase, CapturePhase::Waiting);
    assert!(c.attempt.is_none() && c.active.is_none());
    c.network(true, vec![], login);
    c.tick(login, 0);
    c.event(Opened(4), login);
    assert_eq!(c.status(login).phase, CapturePhase::Waiting);
    c.network(true, vec![IP], login);
    c.event(Opened(5), login);
    assert_eq!(c.status(login).phase, CapturePhase::Probing);
    c.event(Verified(5), login);
    c.event(Verified(4), login);
    c.event(Failed(1, "windivertFailed"), login);
    let status = c.status(login);
    assert_eq!(status.active, Some(fixed("virtual")));
    assert_eq!(status.fallback.as_deref(), Some("windivertMissing"));
    assert_eq!(status.phase, CapturePhase::Receiving);
    assert_eq!(c.saved().preference, CapturePreference::default());
    assert_eq!(c.saved().preferred_device.as_deref(), Some("virtual"));
}

#[test]
fn silence_counts_only_connected_time_and_win_recovery_cancels_the_trial() {
    let start = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::default(), start);
    c.tick(start, 0);
    c.event(Opened(1), start);
    let login = start + Duration::from_secs(3600);
    c.tick(login, 0);
    assert!(c.attempt.is_none());
    c.network(true, vec![IP], login);
    c.tick(login + SILENCE - Duration::from_millis(1), 0);
    assert!(c.attempt.is_none());
    let t = login + SILENCE;
    c.tick(t, 0);
    assert_eq!(c.active_id(), 1);
    assert_eq!(c.ids(), [2, 3]);
    c.event(Opened(2), t);
    c.step(t, 1, [Verified(2)]);
    assert_eq!(c.status(t).phase, CapturePhase::Receiving);
    assert_eq!(c.active_id(), 1);
    assert!(c.attempt.is_none() && c.status(t).fallback.is_none());
    c.network(false, Vec::new(), t);
    assert_eq!(c.status(t).phase, CapturePhase::Waiting);
}

#[test]
fn failed_soft_trial_keeps_reader_and_retries_only_after_backoff() {
    let start = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::default(), start);
    c.network(true, vec![IP], start);
    c.tick(start, 0);
    c.event(Opened(1), start);
    let t = start + SILENCE;
    c.drivers.devices = Err("npcapMissing");
    c.tick(t, 0);
    assert_eq!(c.status(t).fallback.as_deref(), Some("windivertSilent"));
    assert_eq!(c.status(t).error.as_deref(), Some("npcapMissing"));
    c.drivers.devices = Ok(vec![device("virtual")]);
    c.tick(t, 0);
    assert!(c.attempt.is_none());
    let t = t + RETRY;
    c.tick(t, 0);
    c.event(Opened(2), t);
    assert_eq!(c.active_id(), 1);
    c.event(Verified(2), t);
    assert_eq!(c.active_id(), 2);
    assert_eq!(c.status(t).fallback.as_deref(), Some("windivertSilent"));
    assert_eq!(c.status(t).error, None);
}

#[test]
fn fixed_modes_do_not_change_driver_or_adapter_automatically() {
    let start = Instant::now();
    for pref in [CapturePreference::windivert(), fixed("wired")] {
        let (mut c, _dir) = setup(pref.clone(), start);
        c.network(true, vec![IP], start);
        c.tick(start, 0);
        c.event(Opened(1), start);
        c.tick(start + SILENCE, 0);
        assert!(c.attempt.is_none());
        assert_eq!(
            c.status(start + SILENCE).error.as_deref(),
            Some("noGameData")
        );
        c.event(Failed(1, "driverFailed"), start + SILENCE);
        assert_eq!(c.status(start + SILENCE).phase, CapturePhase::Unavailable);
        c.tick(start + SILENCE + RETRY, 0);
        assert_eq!(c.attempt.as_ref().unwrap().probes[0].method, pref);
    }
}

#[test]
fn explicit_requests_are_atomic_and_the_latest_wins_even_before_next_tick() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::default(), now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    c.request(fixed("wired"), now);
    c.service.submit(Some(fixed("virtual"))).unwrap();
    c.event(Opened(2), now);
    assert_eq!(c.active_id(), 1);
    assert_eq!(c.saved().preference, CapturePreference::default());
    c.tick(now, 0);
    c.event(Opened(3), now);
    c.event(Opened(2), now);
    assert_eq!(c.active_id(), 3);
    assert_eq!(c.saved().preference, fixed("virtual"));
    assert!(c.pending.is_none());
    c.service.submit(None).unwrap();
    c.tick(now, 0);
    assert_eq!(c.ids(), [4]);
    c.event(Failed(4, "npcapFailed"), now);
    assert_eq!(c.active_id(), 3);
    assert_eq!(c.status(now).error.as_deref(), Some("npcapFailed"));
}

#[test]
fn open_or_save_failure_preserves_the_old_configuration_and_reader() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::windivert(), now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    c.request(fixed("not-enumerated"), now);
    assert_eq!(c.status(now).error.as_deref(), Some("deviceUnavailable"));
    assert_eq!(c.active_id(), 1);
    c.request(fixed("wired"), now);
    c.event(Failed(2, "npcapFailed"), now);
    assert_eq!(c.active_id(), 1);
    let path = c.file.path.take();
    c.request(fixed("virtual"), now);
    c.event(Opened(3), now);
    c.file.path = path;
    assert_eq!(c.active_id(), 1);
    assert_eq!(c.status(now).error.as_deref(), Some("saveFailed"));
    assert_eq!(c.saved().preference, CapturePreference::windivert());
    assert!(c.pending.is_none());
}

#[test]
fn connected_manual_discovery_keeps_the_previous_source_until_verified() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::windivert(), now);
    c.network(true, vec![IP], now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    c.tick(now, 1);
    c.request(CapturePreference::npcap(None), now);
    assert_eq!(
        c.attempt.as_ref().unwrap().probes[0].method,
        fixed("virtual")
    );
    c.event(Opened(2), now);
    c.event(Failed(3, "npcapFailed"), now);
    assert_eq!(c.active_id(), 1);
    assert!(c.pending.is_some());
    assert_eq!(c.saved().preference, CapturePreference::windivert());
    c.event(Verified(2), now);
    assert_eq!(c.active_id(), 2);
    assert!(c.saved().preference.discovers());
    c.request(CapturePreference::default(), now);
    c.event(Opened(4), now);
    assert_eq!(c.active_id(), 2);
    c.event(Verified(4), now);
    assert_eq!(c.active_id(), 4);
    assert_eq!(c.saved().preference, CapturePreference::default());
}

#[test]
fn idle_manual_discovery_accepts_only_after_a_successful_open() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::windivert(), now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    c.request(CapturePreference::npcap(None), now);
    c.event(Failed(2, "npcapFailed"), now);
    c.event(Failed(3, "npcapFailed"), now);
    assert_eq!(c.active_id(), 1);
    assert_eq!(c.saved().preference, CapturePreference::windivert());
    c.request(CapturePreference::npcap(None), now);
    c.event(Opened(4), now);
    assert!(c.saved().preference.discovers());
    assert_eq!(c.status(now).phase, CapturePhase::Waiting);
    assert!(c.attempt.is_none() && c.active.is_none());
}

#[test]
fn queued_match_wins_before_rotation_at_the_round_deadline() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::npcap(None), now);
    c.drivers.devices = Ok(["wired", "a", "b", "c"].map(device).to_vec());
    c.network(true, vec![IP], now);
    c.tick(now, 0);
    assert_eq!(c.ids(), [1, 2, 3]);
    c.event(Opened(1), now);

    // An unrelated open wakes the manager with the match already behind it.
    c.step(now + ROUND, 0, [Opened(2), Verified(1)]);

    assert_eq!(c.active_id(), 1);
    assert!(c.attempt.is_none());
    assert_eq!(c.saved().preferred_device.as_deref(), Some("wired"));
}

#[test]
fn manual_request_supersedes_a_queued_match_at_the_round_deadline() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::npcap(None), now);
    c.network(true, vec![IP], now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    c.service.submit(Some(fixed("wired"))).unwrap();

    c.step(now + ROUND, 0, [Verified(1)]);

    assert!(c.active.is_none());
    assert_eq!(c.pending, Some(fixed("wired")));
    assert_eq!(c.ids(), [3]);
}

#[test]
fn failed_last_group_does_not_discard_earlier_working_adapters() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::npcap(None), now);
    c.drivers.devices = Ok(["wired", "a", "b", "c", "virtual"].map(device).to_vec());
    c.config.preferred_device = Some("c".into());
    c.network(true, vec![IP], now);
    c.tick(now, 0);
    let readers = &c.attempt.as_ref().unwrap().probes;
    assert_eq!(readers.len(), MAX_PROBES);
    assert_eq!(readers[0].method, fixed("virtual"));
    assert_eq!(readers[1].method, fixed("c"));
    c.event(Opened(1), now);
    let next = now + ROUND;
    c.tick(next, 0);
    assert_eq!(c.ids(), [4, 5]);
    c.event(Failed(4, "npcapFailed"), next);
    c.event(Failed(5, "npcapFailed"), next);
    c.tick(next, 0);
    assert_eq!(c.ids(), [6, 7, 8]);
    assert_eq!(c.status(next).error, None);
}

#[test]
fn auto_return_keeps_a_working_npcap_reader_if_win_stays_silent() {
    let now = Instant::now();
    let (mut c, _dir) = setup(fixed("virtual"), now);
    c.network(true, vec![IP], now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    c.tick(now, 1);
    c.request(CapturePreference::default(), now);
    c.event(Opened(2), now);
    c.tick(now + SILENCE, 1);
    assert_eq!(c.active_id(), 1);
    assert!(c.attempt.is_none() && c.pending.is_none());
    assert_eq!(
        c.status(now + SILENCE).fallback.as_deref(),
        Some("windivertSilent")
    );
    assert_eq!(c.saved().preference, CapturePreference::default());
    assert_eq!(c.saved().preferred_device.as_deref(), Some("virtual"));
}

#[test]
fn win_read_failure_promotes_a_background_search_to_hard_fallback() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::default(), now);
    c.network(true, vec![IP], now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    let now = now + SILENCE;
    c.tick(now, 0);
    c.event(Opened(2), now);
    c.event(Failed(1, "windivertFailed"), now);
    c.tick(now + ROUND, 1);
    assert!(c.active.is_none());
    c.event(Verified(2), now + ROUND);
    assert_eq!(c.active_id(), 2);
    assert_eq!(
        c.status(now + ROUND).fallback.as_deref(),
        Some("windivertFailed")
    );
}

#[test]
fn missing_both_drivers_can_be_retried_without_restarting() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::default(), now);
    c.drivers.devices = Err("npcapMissing");
    c.tick(now, 0);
    c.event(Failed(1, "windivertBlocked"), now);
    let status = c.status(now);
    assert_eq!(status.phase, CapturePhase::Unavailable);
    assert_eq!(status.fallback.as_deref(), Some("windivertBlocked"));
    assert_eq!(status.error.as_deref(), Some("npcapMissing"));
    c.drivers.devices = Ok(vec![device("virtual")]);
    c.service.submit(None).unwrap();
    c.tick(now, 0);
    c.event(Failed(2, "windivertBlocked"), now);
    c.event(Opened(3), now);
    assert_eq!(c.status(now).phase, CapturePhase::Waiting);
    assert_eq!(c.status(now).error, None);
    assert!(c.pending.is_none());
}

#[test]
fn unverified_explicit_change_times_out_without_disrupting_the_old_source() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::windivert(), now);
    c.network(true, vec![IP], now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    c.request(CapturePreference::npcap(None), now);
    c.event(Opened(2), now);
    c.tick(now + SILENCE, 1);
    assert!(c.pending.is_none());
    assert_eq!(c.active_id(), 1);
    assert_eq!(c.status(now + SILENCE).error.as_deref(), Some("noGameData"));
    assert_eq!(c.saved().preference, CapturePreference::windivert());
}

#[test]
fn reconnect_resets_initial_silence_deadline() {
    let now = Instant::now();
    let (mut c, _dir) = setup(CapturePreference::default(), now);
    c.tick(now, 0);
    c.event(Opened(1), now);
    c.network(true, vec![IP], now);
    c.network(true, vec![], now + SILENCE);
    c.network(true, vec![IP], now + SILENCE * 2);
    c.tick(now + SILENCE * 2, 0);
    assert!(c.attempt.is_none());
    c.tick(now + SILENCE * 3, 0);
    assert!(c.attempt.as_ref().unwrap().background);
}
