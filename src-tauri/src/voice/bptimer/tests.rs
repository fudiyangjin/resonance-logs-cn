use super::*;
use crate::bptimer::{Credentials, Endpoints};
use crate::voice::{
    catalog,
    generation::GenerationArtifactsGuard,
    http_tts, import,
    models::{VoiceAssetSource, VoiceCatalog},
    test_support::{phrase_stub, serve_sequence},
};
use std::{
    io::{Read, Write},
    net::TcpListener,
    sync::Arc,
    thread,
    time::{Duration, Instant},
};
use tokio_util::sync::CancellationToken;

fn stub(id: &str, phrase: &str, provider: &str, fingerprint: &str) -> VoiceAssetMeta {
    VoiceAssetMeta {
        id: id.into(),
        phrase_id: phrase.into(),
        source: VoiceAssetSource::Http {
            provider_id: provider.into(),
            config_fingerprint: fingerprint.into(),
        },
        model_version: "bptimer-tts-v1".into(),
        duration_sec: 0.3,
        sample_rate: 24000,
        ..Default::default()
    }
}
fn client(base: &str) -> Client {
    Client::new(
        Arc::new(Credentials::default()),
        Endpoints::parse(base).unwrap(),
    )
    .unwrap()
}
fn speech(language: BptimerLanguage, text: &str) -> Speech<'_> {
    Speech {
        text,
        language,
        voice: "personal",
        revision: "r1",
        priority: BptimerPriority::Interactive,
        mode: BptimerMode::Short,
        seed: 42,
    }
}
fn reply(code: &str, kind: &str, body: &[u8]) -> Vec<u8> {
    let mut bytes=format!("HTTP/1.1 {code}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\nRetry-After: 0\r\n\r\n",body.len()).into_bytes();
    bytes.extend_from_slice(body);
    bytes
}
#[test]
fn scope_cleanup_skips_recordings_and_other_sources() {
    let mut c = VoiceCatalog::default();
    let f = |owner: &str, rev: &str| library::fingerprint(PERSONAL, owner, rev);
    let current = f("u1", "r1");
    assert_ne!(current, library::fingerprint(PRESET, "u1", "r1"));
    assert_ne!(current, library::fingerprint(CLOUD, "u1", "r1"));
    for (id, provider, fp) in [
        ("current", PERSONAL, current.clone()),
        ("other", PERSONAL, f("u2", "r1")),
        ("old", PERSONAL, f("u1", "r0")),
        ("preset", PRESET, current.clone()),
        ("custom", "http1", current.clone()),
        ("imported", "http1", current.clone()),
        ("calm", CLOUD, library::fingerprint(CLOUD, "u1", "r1")),
    ] {
        let mut a = stub(id, id, provider, &fp);
        if id == "imported" {
            a.source = VoiceAssetSource::Imported {
                sha256: "a".repeat(64),
                original_file_name: "user.wav".into(),
            };
        }
        c.assets.push(a);
        c.phrases.push(phrase_stub(id, Some(id)));
    }
    assert_eq!(library::purge(&mut c, Some(&current)).len(), 2);
    assert!(c.phrases[1..3].iter().all(|p| p.active_asset_id.is_none()));
    assert_eq!(library::purge(&mut c, None).len(), 1);
    assert_eq!(c.assets.len(), 4);
    let tmp = tempfile::tempdir().unwrap();
    catalog::save_catalog(tmp.path(), &c).unwrap();
    let mut c = catalog::load_catalog(tmp.path()).unwrap();
    let p = c.phrases[5].clone();
    assert!(library::stage(&mut c, &p, stub("x", &p.id, PERSONAL, &current)).is_err());
    let p = c.phrases[0].clone();
    c.phrases[0].text = "changed".into();
    assert!(library::stage(&mut c, &p, stub("x", &p.id, PERSONAL, &current)).is_err());
    assert_eq!(c.assets.len(), 4);
}
#[test]
fn identity_suspension_keeps_files_and_requires_the_original_personal_fingerprint() {
    use crate::voice::playback::catalog_audio_ref;
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let fp = library::fingerprint(PERSONAL, "owner1", "rev1");
    let mut catalog = VoiceCatalog::default();
    for (id, provider) in [
        ("active", PERSONAL),
        ("previous", PERSONAL),
        ("preset", PRESET),
        ("cloud", CLOUD),
    ] {
        catalog.assets.push(stub(id, id, provider, &fp));
        catalog.phrases.push(phrase_stub(id, Some(id)));
        import::write_pcm16_wav(&catalog::asset_wav_path(root, id, id), &[100; 80], 24_000)
            .unwrap();
    }
    let path = catalog::asset_wav_path(root, "active", "active");
    let bytes = std::fs::read(&path).unwrap();
    assert!(library::personal_access(&mut catalog, None));
    assert!(!library::personal_access(&mut catalog, None));
    catalog::save_catalog(root, &catalog).unwrap();
    let mut catalog = catalog::load_catalog(root).unwrap();
    assert!(catalog_audio_ref(&catalog, "active").is_none());
    assert!(catalog_audio_ref(&catalog, "previous").is_none());
    assert!(catalog_audio_ref(&catalog, "preset").is_some());
    assert!(catalog_audio_ref(&catalog, "cloud").is_some());

    // A valid worker response for the replacement account may contain no
    // voice at all, or a personal voice with the very same revision.
    assert!(library::purge(&mut catalog, None).is_empty());
    for invalid in [
        library::fingerprint(PERSONAL, "owner2", "rev1"),
        library::fingerprint(PERSONAL, "owner1", "rev2"),
    ] {
        assert!(library::purge(&mut catalog, Some(&invalid)).is_empty());
        assert!(!library::personal_access(&mut catalog, Some(&invalid)));
    }
    assert!(catalog_audio_ref(&catalog, "previous").is_none());
    assert_eq!(catalog.assets.len(), 4);
    assert_eq!(std::fs::read(path).unwrap(), bytes);
    assert!(library::personal_access(&mut catalog, Some(&fp)));
    assert!(catalog_audio_ref(&catalog, "active").is_some());
    assert!(catalog_audio_ref(&catalog, "previous").is_some());
}

