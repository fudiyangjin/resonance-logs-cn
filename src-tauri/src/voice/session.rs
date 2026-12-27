//! A single lazy local TTS process. The operation guard serializes callers.
//! A process is reusable only after its matching, complete batch terminator.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::time::{Duration, Instant, SystemTime};

use log::warn;
use parking_lot::{Condvar, Mutex};
use serde::Deserialize;
use tokio_util::sync::CancellationToken;

use super::error::{VoiceError, VoiceResult};
use super::generator::{GenerationOutcome, handle_event, hide_window};
use super::model_manager::ModelValidationFingerprint;
use super::models::{
    EngineBackend, EngineProbe, SIDECAR_PROTOCOL_VERSION, SidecarEvent, SidecarJob,
    VoiceGenerationProgress,
};

const SESSION_VERSION: u32 = 1;
const HELLO_TIMEOUT: Duration = Duration::from_secs(15);
const POLL: Duration = Duration::from_millis(50);
const MAX_LINE: usize = 64 * 1024;

/// Deliberately excludes source, phrases, and item options. Every run must
/// resolve its own speaker, even when the GGUF weights are still resident.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct SessionKey {
    backend: EngineBackend,
    devices: Vec<String>,
    session: bool,
    source_commit: String,
    sidecar: PathBuf,
    executable_stamp: (u64, Option<SystemTime>),
    transformer: String,
    tokenizer: String,
    model_sha256: String,
    // Covers both GGUFs (receipt SHA, file names, sizes and mtimes).
    fingerprint: ModelValidationFingerprint,
}

impl SessionKey {
    pub(super) fn new(
        sidecar: PathBuf,
        backend: EngineBackend,
        probe: &EngineProbe,
        job: &SidecarJob,
        model_sha256: &str,
        fingerprint: ModelValidationFingerprint,
    ) -> VoiceResult<Self> {
        let metadata =
            std::fs::metadata(&sidecar).map_err(|e| VoiceError::io_at("stat", &sidecar, e))?;
        Ok(Self {
            backend,
            devices: probe
                .devices
                .iter()
                .filter(|device| device.backend == backend)
                .map(|device| device.name.clone())
                .collect(),
            session: probe.session_protocol == Some(SESSION_VERSION),
            source_commit: probe.source_commit.clone(),
            sidecar,
            executable_stamp: (metadata.len(), metadata.modified().ok()),
            transformer: job.transformer_path.clone(),
            tokenizer: job.tokenizer_path.clone(),
            model_sha256: model_sha256.to_owned(),
            fingerprint,
        })
    }

    fn command(&self, job_file: &Path) -> Command {
        let mut command = Command::new(&self.sidecar);
        if self.session {
            command.arg("--session");
        } else {
            command.arg("--job").arg(job_file);
        }
        command.arg("--backend").arg(self.backend.as_str());
        command
    }
}

struct Parked {
    key: SessionKey,
    process: Process,
    deadline: Instant,
}

#[derive(Default)]
struct State {
    idle: Option<Parked>,
    watching: bool,
    closed: bool,
}

#[derive(Default)]
struct Slot {
    state: Mutex<State>,
    wake: Condvar,
}

impl Slot {
    // Re-check the current deadline *under the lease lock*. An expired
    // timer can never kill a new child or a batch that is already running.
    fn watch(self: Arc<Self>) {
        let mut state = self.state.lock();
        while let Some(parked) = state.idle.as_ref() {
            let deadline = parked.deadline;
            if Instant::now() >= deadline {
                state.idle.take();
                break;
            }
            self.wake.wait_until(&mut state, deadline);
        }
        state.watching = false;
    }
}

pub(super) struct SessionRunner {
    slot: Arc<Slot>,
    idle_timeout: Duration,
    progress_timeout: Duration,
}

impl Default for SessionRunner {
    fn default() -> Self {
        Self {
            slot: Arc::default(),
            idle_timeout: Duration::from_secs(60),
            progress_timeout: Duration::from_secs(180),
        }
    }
}

impl SessionRunner {
    /// Called with the operation guard held before replacing model files.
    pub(super) fn release(&self) {
        self.slot.state.lock().idle.take();
        self.slot.wake.notify_one();
    }

    pub(super) fn shutdown(&self) {
        let mut state = self.slot.state.lock();
        state.closed = true;
        state.idle.take();
        self.slot.wake.notify_one();
    }

