//! Sidecar probing and translation of validated batch events to UI progress.

use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use log::warn;
use tauri::{AppHandle, Emitter, Runtime};

use super::error::{VoiceError, VoiceResult};
use super::models::{
    EngineProbe, SIDECAR_PROTOCOL_VERSION, SidecarEvent, VoiceGenerationProgress, VoiceLanguage,
};

pub const VOICE_GENERATION_PROGRESS_EVENT: &str = "voice-generation-progress";
const PROBE_TIMEOUT: Duration = Duration::from_secs(3);

#[derive(Debug, Default)]
pub struct ProfileExtractionMeta {
    pub embedding_dim: u32,
    pub model_sha256: String,
    pub ref_audio_sha256: String,
}

#[derive(Debug)]
pub struct ItemResult {
    pub id: String,
    pub ok: bool,
    pub output_path: Option<String>,
    pub duration_sec: Option<f64>,
    pub sample_rate: Option<i32>,
    pub error: Option<String>,
}

#[derive(Debug, Default)]
pub struct GenerationOutcome {
    pub completed: u32,
    pub failed: u32,
    pub profile_meta: Option<ProfileExtractionMeta>,
    pub item_results: Vec<ItemResult>,
}

pub fn probe_sidecar(sidecar_path: &Path) -> VoiceResult<EngineProbe> {
    let mut command = Command::new(sidecar_path);
    command
        .arg("--probe")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_window(&mut command);
    execute_probe_command(command, PROBE_TIMEOUT)
}

fn execute_probe_command(mut command: Command, timeout: Duration) -> VoiceResult<EngineProbe> {
    let mut child = command
        .spawn()
        .map_err(|error| VoiceError::Process(format!("failed to start sidecar probe: {error}")))?;
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(10)),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(VoiceError::Process("sidecar probe timed out".to_string()));
            }
            Err(error) => {
                return Err(VoiceError::Process(format!(
                    "failed to wait for sidecar probe: {error}"
                )));
            }
        }
    }
    let output = child.wait_with_output().map_err(|error| {
        VoiceError::Process(format!("failed to collect sidecar probe output: {error}"))
    })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let details = if stderr.trim().is_empty() {
            stdout.trim()
        } else {
            stderr.trim()
        };
        return Err(VoiceError::Process(format!(
            "sidecar probe exited with {}: {}",
            output.status, details
        )));
    }
    let probe: EngineProbe = serde_json::from_slice(&output.stdout)
        .map_err(|error| VoiceError::json("parse sidecar probe response", error))?;
    validate_probe(&probe)?;
    Ok(probe)
}

fn validate_probe(probe: &EngineProbe) -> VoiceResult<()> {
    if probe.stub {
        return Err(VoiceError::Incompatible(
            "placeholder sidecar cannot provide TTS".to_string(),
        ));
    }
    if probe.engine != "qwen3-tts-sidecar" {
        return Err(VoiceError::Incompatible(format!(
            "unexpected sidecar engine: {}",
            probe.engine
        )));
    }
    if probe.protocol_version != SIDECAR_PROTOCOL_VERSION {
        return Err(VoiceError::Incompatible(format!(
            "sidecar protocol {} is incompatible with host protocol {SIDECAR_PROTOCOL_VERSION}",
            probe.protocol_version
        )));
    }
    for language in [
        VoiceLanguage::ZhCn,
        VoiceLanguage::EnUs,
        VoiceLanguage::JaJp,
    ] {
        if !probe.supported_languages.contains(&language) {
            return Err(VoiceError::Incompatible(format!(
                "sidecar does not support required language {language:?}"
            )));
        }
    }
    Ok(())
}

pub(super) fn handle_event<F>(outcome: &mut GenerationOutcome, event: SidecarEvent, emit: &mut F)
where
    F: FnMut(VoiceGenerationProgress),
{
    match event {
        SidecarEvent::Hello { .. } => {}
        SidecarEvent::Stage {
            stage,
            status,
            embedding_dim,
            model_sha256,
            ref_audio_sha256,
            error,
            ..
        } => {
            if stage == "source"
                && status == "done"
                && let Some(embedding_dim) = embedding_dim
            {
                outcome.profile_meta = Some(ProfileExtractionMeta {
                    embedding_dim,
                    model_sha256: model_sha256.unwrap_or_default(),
                    ref_audio_sha256: ref_audio_sha256.unwrap_or_default(),
                });
            }
            emit(VoiceGenerationProgress::Stage {
                stage,
                status,
                error,
            });
        }
        SidecarEvent::Item {
            id,
            status,
            output_path,
            duration_sec,
            sample_rate,
            error,
            ..
        } => {
            if status != "start" {
                let ok = status == "ok";
                if ok {
                    outcome.completed += 1;
                } else {
                    outcome.failed += 1;
                }
                outcome.item_results.push(ItemResult {
                    id: id.clone(),
                    ok,
                    output_path,
                    duration_sec: duration_sec.and_then(|value| value.as_f64()),
                    sample_rate,
                    error: error.clone(),
                });
            }
            emit(VoiceGenerationProgress::Item { id, status, error });
        }
        // Only the catalog commit can publish Finished.
        SidecarEvent::Batch { .. } | SidecarEvent::Fatal { .. } => unreachable!(),
    }
}