#[test]
fn retry_after_a_failed_suspension_saves_the_inactive_asset() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let fp = library::fingerprint(PERSONAL, "owner", "rev");
    let mut catalog = VoiceCatalog::default();
    catalog.assets.push(stub("wav", "phrase", PERSONAL, &fp));
    catalog.phrases.push(phrase_stub("phrase", Some("wav")));
    catalog::save_catalog(root, &catalog).unwrap();

    let first = library::suspension_snapshot(&mut catalog).unwrap();
    assert!(catalog::save_catalog(&root.join("missing"), &first).is_err());
    assert!(catalog.phrases[0].active_asset_id.is_none());

    let retry = library::suspension_snapshot(&mut catalog).unwrap();
    catalog::save_catalog(root, &retry).unwrap();
    let reloaded = catalog::load_catalog(root).unwrap();
    assert!(reloaded.phrases[0].active_asset_id.is_none());
    assert_eq!(reloaded.assets.len(), 1);
    assert!(library::suspension_snapshot(&mut VoiceCatalog::default()).is_none());
}

#[test]
fn references_are_length_checked_and_reencoded_to_pcm16() {
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("voice.wav");
    for seconds in [4, 5, 12, 13] {
        import::write_pcm16_wav(&path, &vec![100; 44100 * seconds], 44_100).unwrap();
        let result = import::reference_wav(&path);
        if matches!(seconds, 5 | 12) {
            let bytes = result.unwrap();
            assert_eq!(bytes.len(), 44 + seconds * 32000);
            assert_eq!(&bytes[24..28], &16_000u32.to_le_bytes());
            assert_eq!(&bytes[22..24], &1u16.to_le_bytes());
        } else {
            assert!(result.is_err());
        }
    }
}
#[test]
fn limits_and_stable_fingerprints() {
    assert!(reject_builtin(CLOUD).is_err());
    assert_eq!(selector(CLOUD).unwrap(), "cloud");
    assert!(reject_builtin(PERSONAL).is_err());
    assert!(reject_builtin(PRESET).is_err());
    assert!(reject_builtin("http1").is_ok());
    assert!(client("http://tts.example.org").check_origin().is_err());
    let text = "防".repeat(161);
    let mut s = speech(BptimerLanguage::Zh, &text);
    assert!(s.validate().is_err());
    s.text = &text[..160 * 3];
    assert!(s.validate().is_err());
    s.mode = BptimerMode::Auto;
    s.validate().unwrap();
    s.text = "bad\nline";
    assert!(s.validate().is_err());
    let v = BptimerVoices {
        owner: "u1".into(),
        personal: Some(BptimerPersonal {
            revision: "r1".into(),
        }),
        presets: vec![],
    };
    let s = speech(BptimerLanguage::Zh, "普攻");
    assert!(v.check("u2", &s).is_err());
    v.check("u1", &s).unwrap();
    v.check_change("u1", "r1").unwrap();
    assert!(v.check_change("u1", "r0").is_err());
    assert!(v.check_change("u1", "new").is_err());
    assert!(v.check_change("u2", "r1").is_err());
    let empty = BptimerVoices {
        personal: None,
        ..v
    };
    empty.check_change("u1", "new").unwrap();
    assert!(empty.check_change("u2", "new").is_err());
}
#[tokio::test]
async fn cloud_metadata_is_independent_and_checked_by_identity_revision_and_language() {
    let doc = br#"{"owner":"u1","revision":"r1","languages":["zh","ja","en"]}"#;
    let (base, server) = serve_sequence(vec![
        reply("200 OK", "application/json", doc),
        reply("404 Not Found", "application/json", b"{}"),
    ]);
    let api = client(&base);
    assert_eq!(
        api.endpoints.tts_cloud_voice(),
        format!("{base}/v1/tts/voices/cloud")
    );
    let mut info = api.cloud_voice("fixture").await.unwrap();
    assert!(api.known.lock().is_none());
    let mut s = speech(BptimerLanguage::Ja, "テスト");
    assert!(info.check("u1", &s).is_err());
    s.voice = selector(CLOUD).unwrap();
    info.check("u1", &s).unwrap();
    assert!(info.check("other", &s).is_err());
    info.revision = "r2".into();
    assert!(info.check("u1", &s).is_err());
    info.revision = "r1".into();
    info.languages = vec![BptimerLanguage::En];
    assert!(info.check("u1", &s).is_err());
    info.languages.push(BptimerLanguage::En);
    assert!(info.validate().is_err());
    let text = "あ".repeat(161);
    s.text = &text[..480];
    s.validate().unwrap();
    s.text = &text;
    assert!(s.validate().is_err());
    assert_eq!(
        api.cloud_voice("fixture").await.unwrap_err().code(),
        "tts_disabled"
    );
    server.join().unwrap();
}

