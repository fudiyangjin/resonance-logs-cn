use super::{BptimerVoices, Speech, VoiceError, VoiceResult};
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
    pub(super) endpoints: Endpoints,
    // Only the authenticated, non-secret metadata is cached between individual requests.
    pub(super) known: Mutex<Option<([u8; 32], BptimerVoices)>>,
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
async fn send(build: impl Fn() -> RequestBuilder) -> VoiceResult<Response> {
    for attempt in 0..3 {
        let res = build().send().await.map_err(network)?;
        let status = res.status().as_u16();
        if status == 200 {
            return Ok(res);
        }
        if status == 422 {
            // Only the fixed error code crosses IPC. Don't relay server bodies
            // or proxy error pages to catalog or application logs.
            if let Ok(body) = read_limited(res, 4096).await
                && let Ok(doc) = serde_json::from_slice::<serde_json::Value>(&body)
                && doc.get("code").and_then(|code| code.as_str()) == Some("tts_budget")
            {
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
        drop(res);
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
        let http = reqwest::Client::builder()
            .no_proxy()
            .user_agent(user_agent())
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(network)?;
        Ok(Self {
            http,
            credentials,
            endpoints,
            known: Mutex::new(None),
        })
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

    pub(super) async fn voices(
        &self,
        token: &str,
        change: Option<(&str, Option<Bytes>)>,
    ) -> VoiceResult<BptimerVoices> {
        let response = send(|| {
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
            let response = send(|| {
                self.http
                    .post(self.endpoints.tts())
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