pub(super) fn emit_progress<R: Runtime>(
    app_handle: &AppHandle<R>,
    progress: VoiceGenerationProgress,
) {
    if let Err(error) = app_handle.emit(VOICE_GENERATION_PROGRESS_EVENT, progress) {
        warn!(target: "app::voice", "failed to emit generation progress: {error}");
    }
}

pub(super) fn hide_window(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
}

#[cfg(test)]
pub(super) fn script_command(script: &str) -> Command {
    #[cfg(windows)]
    let mut command = {
        let mut command = Command::new("powershell.exe");
        command.args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            script,
        ]);
        command
    };
    #[cfg(not(windows))]
    let mut command = {
        let mut command = Command::new("sh");
        command.args(["-c", script]);
        command
    };
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_window(&mut command);
    command
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::voice::models::{EngineBackend, SidecarJob};
    use crate::voice::session::tests::drive_script;
    use tokio_util::sync::CancellationToken;

    const HELLO: &str = r#"{"type":"hello","protocol_version":4,"engine":"qwen3-tts-sidecar","source_commit":"test","backend":"cpu","device":"CPU"}"#;
    // Several session tests launch PowerShell concurrently on Windows.
    // This is a fixture startup allowance, separate from PROBE_TIMEOUT.
    const SCRIPT_TIMEOUT: Duration = Duration::from_secs(12);
    #[test]
    fn v4_serializes_only_the_selected_profile_and_the_required_item_fields() {
        use crate::voice::models::{SidecarItem, SidecarSourceSpec};

        let mut job = SidecarJob {
            protocol_version: SIDECAR_PROTOCOL_VERSION,
            transformer_path: "model.gguf".into(),
            tokenizer_path: "tokenizer.gguf".into(),
            source: SidecarSourceSpec::ProfileNew {
                reference_wav_path: "ref.wav".into(),
                save_q3sp_path: "profile.q3sp".into(),
            },
            items: vec![SidecarItem {
                id: "asset-1".into(),
                text: "Hello".into(),
                language_id: 2050,
                output_path: "out.wav".into(),
            }],
        };
        let value = serde_json::to_value(&job).unwrap();
        assert_eq!(value["protocol_version"], 4);
        assert_eq!(
            value["source"],
            serde_json::json!({
                "mode": "profile_new", "reference_wav_path": "ref.wav", "save_q3sp_path": "profile.q3sp"
            })
        );
        assert_eq!(
            value["items"][0],
            serde_json::json!({
                "id": "asset-1", "text": "Hello", "language_id": 2050, "output_path": "out.wav"
            })
        );

        job.source = SidecarSourceSpec::ProfileExisting {
            existing_q3sp_path: "profile.q3sp".into(),
        };
        assert_eq!(
            serde_json::to_value(&job).unwrap()["source"],
            serde_json::json!({
                "mode": "profile_existing", "existing_q3sp_path": "profile.q3sp"
            })
        );
    }

    #[test]
    fn rejects_stub_probe() {
        let probe = EngineProbe {
            engine: "qwen3-tts-sidecar".to_string(),
            protocol_version: SIDECAR_PROTOCOL_VERSION,
            session_protocol: None,
            source_commit: "test".to_string(),
            build_type: "debug".to_string(),
            variant: "cpu".to_string(),
            stub: true,
            compiled_backends: vec![EngineBackend::Cpu],
            devices: Vec::new(),
            supported_languages: vec![
                VoiceLanguage::ZhCn,
                VoiceLanguage::EnUs,
                VoiceLanguage::JaJp,
            ],
        };
        assert!(validate_probe(&probe).is_err());
    }

    #[test]
    fn probe_accepts_a_compatible_fake_sidecar() {
        #[cfg(windows)]
        let script = format!(
            r#"[Console]::Out.WriteLine('{{"engine":"qwen3-tts-sidecar","protocolVersion":{SIDECAR_PROTOCOL_VERSION},"sourceCommit":"test","buildType":"Release","variant":"cpu","stub":false,"compiledBackends":["cpu"],"devices":[],"supportedLanguages":["zhCn","enUs","jaJp"]}}')"#
        );
        #[cfg(not(windows))]
        let script = format!(
            r#"printf '%s\n' '{{"engine":"qwen3-tts-sidecar","protocolVersion":{SIDECAR_PROTOCOL_VERSION},"sourceCommit":"test","buildType":"Release","variant":"cpu","stub":false,"compiledBackends":["cpu"],"devices":[],"supportedLanguages":["zhCn","enUs","jaJp"]}}'"#
        );

        let probe = execute_probe_command(script_command(&script), SCRIPT_TIMEOUT).unwrap();

        assert_eq!(probe.protocol_version, SIDECAR_PROTOCOL_VERSION);
        assert_eq!(probe.session_protocol, None);
        assert!(!probe.stub);
    }

    #[test]
    fn probe_rejects_v3_and_abnormal_exit() {
        #[cfg(windows)]
        let incompatible = r#"[Console]::Out.WriteLine('{"engine":"qwen3-tts-sidecar","protocolVersion":3,"sourceCommit":"test","buildType":"Release","variant":"cpu","stub":false,"compiledBackends":["cpu"],"devices":[],"supportedLanguages":["zhCn","enUs","jaJp"]}')"#;
        #[cfg(not(windows))]
        let incompatible = r#"printf '%s\n' '{"engine":"qwen3-tts-sidecar","protocolVersion":3,"sourceCommit":"test","buildType":"Release","variant":"cpu","stub":false,"compiledBackends":["cpu"],"devices":[],"supportedLanguages":["zhCn","enUs","jaJp"]}'"#;
        assert!(matches!(
            execute_probe_command(script_command(incompatible), SCRIPT_TIMEOUT),
            Err(VoiceError::Incompatible(_))
        ));

        #[cfg(windows)]
        let abnormal = "[Console]::Error.WriteLine('failed'); exit 7";
        #[cfg(not(windows))]
        let abnormal = "printf '%s\\n' failed >&2; exit 7";
        assert!(matches!(
            execute_probe_command(script_command(abnormal), SCRIPT_TIMEOUT),
            Err(VoiceError::Process(_))
        ));
    }

    #[test]
    fn probe_times_out_and_terminates_the_child() {
        #[cfg(windows)]
        let script = "Start-Sleep -Seconds 2";
        #[cfg(not(windows))]
        let script = "sleep 2";

        let started = Instant::now();
        let error =
            execute_probe_command(script_command(script), Duration::from_millis(50)).unwrap_err();

        assert!(matches!(error, VoiceError::Process(message) if message.contains("timed out")));
        assert!(started.elapsed() < Duration::from_secs(1));
    }

    #[test]
    fn batch_rejects_v3_and_abnormal_exit() {
        #[cfg(windows)]
        let incompatible = r#"[Console]::Out.WriteLine('{"type":"hello","protocol_version":3,"engine":"qwen3-tts-sidecar","source_commit":"test","backend":"cpu","device":"CPU"}'); Start-Sleep -Seconds 2"#;
        #[cfg(not(windows))]
        let incompatible = r#"printf '%s\n' '{"type":"hello","protocol_version":3,"engine":"qwen3-tts-sidecar","source_commit":"test","backend":"cpu","device":"CPU"}'; sleep 2"#;
        assert!(matches!(
            drive_script(incompatible, &CancellationToken::new()),
            Err(VoiceError::Incompatible(_))
        ));

        #[cfg(windows)]
        let abnormal = format!("[Console]::Out.WriteLine('{}'); exit 7", HELLO);
        #[cfg(not(windows))]
        let abnormal = format!("printf '%s\\n' '{HELLO}'; exit 7");
        assert!(matches!(
            drive_script(&abnormal, &CancellationToken::new()),
            Err(VoiceError::Process(_))
        ));
    }

    #[test]
    fn batch_preserves_partial_results_after_abnormal_exit() {
        let item = r#"{"type":"item","id":"asset-1","status":"ok","output_path":"asset.wav","duration_sec":1.0,"sample_rate":24000}"#;
        #[cfg(windows)]
        let script = format!(
            "[Console]::Out.WriteLine('{}'); [Console]::Out.WriteLine('{}'); exit 7",
            HELLO, item
        );
        #[cfg(not(windows))]
        let script = format!("printf '%s\\n' '{HELLO}' '{item}'; exit 7");

        let outcome = drive_script(&script, &CancellationToken::new()).unwrap();

        assert_eq!(outcome.completed, 1);
        assert_eq!(outcome.item_results.len(), 1);
        assert!(outcome.item_results[0].ok);
        assert_eq!(outcome.item_results[0].duration_sec, Some(1.0));
    }

    #[test]
    fn batch_honors_preexisting_cancellation() {
        #[cfg(windows)]
        let script = format!(
            "[Console]::Out.WriteLine('{}'); Start-Sleep -Seconds 2",
            HELLO
        );
        #[cfg(not(windows))]
        let script = format!("printf '%s\\n' '{HELLO}'; sleep 2");
        let cancel = CancellationToken::new();
        cancel.cancel();

        assert!(matches!(
            drive_script(&script, &cancel),
            Err(VoiceError::Cancelled(_))
        ));
    }
}