#[tokio::test]
async fn cloud_retries_only_confirmed_busy_responses_and_validates_the_wav() {
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path().join("calm.wav");
    import::write_pcm16_wav(&path, &vec![1000; 24_000 * 7], 24_000).unwrap();
    let wav = std::fs::read(&path).unwrap();
    let busy = reply(
        "429 Too Many Requests",
        "application/json",
        br#"{"code":"tts_busy"}"#,
    );
    let good = reply("200 OK", "audio/wav\r\nx-revision: r1", &wav);
    let mut s = speech(BptimerLanguage::Zh, "护盾");
    s.voice = "cloud";
    let cancel = CancellationToken::new();
    let (base, server) = serve_sequence(vec![busy.clone(), busy.clone(), good]);
    let bytes = client(&base).speak("fixture", &s, &cancel).await.unwrap();
    assert_eq!(bytes, wav);
    let info = http_tts::save_bptimer_clip(bytes, tmp.path().join("saved.wav"))
        .await
        .unwrap();
    assert_eq!((info.sample_rate, info.duration_sec), (24_000, 7.0));
    server.join().unwrap();
    // Each fixture closes after the expected number of requests. An extra
    // attempt would produce a transport error instead of the expected code.
    for (replies, expected) in [
        (vec![busy; 3], "rate_limited"),
        (
            vec![reply(
                "429 Too Many Requests",
                "application/json",
                br#"{"code":"rate_limited"}"#,
            )],
            "rate_limited",
        ),
        (
            vec![reply("502 Bad Gateway", "application/json", b"{}")],
            "unavailable",
        ),
        (
            vec![reply("503 Unavailable", "application/json", b"{}")],
            "unavailable",
        ),
        (
            vec![reply("504 Gateway Timeout", "application/json", b"{}")],
            "unavailable",
        ),
        (
            vec![reply(
                "422 Unprocessable Entity",
                "application/json",
                br#"{"code":"tts_budget"}"#,
            )],
            "tts_budget",
        ),
    ] {
        let (base, server) = serve_sequence(replies);
        let err = client(&base)
            .speak("fixture", &s, &cancel)
            .await
            .unwrap_err();
        assert_eq!(err.code(), expected);
        server.join().unwrap();
    }
    let mut bad_rate = wav.clone();
    bad_rate[24..28].copy_from_slice(&44_100u32.to_le_bytes());
    let mut too_long = wav.clone();
    too_long.extend_from_slice(&[0, 0]);
    for (kind, body) in [
        ("audio/wav", wav.as_slice()),
        ("audio/wav\r\nx-revision: r2", &wav),
        ("audio/wav\r\nx-revision: r1", &bad_rate),
        ("audio/wav\r\nx-revision: r1", &wav[..wav.len() - 2]),
        ("audio/wav\r\nx-revision: r1", &too_long),
    ] {
        let (base, server) = serve_sequence(vec![reply("200 OK", kind, body)]);
        assert!(client(&base).speak("fixture", &s, &cancel).await.is_err());
        server.join().unwrap();
    }
}

