use super::{BptimerCloudVoice, BptimerVoices, Speech, VoiceError, VoiceResult};
use crate::bptimer::{Credentials, Endpoints, user_agent};
use bytes::Bytes;
use parking_lot::Mutex;
use reqwest::{
    RequestBuilder, Response,
    header::{CONTENT_TYPE, IF_MATCH, RETRY_AFTER},
};
use std::{sync::Arc, time::Duration};
use tokio_util::sync::CancellationToken;

pub(in crate::voice) struct Client {
    pub(super) credentials: Arc<Credentials>,
    pub(super) http: reqwest::Client,
    cloud_http: reqwest::Client,
    pub(super) endpoints: Endpoints,
    // Only the authenticated, non-secret metadata is cached between individual requests.
    pub(super) known: Mutex<Option<([u8; 32], BptimerVoices)>>,
    pub(super) known_cloud: Mutex<Option<([u8; 32], BptimerCloudVoice)>>,
}
fn network(source: reqwest::Error) -> VoiceError {
    VoiceError::Http {
        context: "cloud speech".into(),
        source: source.without_url(),
    }
}
fn failure(status: u16, retry_after_sec: Option<u32>) -> VoiceError {
    VoiceError::Bptimer {
        status,
        retry_after_sec,
    }
}
fn invalid() -> VoiceError {
    VoiceError::validation("response", "invalid cloud speech response")
}

async fn read_limited(mut response: Response, limit: usize) -> VoiceResult<Vec<u8>> {
    if response.content_length().is_some_and(|n| n > limit as u64) {
        return Err(invalid());
    }
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(network)? {
        if chunk.len() > limit - data.len() {
            return Err(invalid());
        }
        data.extend_from_slice(&chunk);
    }
    Ok(data)
}
// The main service emits a canonical mono PCM16 WAV. Check the exact
// frame count before the generic importer can resample or truncate it.
const CLOUD_WAV_LIMIT: usize = 44 + 24_000 * 7 * 2;

fn valid_cloud_wav(bytes: &[u8]) -> bool {
    (46..=CLOUD_WAV_LIMIT).contains(&bytes.len())
        && bytes.len().is_multiple_of(2)
        && &bytes[..4] == b"RIFF"
        && bytes[4..8] == (bytes.len() as u32 - 8).to_le_bytes()
        && &bytes[8..16] == b"WAVEfmt "
        && bytes[16..20] == 16u32.to_le_bytes()
        && bytes[20..24] == [1, 0, 1, 0]
        && bytes[24..28] == 24_000u32.to_le_bytes()
        && bytes[28..32] == 48_000u32.to_le_bytes()
        && bytes[32..36] == [2, 0, 16, 0]
        && &bytes[36..40] == b"data"
        && bytes[40..44] == (bytes.len() as u32 - 44).to_le_bytes()
}

async fn has_code(response: Response, expected: &str) -> bool {
    let Ok(body) = read_limited(response, 4096).await else {
        return false;
    };
    serde_json::from_slice::<serde_json::Value>(&body)
        .is_ok_and(|doc| doc.get("code").and_then(|v| v.as_str()) == Some(expected))
}

async fn send(cloud: bool, build: impl Fn() -> RequestBuilder) -> VoiceResult<Response> {
    for attempt in 0..3 {
        let res = build().send().await.map_err(network)?;
        let status = res.status().as_u16();
        if status == 200 {
            return Ok(res);
        }
        if status == 422 {
            // Only the fixed error code crosses IPC. Don't relay server bodies
            // or proxy error pages to catalog or application logs.
            if has_code(res, "tts_budget").await {
                return Err(VoiceError::TtsBudget);
            }
            return Err(failure(status, None));
        }
        let wait = res
            .headers()
            .get(RETRY_AFTER)
            .and_then(|h| h.to_str().ok()?.trim().parse::<u32>().ok());
        let seconds = wait.unwrap_or(if attempt == 0 { 1 } else { 3 });
        // Don't cut a long server-mandated delay short. Return it to the UI.
        if attempt == 2 || !matches!(status, 429 | 503) || seconds > 20 {
            return Err(failure(status, wait));
        }
        // Only a pre-dispatch rejection is safe to repeat for paid speech.
        if cloud {
            if status != 429 || !has_code(res, "tts_busy").await {
                return Err(failure(status, wait));
            }
        } else {
            drop(res);
        }
        let jitter = if status == 429 {
            50 + std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .subsec_nanos() as u64
                % 200
        } else {
            0
        };
        tokio::time::sleep(Duration::from_millis(u64::from(seconds) * 1000 + jitter)).await;
    }
    Err(failure(503, None))
}