    pub(super) fn run(
        &self,
        key: SessionKey,
        job: &SidecarJob,
        job_path: &Path,
        cancel: &CancellationToken,
        emit: impl FnMut(VoiceGenerationProgress),
    ) -> VoiceResult<GenerationOutcome> {
        let json =
            serde_json::to_vec(job).map_err(|e| VoiceError::json("serialize sidecar job", e))?;
        std::fs::write(job_path, json).map_err(|e| VoiceError::io_at("write", job_path, e))?;
        let command = key.command(job_path);
        self.execute(key, job, job_path, cancel, emit, || command)
    }

    fn execute(
        &self,
        key: SessionKey,
        job: &SidecarJob,
        job_path: &Path,
        cancel: &CancellationToken,
        mut emit: impl FnMut(VoiceGenerationProgress),
        command: impl FnOnce() -> Command,
    ) -> VoiceResult<GenerationOutcome> {
        // Only the idle watcher, model mutation, and shutdown also take this
        // lock. Cancellation uses the token directly, never the lease.
        let mut state = self.slot.state.lock();
        if state.closed || cancel.is_cancelled() {
            return Err(cancelled());
        }
        let cached = state.idle.take().and_then(|mut idle| {
            (idle.key == key && Instant::now() < idle.deadline && idle.process.available())
                .then_some(idle.process)
        });
        let mut process = match cached {
            Some(process) => process,
            None => Process::start(command(), &key, cancel)?,
        };
        log::debug!(target: "app::voice", "TTS backend={} pid={} reused={}",
            key.backend.as_str(), process.child.id(), process.idle);
        let request_id = if key.session {
            Some(process.send(job_path, &key.model_sha256, cancel)?)
        } else {
            None
        };
        // No fallback or replay after writing a request: even an EOF before
        // the first acknowledgement may follow a successful file rename.
        let mut outcome = GenerationOutcome::default();
        let timeout = if key.session {
            self.progress_timeout
        } else {
            Duration::from_secs(600)
        };
        let mut pending: HashMap<_, _> = job
            .items
            .iter()
            .map(|item| (item.id.as_str(), item.output_path.as_str()))
            .collect();
        loop {
            let message = match process.next(cancel, timeout) {
                Ok(message) => message,
                Err(VoiceError::Process(error)) if !outcome.item_results.is_empty() => {
                    // The child stopped without a terminator. Preserve only
                    // confirmed items. Unacknowledged files are rolled back.
                    outcome.failed += pending.len() as u32;
                    emit(VoiceGenerationProgress::Fatal { error });
                    return Ok(outcome);
                }
                Err(error) => return Err(error),
            };
            if message.request_id != request_id {
                return Err(VoiceError::Incompatible(
                    "sidecar response belongs to a different request".into(),
                ));
            }
            match &message.event {
                SidecarEvent::Hello { .. } => {
                    return Err(VoiceError::Incompatible(
                        "duplicate sidecar handshake".into(),
                    ));
                }
                SidecarEvent::Fatal { error } => {
                    emit(VoiceGenerationProgress::Fatal {
                        error: error.clone(),
                    });
                    return Err(VoiceError::Process(error.clone()));
                }
                SidecarEvent::Item {
                    id,
                    status,
                    output_path,
                    ..
                } => {
                    let Some(&expected) = pending.get(id.as_str()) else {
                        return Err(VoiceError::Security(format!(
                            "unknown or repeated sidecar item {id}"
                        )));
                    };
                    match status.as_str() {
                        "start" => {}
                        "ok" | "error" => {
                            if status == "ok" && output_path.as_deref() != Some(expected) {
                                return Err(VoiceError::Security(format!(
                                    "unexpected sidecar output path for {id}"
                                )));
                            }
                            pending.remove(id.as_str());
                        }
                        _ => {
                            return Err(VoiceError::Incompatible(
                                "unexpected sidecar item status".into(),
                            ));
                        }
                    }
                }
                SidecarEvent::Batch {
                    completed,
                    failed,
                    status,
                } => {
                    if !pending.is_empty()
                        || *completed != outcome.completed
                        || *failed != outcome.failed
                        || status != if *failed == 0 { "ok" } else { "partial" }
                    {
                        return Err(VoiceError::Incompatible(
                            "inconsistent sidecar batch summary".into(),
                        ));
                    }
                    break;
                }
                SidecarEvent::Stage { .. } => {}
            }
            handle_event(&mut outcome, message.event, &mut emit);
        }
        if cancel.is_cancelled() {
            return Err(cancelled());
        }
        if key.session {
            process.idle = true;
            state.idle = Some(Parked {
                key,
                process,
                deadline: Instant::now() + self.idle_timeout,
            });
            if !state.watching {
                let slot = Arc::clone(&self.slot);
                match std::thread::Builder::new()
                    .name("tts-idle".into())
                    .spawn(move || slot.watch())
                {
                    Ok(_) => state.watching = true,
                    Err(e) => {
                        warn!(target: "app::voice", "cannot start TTS idle timer: {e}");
                        state.idle.take();
                    }
                }
            }
        } else {
            process.wait_for_exit(Duration::from_secs(2));
        }
        Ok(outcome)
    }
}