#[tokio::test]
async fn missing_cloud_route_stops_a_batch_on_old_servers() {
    let (base, server) = serve_sequence(vec![reply("404 Not Found", "application/json", b"{}")]);
    let error = client(&base).voices("fixture", None).await.unwrap_err();
    server.join().unwrap();
    let command = VoiceCommandError::from(error);
    assert_eq!(command.code, "tts_disabled");
    assert!(!command.retriable);
    assert_eq!(
        VoiceError::Upstream {
            status: 404,
            message: String::new()
        }
        .code(),
        "upstream"
    );
}

#[test]
fn only_conflicts_on_a_personal_revision_retire_it_before_refresh() {
    use crate::voice::playback::catalog_audio_ref;
    for status in [409, 412] {
        let mut catalog = VoiceCatalog::default();
        for (id, provider) in [
            ("active", PERSONAL),
            ("old_slot", PERSONAL),
            ("preset", PRESET),
        ] {
            catalog.assets.push(stub(id, id, provider, "fp"));
            catalog.phrases.push(phrase_stub(id, Some(id)));
        }
        assert!(!library::retire_before_refresh(status, false));
        assert!(library::retire_before_refresh(status, true));
        // No refreshed owner or revision is available. Both direct and fallback
        // lookups must already be detached from the rejected personal voice.
        library::purge(&mut catalog, None);
        assert!(catalog_audio_ref(&catalog, "active").is_none());
        assert!(catalog_audio_ref(&catalog, "old_slot").is_none());
        assert!(catalog_audio_ref(&catalog, "preset").is_some());
    }
    assert!(library::retire_before_refresh(401, false));
    assert!(!library::retire_before_refresh(503, true));
}

