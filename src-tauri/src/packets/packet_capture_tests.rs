use super::*;
use crate::packets::capture_source::{CapturedPacket, PacketFormat};
use crate::packets::game_connections::TEST_GAME_PID;
use crate::packets::opcodes::{FragmentType, Pkt, WORLD_NTF_SERVICE_ID};
use blueprotobuf_lib::blueprotobuf;
use prost::Message;

const ID: u64 = 17;
const LIMIT: Duration = Duration::from_secs(3);

/// Each pump announces itself before blocking. Empty batches are an idle
/// wake-up. The watchdog outlasts the test deadline so it cannot mask a
/// missing cancellation signal.
struct ScriptedSource {
    entered: Sender<()>,
    input: Receiver<Vec<Vec<u8>>>,
    wake: Sender<Vec<Vec<u8>>>,
}

impl PacketSource for ScriptedSource {
    fn pump(
        &mut self,
        on_packet: &mut dyn FnMut(CapturedPacket<'_>),
    ) -> Result<usize, CaptureError> {
        let _ = self.entered.send(());
        let packets = self
            .input
            .recv_timeout(LIMIT * 2)
            .map_err(|err| CaptureError::Npcap(err.to_string()))?;
        for data in &packets {
            on_packet(CapturedPacket {
                format: PacketFormat::RawIp,
                data,
                captured_at: Instant::now(),
            });
        }
        Ok(packets.len())
    }

    fn read_waker(&self) -> Option<ReadWaker> {
        let wake = self.wake.clone();
        Some(Box::new(move || {
            let _ = wake.send(Vec::new());
        }))
    }
}

struct SessionTest {
    reader: Reader,
    events: Receiver<ReaderEvent>,
    entered: Receiver<()>,
    input: Sender<Vec<Vec<u8>>>,
    raw: Receiver<RawBatch>,
    control: Sender<FlowControl>,
    output: CaptureChannel,
    finished: Receiver<Result<(), CaptureError>>,
}

impl SessionTest {
    fn start(probing: bool) -> Self {
        let (events_tx, events) = mpsc::channel();
        let (promote_tx, promote) = mpsc::channel();
        let (raw_tx, raw) = mpsc::sync_channel(1);
        let (control, control_rx) = mpsc::channel();
        let (input, input_rx) = mpsc::channel();
        let (entered_tx, entered) = mpsc::channel();
        let (done, finished) = mpsc::channel();
        let mut reader = Reader::mock(ID, CapturePreference::npcap(Some("mock".into())));
        reader.promote = Some(promote_tx);
        let output = CaptureChannel {
            raw: raw_tx,
            control: Arc::new(Mutex::new(control_rx)),
            backlog: Arc::default(),
            game_pid: Arc::default(),
            connections: SharedGameConnections::with_test_game(),
        };
        let session = ReadSession {
            id: ID,
            events: events_tx,
            promote,
            cancel: reader.cancel.clone(),
            wake: reader.wake.clone(),
            output: output.clone(),
        };
        let source = ScriptedSource {
            entered: entered_tx,
            input: input_rx,
            wake: input.clone(),
        };
        // Do not let Reader::drop perform an unbounded join on a failing test.
        std::thread::spawn(move || {
            let _ = done.send(session.read(Box::new(source), probing));
        });
        assert!(matches!(
            events.recv_timeout(LIMIT),
            Ok(ReaderEvent::Opened(ID))
        ));
        Self {
            reader,
            events,
            entered,
            input,
            raw,
            control,
            output,
            finished,
        }
    }

    fn send(&self, packets: Vec<Vec<u8>>) {
        self.entered.recv_timeout(LIMIT).expect("driver is waiting");
        self.input.send(packets).unwrap();
    }

    fn verified(&self) {
        assert!(matches!(
            self.events.recv_timeout(LIMIT),
            Ok(ReaderEvent::Verified(ID))
        ));
        assert!(self.raw.try_recv().is_err());
        assert_eq!(self.output.backlog.load(Ordering::Relaxed), 0);
        assert_eq!(self.output.game_pid.load(Ordering::Acquire), 0);
    }