#[derive(Deserialize)]
struct Message {
    #[serde(default)]
    session_protocol: Option<u32>,
    #[serde(default)]
    request_id: Option<String>,
    #[serde(flatten)]
    event: SidecarEvent,
}

fn cancelled() -> VoiceError {
    VoiceError::Cancelled("voice generation cancelled".into())
}

struct Process {
    child: Child,
    messages: Receiver<VoiceResult<Message>>,
    sequence: u64,
    idle: bool,
}

impl Process {
    fn start(
        mut command: Command,
        key: &SessionKey,
        cancel: &CancellationToken,
    ) -> VoiceResult<Self> {
        hide_window(&mut command);
        let mut child = command
            .stdin(if key.session {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| VoiceError::io_at("start sidecar", &key.sidecar, e))?;
        let stdout = child.stdout.take().expect("stdout is piped");
        let stderr = child.stderr.take().expect("stderr is piped");
        let (sender, messages) = mpsc::sync_channel(64);
        let process = Self {
            child,
            messages,
            sequence: 0,
            idle: false,
        };
        // Reading stdout must never block cancellation or a hung-child timeout.
        std::thread::Builder::new()
            .name("tts-stdout".into())
            .spawn(move || {
                let mut input = BufReader::new(stdout);
                let mut line = String::new();
                loop {
                    line.clear();
                    match input
                        .by_ref()
                        .take(MAX_LINE as u64 + 1)
                        .read_line(&mut line)
                    {
                        Ok(0) => break,
                        Ok(n) if n > MAX_LINE => {
                            let _ = sender.send(Err(VoiceError::Incompatible(
                                "oversized sidecar event".into(),
                            )));
                            break;
                        }
                        Ok(_) if line.trim().is_empty() => continue,
                        Ok(_) => {
                            let event = serde_json::from_str(&line)
                                .map_err(|e| VoiceError::json("parse sidecar JSONL", e));
                            if sender.send(event).is_err() {
                                break;
                            }
                        }
                        Err(e) => {
                            let _ = sender.send(Err(VoiceError::Process(format!(
                                "sidecar stdout read failed: {e}"
                            ))));
                            break;
                        }
                    }
                }
            })
            .map_err(|e| VoiceError::io("start sidecar stdout reader", e))?;
        std::thread::Builder::new()
            .name("tts-stderr".into())
            .spawn(move || {
                for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                    warn!(target: "app::voice::sidecar", "{line}");
                }
            })
            .map_err(|e| VoiceError::io("start sidecar stderr reader", e))?;
        let hello = process.next(cancel, HELLO_TIMEOUT)?;
        match hello.event {
            SidecarEvent::Hello {
                protocol_version,
                engine,
                backend,
                device,
                source_commit,
            } if protocol_version == SIDECAR_PROTOCOL_VERSION
                && engine == "qwen3-tts-sidecar"
                && backend == key.backend
                && !device.trim().is_empty()
                && key.devices.contains(&device)
                && source_commit == key.source_commit
                && hello.request_id.is_none()
                && (!key.session || hello.session_protocol == Some(SESSION_VERSION)) =>
            {
                Ok(process)
            }
            SidecarEvent::Fatal { error } => Err(VoiceError::Process(error)),
            _ => Err(VoiceError::Incompatible(
                "sidecar handshake does not match probe".into(),
            )),
        }
    }

    fn available(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
            && matches!(self.messages.try_recv(), Err(mpsc::TryRecvError::Empty))
    }