#[tokio::test]
async fn rejects_redirects_cancels_and_preserves_retry_status() {
    let err = reply("429 Too Many Requests", "application/json", b"{}");
    let (base, server) = serve_sequence(vec![err; 3]);
    let backend = client(&base);
    let cancel = CancellationToken::new();
    let s = speech(BptimerLanguage::En, "Shield");
    let error = backend.speak("fixture", &s, &cancel).await.unwrap_err();
    server.join().unwrap();
    let e = VoiceCommandError::from(error);
    assert_eq!(e.code, "rate_limited");
    assert_eq!(e.retry_after_sec, Some(0));
    let (base,server)=serve_sequence(vec![b"HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec()]);
    let backend = client(&base);
    assert!(matches!(
        backend.speak("fixture", &s, &cancel).await,
        Err(VoiceError::Bptimer { status: 302, .. })
    ));
    server.join().unwrap();
    cancel.cancel();
    assert!(matches!(
        backend.speak("fixture", &s, &cancel).await,
        Err(VoiceError::Cancelled(_))
    ));
}

fn read_loopback(socket: &mut std::net::TcpStream) -> (String, Vec<u8>) {
    socket
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    let mut request = vec![];
    let mut buf = [0; 8192];
    loop {
        let n = socket.read(&mut buf).unwrap();
        assert!(n > 0);
        request.extend_from_slice(&buf[..n]);
        if let Some(i) = request.windows(4).position(|w| w == b"\r\n\r\n") {
            let head = String::from_utf8(request[..i].to_vec())
                .unwrap()
                .to_ascii_lowercase();
            let len = head
                .lines()
                .find_map(|l| l.strip_prefix("content-length: ")?.parse::<usize>().ok())
                .unwrap_or(0);
            if request.len() >= i + 4 + len {
                return (head, request.split_off(i + 4));
            }
        }
    }
}

#[tokio::test]
async fn cloud_round_trip_survives_offline_worker_and_preserves_personal_catalog() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    let path = catalog::asset_wav_path(root, "personal", "old");
    import::write_pcm16_wav(&path, &[500; 7200], 24_000).unwrap();
    let personal = std::fs::read(&path).unwrap();
    let mut catalog = VoiceCatalog::default();
    catalog.phrases.push(phrase_stub("personal", Some("old")));
    let phrase = phrase_stub("new_phrase", None);
    catalog.phrases.push(phrase.clone());
    catalog.assets.push(stub(
        "old",
        "personal",
        PERSONAL,
        &library::fingerprint(PERSONAL, "u1", "p1"),
    ));
    catalog::save_catalog(root, &catalog).unwrap();

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let audio = personal.clone();
    let server = thread::spawn(move || {
        for step in 0..7 {
            let (mut socket, _) = listener.accept().unwrap();
            let (head, body) = read_loopback(&mut socket);
            let auth = if step == 0 { "expired" } else { "fixture" };
            assert!(head.contains(&format!("authorization: bearer {auth}")));
            let response = match step {
                0 => {
                    assert!(head.starts_with("get /v1/tts/voices/cloud "));
                    reply("401 Unauthorized", "application/json", b"{}")
                }
                1..=3 => {
                    assert!(head.starts_with("get /v1/tts/voices "));
                    reply("503 Unavailable", "application/json", b"{}")
                }
                4 => {
                    assert!(head.starts_with("get /v1/tts/voices/cloud "));
                    reply(
                        "200 OK",
                        "application/json",
                        br#"{"owner":"u1","revision":"r1","languages":["zh","ja","en"]}"#,
                    )
                }
                _ => {
                    assert!(head.starts_with("post /v1/tts "));
                    let request: serde_json::Value = serde_json::from_slice(&body).unwrap();
                    assert_eq!(
                        request,
                        serde_json::json!({
                            "voice": "cloud", "language": "zh", "text": "护盾",
                            "priority": "interactive", "seed": 42, "mode": "short", "revision": "r1"
                        })
                    );
                    if step == 5 {
                        reply(
                            "429 Too Many Requests",
                            "application/json",
                            br#"{"code":"tts_busy"}"#,
                        )
                    } else {
                        reply("200 OK", "audio/wav\r\nx-revision: r1", &audio)
                    }
                }
            };
            socket.write_all(&response).unwrap();
        }
    });
    let api = client(&base);
    assert_eq!(
        api.cloud_voice("expired").await.unwrap_err().code(),
        "unauthorized"
    );
    assert_eq!(
        api.voices("fixture", None).await.unwrap_err().code(),
        "unavailable"
    );
    let info = api.cloud_voice("fixture").await.unwrap();
    let mut request = speech(BptimerLanguage::Zh, "护盾");
    request.voice = selector(CLOUD).unwrap();
    info.check("u1", &request).unwrap();
    let wav = api
        .speak("fixture", &request, &CancellationToken::new())
        .await
        .unwrap();
    server.join().unwrap();

    let mut catalog = catalog::load_catalog(root).unwrap();
    let fp = library::fingerprint(CLOUD, &info.owner, &info.revision);
    let asset = stub("calm", &phrase.id, CLOUD, &fp);
    let output = catalog::asset_wav_path(root, &phrase.id, &asset.id);
    http_tts::save_bptimer_clip(wav, output.clone())
        .await
        .unwrap();
    let (_, replaced) = library::stage(&mut catalog, &phrase, asset).unwrap();
    assert!(replaced.is_empty());
    catalog::save_catalog(root, &catalog).unwrap();
    let saved = catalog::load_catalog(root).unwrap();
    assert_eq!(saved.phrases[0].active_asset_id.as_deref(), Some("old"));
    assert_eq!(saved.phrases[1].active_asset_id.as_deref(), Some("calm"));
    assert_eq!(std::fs::read(path).unwrap(), personal);
    assert_eq!(
        crate::voice::audio::read_wav_info(&output)
            .unwrap()
            .sample_rate,
        24_000
    );
}

#[tokio::test]
async fn upload_list_generate_and_delete_over_loopback() {
    let tmp = tempfile::tempdir().unwrap();
    let source = tmp.path().join("sample.wav");
    import::write_pcm16_wav(&source, &vec![1000; 44_100 * 5], 44_100).unwrap();
    let upload = import::reference_wav(&source).unwrap();
    import::write_pcm16_wav(&source, &vec![1000; 22050], 44_100).unwrap();
    let wav = std::fs::read(&source).unwrap();
    let listen = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listen.local_addr().unwrap());
    let expected = upload.clone();
    let server = thread::spawn(move || {
        let data=br#"{"owner":"u1","presets":[{"language":"ja","revision":"p1"}],"personal":{"revision":"r1"}}"#;
        let deleted = br#"{"owner":"u1","presets":[],"personal":null}"#;
        for action in 0..6 {
            let (mut socket, _) = listen.accept().unwrap();
            let (head, body) = read_loopback(&mut socket);
            assert!(head.contains("authorization: bearer fixture"));
            let out = match action {
                0 => {
                    assert!(head.starts_with("put /v1/tts/voice "));
                    assert!(head.contains("if-match: new"));
                    assert_eq!(body, expected);
                    reply("200 OK", "application/json", data)
                }
                1 => {
                    assert!(head.starts_with("get /v1/tts/voices "));
                    reply("200 OK", "application/json", data)
                }
                2..=4 => {
                    assert!(head.starts_with("post /v1/tts "));
                    let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
                    assert_eq!(v["language"], ["zh", "ja", "en"][action - 2]);
                    assert_eq!(v["mode"], "short");
                    assert_eq!(v["priority"], "interactive");
                    assert_eq!(v["revision"], "r1");
                    assert_eq!(v["seed"], 42);
                    reply("200 OK", "audio/wav", &wav)
                }
                _ => {
                    assert!(head.starts_with("delete /v1/tts/voice "));
                    assert!(head.contains("if-match: r1"));
                    reply("200 OK", "application/json", deleted)
                }
            };
            socket.write_all(&out).unwrap();
        }
    });
    let api = client(&base);
    let known = api
        .voices("fixture", Some(("new", Some(upload.into()))))
        .await
        .unwrap();
    assert_eq!(known, api.voices("fixture", None).await.unwrap());
    for (lang, text) in [
        (BptimerLanguage::Zh, "普攻"),
        (BptimerLanguage::Ja, "通常攻撃"),
        (BptimerLanguage::En, "Attack"),
    ] {
        let data = api
            .speak("fixture", &speech(lang, text), &CancellationToken::new())
            .await
            .unwrap();
        let info = http_tts::save_bptimer_clip(data, tmp.path().join(format!("{lang:?}.wav")))
            .await
            .unwrap();
        assert_eq!(info.sample_rate, 24000);
        assert_eq!(info.duration_sec, 0.5);
    }
    let deleted = api.voices("fixture", Some(("r1", None))).await.unwrap();
    assert!(deleted.personal.is_none());
    server.join().unwrap();
}