impl Client {
    pub(in crate::voice) fn new(
        credentials: Arc<Credentials>,
        endpoints: Endpoints,
    ) -> VoiceResult<Self> {
        let builder = || {
            reqwest::Client::builder()
                .no_proxy()
                .user_agent(user_agent())
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(Duration::from_secs(10))
                .timeout(Duration::from_secs(60))
        };
        let http = builder().build().map_err(network)?;
        let cloud_http = builder()
            .retry(reqwest::retry::never())
            .build()
            .map_err(network)?;
        Ok(Self {
            http,
            cloud_http,
            credentials,
            endpoints,
            known: Mutex::new(None),
            known_cloud: Mutex::new(None),
        })
    }
    pub(in crate::voice) fn previous_identity_revoked(&self) -> bool {
        self.credentials.previous_identity_revoked()
    }

    // Only the app's BPTimer origin; generic provider URLs are never accepted here.
    pub(super) fn check_origin(&self) -> VoiceResult<()> {
        let u = reqwest::Url::parse(self.endpoints.origin())
            .map_err(|_| VoiceError::security("invalid cloud service origin"))?;
        let local = matches!(u.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"));
        if (!local && u.scheme() != "https")
            || !u.username().is_empty()
            || u.password().is_some()
            || u.query().is_some()
            || u.fragment().is_some()
            || u.path() != "/"
        {
            return Err(VoiceError::security("invalid cloud service origin"));
        }
        Ok(())
    }

    pub(super) async fn cloud_voice(&self, token: &str) -> VoiceResult<BptimerCloudVoice> {
        let response = send(true, || {
            self.cloud_http
                .get(self.endpoints.tts_cloud_voice())
                .bearer_auth(token)
        })
        .await?;
        let bytes = read_limited(response, 4096).await?;
        let voice: BptimerCloudVoice = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        voice.validate()?;
        Ok(voice)
    }

    pub(super) async fn voices(
        &self,
        token: &str,
        change: Option<(&str, Option<Bytes>)>,
    ) -> VoiceResult<BptimerVoices> {
        let response = send(false, || {
            let req = match &change {
                None => self.http.get(self.endpoints.tts_voices()),
                Some((rev, Some(wav))) => self
                    .http
                    .put(self.endpoints.tts_voice())
                    .header(IF_MATCH, *rev)
                    .header(CONTENT_TYPE, "audio/wav")
                    .body(wav.clone()),
                Some((rev, None)) => self
                    .http
                    .delete(self.endpoints.tts_voice())
                    .header(IF_MATCH, *rev),
            };
            req.bearer_auth(token)
        })
        .await?;
        let bytes = read_limited(response, 32 * 1024).await?;
        let v: BptimerVoices = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        v.validate()?;
        Ok(v)
    }
    pub(super) async fn speak(
        &self,
        token: &str,
        speech: &Speech<'_>,
        cancel: &CancellationToken,
    ) -> VoiceResult<Vec<u8>> {
        speech.validate()?;
        let task = async {
            let cloud = speech.voice == "cloud";
            let http = if cloud { &self.cloud_http } else { &self.http };
            let response = send(cloud, || {
                http.post(self.endpoints.tts())
                    .bearer_auth(token)
                    .json(speech)
            })
            .await?;
            if !response
                .headers()
                .get(CONTENT_TYPE)
                .and_then(|s| s.to_str().ok())
                .is_some_and(|s| {
                    s.split(';')
                        .next()
                        .is_some_and(|v| v.trim().eq_ignore_ascii_case("audio/wav"))
                })
            {
                return Err(invalid());
            }
            if cloud {
                if response
                    .headers()
                    .get("x-revision")
                    .and_then(|v| v.to_str().ok())
                    != Some(speech.revision)
                {
                    return Err(super::changed());
                }
                let bytes = read_limited(response, CLOUD_WAV_LIMIT).await?;
                if !valid_cloud_wav(&bytes) {
                    return Err(invalid());
                }
                return Ok(bytes);
            }
            let bytes = read_limited(response, 3 * 1024 * 1024).await?;
            if !bytes.starts_with(b"RIFF") || bytes.get(8..12) != Some(&b"WAVE"[..]) {
                return Err(invalid());
            }
            Ok(bytes)
        };
        tokio::select! {
            biased;
            ()=cancel.cancelled()=>Err(VoiceError::Cancelled("Cloud speech generation cancelled".into())),
            r=task=>r
        }
    }
}