    fn stop(self) {
        let wake = self.reader.wake.clone();
        drop(self.reader);
        self.finished
            .recv_timeout(LIMIT)
            .expect("session stopped")
            .unwrap();
        assert!(wake.lock().is_none());
    }
}

fn packet(sequence: u32, payload: &[u8]) -> Vec<u8> {
    let mut data = Vec::new();
    etherparse::PacketBuilder::ipv4([20, 0, 0, 1], [10, 0, 0, 1], 64)
        .tcp(5_003, 40_000, sequence, 65_535)
        .ack(1)
        .write(&mut data, payload)
        .unwrap();
    data
}

fn skill_frame() -> Vec<u8> {
    let payload = blueprotobuf::SyncServerSkillEnd {
        skill_uuid: Some(1714),
    }
    .encode_to_vec();
    let mut frame = ((22 + payload.len()) as u32).to_be_bytes().to_vec();
    frame.extend_from_slice(&(FragmentType::Notify as u16).to_be_bytes());
    frame.extend_from_slice(&WORLD_NTF_SERVICE_ID.to_be_bytes());
    frame.extend_from_slice(&0u32.to_be_bytes());
    frame.extend_from_slice(&(Pkt::SyncServerSkillEnd as u32).to_be_bytes());
    frame.extend_from_slice(&payload);
    frame
}

#[test]
fn driver_errors_distinguish_missing_denied_and_blocked_windows_drivers() {
    for (code, expected) in [
        (2, "windivertMissing"),
        (3, "windivertMissing"),
        (126, "windivertMissing"),
        (5, "windivertDenied"),
        (225, "windivertBlocked"),
        (226, "windivertBlocked"),
        (577, "windivertBlocked"),
        (1275, "windivertBlocked"),
        (87, "windivertFailed"),
    ] {
        let io_error = || std::io::Error::from_raw_os_error(code);
        for error in [
            CaptureError::WinDivertOpen(io_error()),
            CaptureError::WinDivertRecv(io_error()),
        ] {
            assert_eq!(driver_error(&error), expected, "{error:?}");
        }
    }
    assert_eq!(
        driver_error(&CaptureError::Npcap("error 225".into())),
        "npcapFailed"
    );
}

#[test]
fn unactivated_direct_source_stops_without_reading() {
    let session = SessionTest::start(false);
    drop(session.reader);
    session.finished.recv_timeout(LIMIT).unwrap().unwrap();
    assert!(session.entered.try_recv().is_err());
    assert!(session.raw.try_recv().is_err());
}

#[test]
fn cancelling_an_idle_reader_wakes_the_driver_and_releases_its_waker() {
    let mut session = SessionTest::start(false);
    session.reader.activate();
    session.entered.recv_timeout(LIMIT).unwrap();
    assert!(session.reader.wake.lock().is_some());
    session.stop();
}

#[test]
fn losing_a_verified_probe_discards_the_replay_and_leaves_the_active_pid_alone() {
    let session = SessionTest::start(true);
    session.send(vec![packet(100, &skill_frame())]);
    session.verified();
    drop(session.reader);
    session.finished.recv_timeout(LIMIT).unwrap().unwrap();
    assert!(session.raw.try_recv().is_err());
    assert_eq!(session.output.game_pid.load(Ordering::Acquire), 0);
}

#[test]
fn promotion_replays_split_frame_and_rest_of_matching_batch_once() {
    let mut session = SessionTest::start(true);
    let frame = skill_frame();
    session.send(vec![packet(100, &frame[..4])]);
    session.send(vec![
        packet(104, &frame[4..]),
        packet(100 + frame.len() as u32, b"tail"),
    ]);
    session.verified();
    session.reader.activate();
    let batch = session.raw.recv_timeout(LIMIT).unwrap();
    assert_eq!(batch.len(), 3);
    assert_eq!(batch[0].payload.as_ref(), &frame[..4]);
    assert_eq!(batch[1].payload.as_ref(), &frame[4..]);
    assert_eq!(batch[2].payload.as_ref(), b"tail");
    assert!(batch.iter().all(|segment| segment.source_id == ID));
    assert_eq!(
        session.output.game_pid.load(Ordering::Acquire),
        TEST_GAME_PID
    );
    session.entered.recv_timeout(LIMIT).unwrap();
    assert!(session.raw.try_recv().is_err());
    assert!(session.events.try_recv().is_err());
    session.stop();
}

#[test]
fn only_the_active_reader_can_apply_its_own_flow_control() {
    let mut session = SessionTest::start(false);
    session.reader.activate();
    session.send(vec![packet(100, b"a")]);
    let first = session.raw.recv_timeout(LIMIT).unwrap();
    let ignore = |source_id| FlowControl::Ignore {
        source_id,
        server: first[0].server,
        game: first[0].game,
        generation: first[0].generation,
    };
    // An idle read advances the worker to its next control check.
    session.control.send(ignore(ID - 1)).unwrap();
    session.send(vec![]);
    session.send(vec![packet(101, b"b")]);
    let second = session.raw.recv_timeout(LIMIT).unwrap();
    assert_eq!(second[0].sequence, 101);
    session.control.send(ignore(ID)).unwrap();
    session.send(vec![]);
    session.send(vec![packet(102, b"c")]);
    session.entered.recv_timeout(LIMIT).unwrap();
    assert!(session.raw.try_recv().is_err());
    session.stop();
}

#[test]
fn cancelling_a_full_queue_releases_only_the_unsent_batch() {
    let mut session = SessionTest::start(false);
    session.reader.activate();
    session.send(vec![packet(100, b"queued")]);
    session.send(vec![packet(106, b"pending")]);
    let deadline = Instant::now() + LIMIT;
    while session.output.backlog.load(Ordering::Relaxed) < 2 {
        assert!(
            Instant::now() < deadline,
            "reader did not reach the full queue"
        );
        std::thread::sleep(Duration::from_millis(1));
    }
    session.reader.cancel();
    session.finished.recv_timeout(LIMIT).unwrap().unwrap();
    assert_eq!(session.output.backlog.load(Ordering::Relaxed), 1);
    let queued = session.raw.try_recv().unwrap();
    assert_eq!(queued[0].sequence, 100);
    assert!(session.raw.try_recv().is_err());
}