/// Optional BPTIMER_TEST_WAV_DIR contains real server responses, 0000.wav to 0999.wav.
/// Read the inputs in order, writing clips and the catalog only to the temporary directory.
#[tokio::test]
#[ignore = "writes 1000 files and 1000 complete catalog snapshots in a temporary directory"]
async fn thousand_incremental_commits() {
    let wav_dir = std::env::var_os("BPTIMER_TEST_WAV_DIR").map(PathBuf::from);
    if let Some(dir) = &wav_dir {
        assert!(dir.is_dir(), "BPTIMER_TEST_WAV_DIR must be a directory");
        for i in 0..1000 {
            assert!(
                dir.join(format!("{i:04}.wav")).is_file(),
                "missing {i:04}.wav"
            );
        }
    }
    let mut input_bytes = 0u64;
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    let mut catalog = VoiceCatalog::default();
    for i in 0..1000 {
        catalog.phrases.push(phrase_stub(&format!("p{i}"), None));
    }
    let fp = library::fingerprint(PERSONAL, "u1", "v1");
    let start = Instant::now();
    let mut times = Vec::new();
    let mut saved_bytes = 0;
    for i in 0..1000 {
        let before = Instant::now();
        let mut snapshot = catalog.clone();
        let p = catalog.phrases[i].clone();
        let mut a = stub(&format!("a{i}"), &p.id, PERSONAL, &fp);
        let f = catalog::asset_wav_path(root, &p.id, &a.id);
        let mut guard = GenerationArtifactsGuard::default();
        guard.track_output_files([f.clone()]);
        if let Some(dir) = &wav_dir {
            let bytes = std::fs::read(dir.join(format!("{i:04}.wav")))
                .unwrap_or_else(|e| panic!("read {i:04}.wav: {e}"));
            input_bytes += bytes.len() as u64;
            let info = http_tts::save_bptimer_clip(bytes, f.clone())
                .await
                .unwrap_or_else(|e| panic!("decode {i:04}.wav: {e}"));
            a.duration_sec = info.duration_sec;
            a.sample_rate = info.sample_rate as i32;
        } else {
            import::write_pcm16_wav(&f, &[1000; 7200], 24000).unwrap();
        }
        let (delta, deleted) = library::stage(&mut snapshot, &p, a).unwrap();
        assert!(deleted.is_empty());
        assert_eq!(
            delta.phrase.active_asset_id.as_deref(),
            Some(delta.asset.id.as_str())
        );
        catalog::save_catalog(root, &snapshot).unwrap();
        guard.commit();
        catalog = snapshot;
        times.push(before.elapsed().as_micros());
        saved_bytes += root.join("catalog.json").metadata().unwrap().len();
        if matches!(i, 0 | 499 | 999) {
            catalog = catalog::load_catalog(root).unwrap();
            assert_eq!(catalog.assets.len(), i + 1);
            assert_eq!(
                catalog
                    .phrases
                    .iter()
                    .filter(|p| p.active_asset_id.is_none())
                    .count(),
                999 - i
            );
        }
    }
    let elapsed = start.elapsed();
    times.sort_unstable();
    let mut seconds = 0.0;
    for a in catalog.assets {
        let path = catalog::asset_wav_path(root, &a.phrase_id, &a.id);
        let info = crate::voice::audio::read_wav_info(&path).unwrap();
        assert_eq!(
            (info.sample_rate, info.channels, info.bits_per_sample),
            (24_000, 1, 16)
        );
        assert_eq!(a.sample_rate, info.sample_rate as i32);
        assert!(info.duration_sec > 0.0 && (info.duration_sec - a.duration_sec).abs() < 1e-6);
        seconds += info.duration_sec;
    }
    eprintln!(
        "catalog commits=1000, source={}, input={input_bytes} bytes, verified=24000 Hz mono PCM16, duration={seconds:.3}s, elapsed={elapsed:?}, p50={}us, p95={}us, max={}us, JSON writes={saved_bytes} bytes",
        if wav_dir.is_some() {
            "WAV"
        } else {
            "synthetic"
        },
        times[499],
        times[949],
        times[999],
    );
}