    fn send(
        &mut self,
        path: &Path,
        model_sha256: &str,
        cancel: &CancellationToken,
    ) -> VoiceResult<String> {
        if cancel.is_cancelled() {
            return Err(cancelled());
        }
        self.idle = false;
        self.sequence += 1;
        let request_id = self.sequence.to_string();
        let request = serde_json::json!({
            "type": "run", "request_id": request_id, "job_path": path, "model_sha256": model_sha256,
        });
        let input = self.child.stdin.as_mut().expect("session stdin is piped");
        writeln!(input, "{request}").map_err(|e| VoiceError::io("write sidecar run request", e))?;
        Ok(request_id)
    }

    fn next(&self, cancel: &CancellationToken, timeout: Duration) -> VoiceResult<Message> {
        let deadline = Instant::now() + timeout;
        loop {
            if cancel.is_cancelled() {
                return Err(cancelled());
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err(VoiceError::Process(
                    "sidecar timed out waiting for progress".into(),
                ));
            }
            match self.messages.recv_timeout(POLL.min(remaining)) {
                Ok(message) => return message,
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => {
                    return Err(VoiceError::Process(
                        "sidecar closed stdout before completing the request".into(),
                    ));
                }
            }
        }
    }

    fn wait_for_exit(&mut self, timeout: Duration) {
        let deadline = Instant::now() + timeout;
        while Instant::now() < deadline && matches!(self.child.try_wait(), Ok(None)) {
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        // EOF is a graceful shutdown request only when the child is idle.
        self.child.stdin.take();
        if self.idle {
            self.wait_for_exit(Duration::from_millis(500));
        }
        if !matches!(self.child.try_wait(), Ok(Some(_))) {
            let _ = self.child.kill();
        }
        let _ = self.child.wait();
        log::debug!(target: "app::voice", "TTS pid={} exited", self.child.id());
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use crate::voice::models::{SidecarItem, SidecarSourceSpec};

    const HELLO: &str = r#"{"type":"hello","protocol_version":4,"session_protocol":1,"engine":"qwen3-tts-sidecar","source_commit":"test","backend":"cpu","device":"CPU"}"#;
    const OK: &str =
        r#"{"type":"item","request_id":"1","id":"a","status":"ok","output_path":"a.wav"}"#;
    const DONE: &str =
        r#"{"type":"batch","request_id":"1","status":"ok","completed":1,"failed":0}"#;
    const SOURCE: &str = r#"{"type":"stage","stage":"source","request_id":"1","status":"done","embedding_dim":1024}"#;

    // Every step consumes one stdin line. Waiting for another request (rather
    // than exiting after batch) catches accidental reads through to EOF.
    fn script(steps: &[&[&str]], keep_alive: bool) -> Command {
        #[cfg(windows)]
        let (write, read, wait) = (
            "[Console]::Out.WriteLine('{}');",
            "if ($null -eq [Console]::ReadLine()) {exit 0};",
            "while ($null -ne [Console]::ReadLine()) {};",
        );
        #[cfg(not(windows))]
        let (write, read, wait) = (
            "printf '%s\\n' '{}';",
            "IFS= read -r line || exit 0;",
            "while IFS= read -r line; do :; done;",
        );
        let mut code = write.replace("{}", HELLO);
        for events in steps {
            code.push_str(read);
            for event in *events {
                code.push_str(&write.replace("{}", event));
            }
        }
        code.push_str(if keep_alive { wait } else { "exit 7" });
        crate::voice::generator::script_command(&code)
    }

    fn job() -> SidecarJob {
        SidecarJob {
            protocol_version: SIDECAR_PROTOCOL_VERSION,
            transformer_path: "base.gguf".into(),
            tokenizer_path: "decoder.gguf".into(),
            source: SidecarSourceSpec::ProfileExisting {
                existing_q3sp_path: "a.q3sp".into(),
            },
            items: vec![SidecarItem {
                id: "a".into(),
                text: "Hello".into(),
                language_id: 2050,
                output_path: "a.wav".into(),
            }],
        }
    }

    fn key() -> SessionKey {
        SessionKey {
            backend: EngineBackend::Cpu,
            devices: vec!["CPU".into()],
            session: true,
            source_commit: "test".into(),
            sidecar: PathBuf::from("sidecar"),
            executable_stamp: (1, None),
            transformer: "base.gguf".into(),
            tokenizer: "decoder.gguf".into(),
            model_sha256: "a".repeat(64),
            fingerprint: ModelValidationFingerprint {
                receipt_sha256: "b".repeat(64),
                files: vec![],
            },
        }
    }

    impl SessionRunner {
        fn scripted(
            &self,
            key: SessionKey,
            job: &SidecarJob,
            command: impl FnOnce() -> Command,
        ) -> VoiceResult<GenerationOutcome> {
            self.execute(
                key,
                job,
                Path::new("job.json"),
                &CancellationToken::new(),
                |_| {},
                command,
            )
        }
    }

    pub(crate) fn drive_script(
        script: &str,
        cancel: &CancellationToken,
    ) -> VoiceResult<GenerationOutcome> {
        let mut legacy = key();
        legacy.session = false;
        let mut batch = job();
        batch.items[0].id = "asset-1".into();
        batch.items[0].output_path = "asset.wav".into();
        SessionRunner::default().execute(
            legacy,
            &batch,
            Path::new("job.json"),
            cancel,
            |_| {},
            || crate::voice::generator::script_command(script),
        )
    }

    #[test]
    fn handshake_rejects_device_not_in_probe() {
        let mut unexpected = key();
        unexpected.devices = vec!["other".into()];
        let result =
            SessionRunner::default().scripted(unexpected, &job(), || script(&[&[OK, DONE]], false));
        assert!(matches!(result, Err(VoiceError::Incompatible(_))));
    }

    #[test]
    #[ignore = "requires the Vulkan release sidecar, local 0.6B Base and a real 60 second idle wait"]
    fn real_session_exits_after_sixty_idle_seconds() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        let work = tempfile::tempdir().unwrap();
        let executable = work.path().join("qwen3-tts-sidecar.exe");
        std::fs::copy(
            root.join("target/native/q3-vulkan-release/qwen3-tts-sidecar.exe"),
            &executable,
        )
        .unwrap();
        let probe = crate::voice::generator::probe_sidecar(&executable).unwrap();
        assert_eq!(probe.session_protocol, Some(SESSION_VERSION));
        let models = root.join("native/qwen3-tts/models");
        let reference = root.join("voice-presets/zh-CN.wav");
        let profile = work.path().join("speaker.q3sp");
        let mut batch = job();
        batch.transformer_path = models
            .join("qwen3-tts-0.6b-q8_0.gguf")
            .display()
            .to_string();
        batch.tokenizer_path = models
            .join("qwen3-tts-tokenizer-f16.gguf")
            .display()
            .to_string();
        batch.source = SidecarSourceSpec::ProfileNew {
            reference_wav_path: reference.display().to_string(),
            save_q3sp_path: profile.display().to_string(),
        };
        let runner = SessionRunner::default();
        let key = SessionKey::new(
            executable.clone(),
            EngineBackend::Vulkan,
            &probe,
            &batch,
            "c6ed09d25e6ce06d5804233fcce3f0c62661cc12ab5549bc25edf3d61f0dd4f8",
            key().fingerprint,
        )
        .unwrap();
        let mut pid = None;
        for (index, text) in ["请注意前方的危险。", "现在可以继续前进了。"]
            .iter()
            .enumerate()
        {
            let wav = work.path().join(format!("voice-{index}.wav"));
            batch.items[0] = SidecarItem {
                id: format!("asset-{index}"),
                text: text.to_string(),
                language_id: 2055,
                output_path: wav.display().to_string(),
            };
            let outcome = runner
                .run(
                    key.clone(),
                    &batch,
                    &work.path().join("生成任务.json"),
                    &CancellationToken::new(),
                    |_| {},
                )
                .unwrap();
            assert_eq!((outcome.completed, outcome.failed), (1, 0), "{outcome:?}");
            let info = crate::voice::audio::read_wav_info(&wav).unwrap();
            assert_eq!(info.sample_rate, 24_000);
            assert!(info.duration_sec > 0.);
            let state = runner.slot.state.lock();
            let process = &state.idle.as_ref().unwrap().process;
            assert_eq!(process.sequence, index as u64 + 1);
            assert_eq!(*pid.get_or_insert(process.child.id()), process.child.id());
            batch.source = SidecarSourceSpec::ProfileExisting {
                existing_q3sp_path: profile.display().to_string(),
            };
        }
        let started = Instant::now();
        loop {
            let mut state = runner.slot.state.lock();
            let Some(idle) = state.idle.as_mut() else {
                break;
            };
            assert!(idle.process.child.try_wait().unwrap().is_none());
            drop(state);
            assert!(
                started.elapsed() < Duration::from_secs(65),
                "idle deadline not enforced"
            );
            std::thread::sleep(Duration::from_millis(200));
        }
        assert!(
            started.elapsed() >= Duration::from_secs(59),
            "worker expired prematurely"
        );
        // Windows keeps a running executable locked. Removing this private
        // copy confirms that the process actually exited, not just the slot.
        std::fs::remove_file(executable).unwrap();
    }

    #[test]
    fn reuses_one_child_across_sources_and_after_partial_batch() {
        let runner = SessionRunner::default();
        let first = runner.scripted(key(), &job(), || script(&[
            &[SOURCE, r#"{"type":"item","request_id":"1","id":"a","status":"error","error":"too long"}"#, r#"{"type":"batch","request_id":"1","status":"partial","completed":0,"failed":1}"#],
            &[&OK.replace("\"1\"", "\"2\""), &DONE.replace("\"1\"", "\"2\"")],
        ], true)).unwrap();
        assert_eq!(first.failed, 1);
        let mut next = job();
        next.source = SidecarSourceSpec::ProfileExisting {
            existing_q3sp_path: "b.q3sp".into(),
        };
        let second = runner
            .scripted(key(), &next, || panic!("spawned a duplicate sidecar"))
            .unwrap();
        assert_eq!((second.completed, second.failed), (1, 0));
        assert!(second.profile_meta.is_none());
        runner.shutdown();
        assert!(
            runner
                .scripted(key(), &next, || panic!("spawned during shutdown"))
                .is_err()
        );
    }

    #[test]
    fn changed_decoder_and_idle_expiry_both_force_fresh_processes() {
        let runner = SessionRunner {
            idle_timeout: Duration::from_millis(150),
            ..SessionRunner::default()
        };
        runner
            .scripted(key(), &job(), || script(&[&[OK, DONE]], true))
            .unwrap();
        let mut changed = key();
        changed.fingerprint.receipt_sha256 = "c".repeat(64);
        runner
            .scripted(changed.clone(), &job(), || script(&[&[OK, DONE]], true))
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(3);
        while runner.slot.state.lock().idle.is_some() {
            assert!(Instant::now() < deadline, "idle child was not released");
            std::thread::sleep(Duration::from_millis(20));
        }
        runner
            .scripted(changed, &job(), || script(&[&[OK, DONE]], true))
            .unwrap();
    }

    #[test]
    fn interrupted_run_keeps_acknowledged_items_and_never_replays() {
        let runner = SessionRunner::default();
        let mut batch = job();
        batch.items.push(SidecarItem {
            id: "b".into(),
            output_path: "b.wav".into(),
            ..batch.items[0].clone()
        });
        let result = runner
            .scripted(key(), &batch, || script(&[&[OK]], false))
            .unwrap();
        assert_eq!((result.completed, result.failed), (1, 1));
        assert!(runner.slot.state.lock().idle.is_none());
        assert!(
            runner
                .scripted(key(), &batch, || script(&[&[]], false))
                .is_err()
        );
    }

    #[test]
    fn rejects_stale_duplicate_and_incomplete_events_and_discards_process() {
        let runner = SessionRunner::default();
        for events in [
            vec![r#"{"type":"batch","request_id":"99","status":"ok"}"#],
            vec![OK, OK, DONE],
            vec![DONE],
            vec![r#"{"type":"fatal","request_id":"1","error":"bad model"}"#],
        ] {
            assert!(
                runner
                    .scripted(key(), &job(), || script(&[&events], false))
                    .is_err()
            );
            assert!(runner.slot.state.lock().idle.is_none());
        }
    }

    #[test]
    fn cancellation_and_no_progress_timeout_interrupt_a_silent_child() {
        let mut runner = SessionRunner::default();
        let cancel = CancellationToken::new();
        let result = runner.execute(
            key(),
            &job(),
            Path::new("job.json"),
            &cancel,
            |_| cancel.cancel(),
            || script(&[&[SOURCE]], true),
        );
        assert!(matches!(result, Err(VoiceError::Cancelled(_))));
        assert!(runner.slot.state.lock().idle.is_none());
        runner.progress_timeout = Duration::from_millis(100);
        let result = runner.scripted(key(), &job(), || script(&[&[]], true));
        assert!(matches!(result, Err(VoiceError::Process(text)) if text.contains("timed out")));
        assert!(runner.slot.state.lock().idle.is_none());
    }
}