/// Opt-in live test for a disposable local server. Does not consult app credentials.
#[tokio::test]
#[ignore = "requires an explicitly provisioned loopback BPTimer test account"]
async fn isolated_provider() {
    let Some(origin) = std::env::var_os("BPTIMER_TEST_ORIGIN") else {
        eprintln!("skip live provider (no BPTIMER_TEST_ORIGIN)");
        return;
    };
    let origin = origin.to_str().unwrap();
    let url = reqwest::Url::parse(origin).unwrap();
    assert!(url.scheme() == "http" && url.host_str() == Some("127.0.0.1") && url.port().is_some());
    let backend = client(origin);
    backend.check_origin().unwrap();
    let key_file = std::env::var_os("BPTIMER_TEST_TOKEN_FILE").expect("test token file required");
    let raw = std::fs::read_to_string(key_file).unwrap();
    let key = raw.trim_start_matches('\u{feff}').trim();
    assert!(!key.is_empty() && key.len() < 4096);
    let state = backend.voices(key, None).await.unwrap();
    let temp = tempfile::tempdir().unwrap();
    let check = |language: BptimerLanguage,
                 text: &'static str,
                 voice: &'static str,
                 revision: String| {
        let api = &backend;
        let dest = temp.path().join(format!("{voice}-{language:?}.wav"));
        async move {
            let s = Speech {
                language,
                text,
                voice,
                revision: &revision,
                priority: BptimerPriority::Interactive,
                mode: BptimerMode::Short,
                seed: 42,
            };
            let start = Instant::now();
            let data = api.speak(key, &s, &CancellationToken::new()).await?;
            let bytes = data.len();
            let info = http_tts::save_bptimer_clip(data, dest).await?;
            eprintln!(
                "loopback {voice} {language:?}: received={bytes} bytes, canonical={} Hz, duration={:.3}s, elapsed={:?}",
                info.sample_rate,
                info.duration_sec,
                start.elapsed()
            );
            if (info.sample_rate, info.channels, info.bits_per_sample) != (24_000, 1, 16) {
                return Err(VoiceError::validation("audio", "unexpected WAV format"));
            }
            Ok::<_, VoiceError>(())
        }
    };
    for (language, text) in [
        (BptimerLanguage::Zh, "减伤还有两秒失效。"),
        (BptimerLanguage::Ja, "通常攻撃。"),
        (BptimerLanguage::En, "Basic attack."),
    ] {
        let revision = state
            .presets
            .iter()
            .find(|p| p.language == language)
            .expect("missing preset")
            .revision
            .clone();
        check(language, text, "preset", revision).await.unwrap();
    }
    if let Some(file) = std::env::var_os("BPTIMER_TEST_REFERENCE") {
        assert!(
            state.personal.is_none(),
            "refusing to replace an existing voice"
        );
        let wav = import::reference_wav(&PathBuf::from(file)).unwrap();
        let created = backend
            .voices(key, Some(("new", Some(wav.into()))))
            .await
            .unwrap();
        let revision = created.personal.expect("registration missing").revision;
        let result = check(
            BptimerLanguage::Zh,
            "激励已生效。",
            "personal",
            revision.clone(),
        )
        .await;
        let state = backend.voices(key, Some((&revision, None))).await.unwrap();
        assert!(state.personal.is_none());
        result.unwrap();
    }
}

#[tokio::test]
async fn one_bad_phrase_and_long_limit_are_not_blindly_retried() {
    let budget = reply(
        "422 Unprocessable Entity",
        "application/json",
        br#"{"code":"tts_budget","message":"over"}"#,
    );
    let cooldown=b"HTTP/1.1 429 Too Many Requests\r\nRetry-After: 600\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec();
    let (origin, server) = serve_sequence(vec![budget, cooldown]);
    let backend = client(&origin);
    let s = speech(BptimerLanguage::Zh, "防护");
    let cancel = CancellationToken::new();
    let err = backend.speak("fixture", &s, &cancel).await.unwrap_err();
    assert_eq!(err.code(), "tts_budget");
    let err = backend.speak("fixture", &s, &cancel).await.unwrap_err();
    assert_eq!(VoiceCommandError::from(err).retry_after_sec, Some(600));
    server.join().unwrap();
}
