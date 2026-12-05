//! HTTP side of share codes (`docs/MARKET_PROTOCOL.md`): uploads blobs,
//! publishes, looks codes up and downloads bundles. Authenticates with the
//! shared anonymous client token, which stays in this process.

use std::sync::{Arc, OnceLock};
use std::time::Duration;

use reqwest::header::{AUTHORIZATION, CONTENT_TYPE};
use reqwest::{Method, RequestBuilder, Response};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;

use super::bundle::{self, MEDIA_AUDIO, MEDIA_BUNDLE, MEDIA_IMAGE, sha256_hex};
use super::error::{MarketError, code};
use super::public::{MarketImage, MarketImageRef, MarketLanguage};
use super::tokens::Tokens;
use crate::bptimer::{Credentials, Endpoints, user_agent};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
/// Long enough for a 2 MiB clip on a slow uplink.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(90);
const RETRIES: u32 = 2;
const RETRY_BASE: Duration = Duration::from_millis(600);

/// A share as the server describes it (`GET /v1/market/codes/{code}`).
#[derive(Debug, Deserialize)]
pub(super) struct ServerListing {
    id: String,
    code: String,
    display_code: String,
    title: String,
    summary: String,
    author: String,
    #[serde(default)]
    nickname: Option<String>,
    #[serde(default)]
    visibility: String,
    #[serde(default)]
    review: Option<String>,
    #[serde(default)]
    review_note: Option<String>,
    state: String,
    #[serde(default)]
    state_note: Option<String>,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    spec_cfg_id: Option<i64>,
    language: MarketLanguage,
    #[serde(default)]
    domains: Vec<String>,
    #[serde(default)]
    likes: i64,
    #[serde(default)]
    item_count: i64,
    #[serde(default)]
    voice_bindings: i64,
    #[serde(default)]
    clip_count: i64,
    #[serde(default)]
    whole: bool,
    #[serde(default)]
    images: Vec<MarketImage>,
    rev: i64,
    manifest: Value,
    changelog: String,
    bundle_sha: String,
    audio_bytes: i64,
    min_app: String,
    imports: i64,
    created_at: i64,
    updated_at: i64,
}

/// A share for the window.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketListing {
    pub id: String,
    /// 8 characters; `display_code` is the `RL-XXXX-XXXX` spelling.
    pub code: String,
    pub display_code: String,
    pub title: String,
    pub summary: String,
    /// Public author id (`玩家#xxxxxx`).
    pub author: String,
    pub nickname: Option<String>,
    /// `unlisted` (share code only) or `public`.
    pub visibility: String,
    /// `none`, `pending`, `approved` or `rejected` (author's own listings only).
    pub review: Option<String>,
    /// Why a public request was rejected (author's own listings only).
    pub review_note: Option<String>,
    /// `active`, `hidden` (taken down), `deleted` or `purged` (removed by a moderator).
    pub state: String,
    /// Why it was taken down (author's own listings only).
    pub state_note: Option<String>,
    pub tags: Vec<String>,
    /// `None`: fits every spec.
    pub spec_cfg_id: Option<i64>,
    pub language: MarketLanguage,
    /// Areas with monitored content: `skill`, `monster`, `live`, `damage`.
    pub domains: Vec<String>,
    pub likes: i64,
    pub item_count: i64,
    pub voice_bindings: i64,
    pub clip_count: i64,
    pub whole: bool,
    /// Screenshots in display order (public shares; the author always sees theirs).
    pub images: Vec<MarketImage>,
    pub rev: i64,
    /// What the share holds, written by the publishing app (JSON text).
    pub manifest_json: String,
    pub changelog: String,
    pub bundle_sha: String,
    pub audio_bytes: i64,
    pub min_app: String,
    pub imports: i64,
    /// Unix seconds.
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PublishRequest {
    /// Publishes a new version of this share instead of a new share.
    pub listing_id: Option<String>,
    /// The bundle exactly as a file export holds it.
    pub bundle_json: String,
    pub manifest_json: String,
    pub title: String,
    pub summary: String,
    pub changelog: String,
    /// Made once per publish attempt by the window; a retry after a lost
    /// answer reuses it, so the server does not publish twice.
    pub idempotency_key: String,
    /// `public` asks for the public market (new shares only).
    pub visibility: Option<String>,
    /// Market tags (new shares only).
    pub tags: Vec<String>,
    /// The spec the share is for; `None` fits every spec (new shares only).
    pub spec_cfg_id: Option<i64>,
    /// What the share's own text is written in (new shares only).
    pub language: MarketLanguage,
    pub class_key: Option<String>,
    /// Areas with monitored content, for the market filter.
    pub domains: Vec<String>,
    /// Uploaded screenshots (public new shares only).
    pub images: Vec<MarketImageRef>,
}

/// What an author sets on a share; every field is the wanted value.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketEditPatch {
    pub title: String,
    pub summary: String,
    pub tags: Vec<String>,
    pub spec_cfg_id: Option<i64>,
    pub language: MarketLanguage,
    /// `public` or `unlisted`; `None` keeps it.
    pub visibility: Option<String>,
    /// Replaces the screenshots (public shares only); `None` keeps them.
    pub images: Option<Vec<MarketImageRef>>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PublishedShare {
    pub id: String,
    pub code: String,
    pub display_code: String,
    pub rev: i64,
    /// `none` for a share code only, `pending` while a public request waits for review.
    pub review: String,
}

#[derive(Debug, Deserialize)]
struct Published {
    id: String,
    code: String,
    display_code: String,
    rev: i64,
    #[serde(default)]
    review: String,
}

#[derive(Debug, Deserialize)]
struct ServerError {
    code: String,
    message: String,
}

pub struct MarketService {
    credentials: Arc<Credentials>,
    endpoints: Endpoints,
    http: OnceLock<reqwest::Client>,
}

impl MarketService {
    #[must_use]
    pub fn new(credentials: Arc<Credentials>) -> Self {
        Self {
            credentials,
            endpoints: Endpoints::from_env(),
            http: OnceLock::new(),
        }
    }

    /// A client for the server at `origin` (end-to-end tests).
    #[cfg(test)]
    pub fn for_origin(origin: &str) -> Self {
        Self {
            credentials: Arc::new(Credentials::default()),
            endpoints: Endpoints::parse(origin).expect("an http(s) origin"),
            http: OnceLock::new(),
        }
    }

    #[must_use]
    pub fn endpoints(&self) -> &Endpoints {
        &self.endpoints
    }

    #[must_use]
    pub fn credentials(&self) -> &Credentials {
        &self.credentials
    }

    fn http(&self) -> Result<&reqwest::Client, MarketError> {
        if let Some(http) = self.http.get() {
            return Ok(http);
        }
        let http = reqwest::Client::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            .timeout(REQUEST_TIMEOUT)
            .user_agent(user_agent())
            .build()
            .map_err(|e| MarketError::local(code::INTERNAL, e.to_string()))?;
        Ok(self.http.get_or_init(|| http))
    }

    /// The token, registering one on first use.
    pub async fn token(&self, tokens: &impl Tokens) -> Result<String, MarketError> {
        let http = self.http()?;
        tokens.token(http, &self.endpoints).await
    }

    /// Sends a request; idempotent ones are retried on network errors and
    /// gateway failures.
    pub(super) async fn send(
        &self,
        idempotent: bool,
        build: impl Fn(&reqwest::Client) -> RequestBuilder,
    ) -> Result<Response, MarketError> {
        let http = self.http()?;
        let attempts = if idempotent { RETRIES + 1 } else { 1 };
        let mut attempt = 0;
        loop {
            let last = attempt + 1 == attempts;
            match build(http).send().await {
                Ok(response) if !last && matches!(response.status().as_u16(), 502..=504) => {}
                Ok(response) => return check(response).await,
                Err(error) if last => return Err(MarketError::offline(&error)),
                Err(_) => {}
            }
            tokio::time::sleep(RETRY_BASE * 3u32.pow(attempt)).await;
            attempt += 1;
        }
    }

    /// Sends with the token; forgets the token when the server no longer knows it.
    pub(super) async fn send_authed(
        &self,
        tokens: &impl Tokens,
        token: &str,
        idempotent: bool,
        build: impl Fn(&reqwest::Client) -> RequestBuilder,
    ) -> Result<Response, MarketError> {
        let bearer = format!("Bearer {token}");
        let result = self
            .send(idempotent, |http| {
                build(http).header(AUTHORIZATION, &bearer)
            })
            .await;
        if let Err(error) = &result
            && error.status == Some(401)
        {
            tokens.invalidate(token).await;
        }
        result
    }

    async fn put_blob(
        &self,
        tokens: &impl Tokens,
        token: &str,
        sha: &str,
        media: &'static str,
        bytes: &[u8],
    ) -> Result<(), MarketError> {
        let url = self.endpoints.market_blob(sha);
        self.send_authed(tokens, token, true, |http| {
            http.put(&url)
                .header(CONTENT_TYPE, media)
                .body(bytes.to_vec())
        })
        .await
        .map(drop)
    }

    /// Uploads the bundle and its clips, then publishes it.
    pub async fn publish(
        &self,
        tokens: &impl Tokens,
        request: PublishRequest,
    ) -> Result<PublishedShare, MarketError> {
        let manifest: Value = serde_json::from_str(&request.manifest_json)
            .map_err(|e| MarketError::local(code::INVALID_BUNDLE, e.to_string()))?;
        let bundle_json = request.bundle_json;
        let stripped = tauri::async_runtime::spawn_blocking(move || bundle::strip(&bundle_json))
            .await
            .map_err(|e| MarketError::local(code::INTERNAL, e.to_string()))??;
        let token = self.token(tokens).await?;
        for (sha, bytes) in &stripped.clips {
            self.put_blob(tokens, &token, sha, MEDIA_AUDIO, bytes)
                .await?;
        }
        self.put_blob(tokens, &token, &stripped.sha, MEDIA_BUNDLE, &stripped.gz)
            .await?;

        let app_version = env!("CARGO_PKG_VERSION");
        let (url, body) = match &request.listing_id {
            Some(id) => (
                self.endpoints.market_listing(id, Some("revisions")),
                json!({
                    "bundle_sha": stripped.sha,
                    "manifest": manifest,
                    "changelog": request.changelog,
                    "app_version": app_version,
                    "domains": request.domains,
                }),
            ),
            None => (
                self.endpoints.market_listings(),
                json!({
                    "title": request.title,
                    "summary": request.summary,
                    "bundle_sha": stripped.sha,
                    "manifest": manifest,
                    "changelog": request.changelog,
                    "app_version": app_version,
                    "visibility": request.visibility.as_deref().unwrap_or("unlisted"),
                    "tags": request.tags,
                    "spec_cfg_id": request.spec_cfg_id,
                    "language": request.language,
                    "class_key": request.class_key,
                    "domains": request.domains,
                    "images": request.images,
                }),
            ),
        };
        let response = self
            .send_authed(tokens, &token, true, |http| {
                http.post(&url)
                    .header("Idempotency-Key", &request.idempotency_key)
                    .json(&body)
            })
            .await?;
        let published: Published = read_json(response).await?;
        log::info!(
            target: "app::market",
            "published share {} rev {} ({} clips, {} bytes of audio)",
            published.id,
            published.rev,
            stripped.clips.len(),
            stripped.audio_bytes
        );
        Ok(PublishedShare {
            id: published.id,
            code: published.code,
            display_code: published.display_code,
            rev: published.rev,
            review: published.review,
        })
    }

    pub async fn lookup(&self, share_code: &str) -> Result<MarketListing, MarketError> {
        if share_code.is_empty()
            || share_code.len() > 32
            || !share_code
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-')
        {
            return Err(MarketError::local(code::INVALID_CODE, "not a share code"));
        }
        let url = self.endpoints.market_code(share_code);
        let response = self.send(true, |http| http.get(&url)).await?;
        let listing: ServerListing = read_json(response).await?;
        Ok(self.listing(listing))
    }

    /// Uploads a screenshot and its thumbnail (WebP, encoded by the window);
    /// uploading the same picture again is harmless.
    pub async fn upload_image(
        &self,
        tokens: &impl Tokens,
        full: &[u8],
        thumb: &[u8],
    ) -> Result<MarketImageRef, MarketError> {
        let token = self.token(tokens).await?;
        let image = MarketImageRef {
            full: sha256_hex(full),
            thumb: sha256_hex(thumb),
        };
        self.put_blob(tokens, &token, &image.full, MEDIA_IMAGE, full)
            .await?;
        self.put_blob(tokens, &token, &image.thumb, MEDIA_IMAGE, thumb)
            .await?;
        Ok(image)
    }

    /// The bundle behind `bundle_sha` as the server stores it (clips without
    /// their bytes); [`Self::blob`] fetches a clip when importing.
    pub async fn open(&self, bundle_sha: &str) -> Result<String, MarketError> {
        let gz = self.blob(bundle_sha).await?;
        tauri::async_runtime::spawn_blocking(move || bundle::unpack(&gz))
            .await
            .map_err(|e| MarketError::local(code::INTERNAL, e.to_string()))?
    }

    /// A public blob (a bundle or a clip), checked against its hash.
    pub async fn blob(&self, sha: &str) -> Result<Vec<u8>, MarketError> {
        if sha.len() != 64
            || !sha
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        {
            return Err(MarketError::local(
                code::CORRUPT_DOWNLOAD,
                "invalid blob id",
            ));
        }
        let url = self.endpoints.market_blob(sha);
        let response = self.send(true, |http| http.get(&url)).await?;
        let bytes = response
            .bytes()
            .await
            .map_err(|e| MarketError::offline(&e))?;
        if sha256_hex(&bytes) != sha {
            return Err(MarketError::local(
                code::CORRUPT_DOWNLOAD,
                format!("blob {sha} does not match its hash"),
            ));
        }
        Ok(bytes.to_vec())
    }

    /// The author's shares; empty when this install never registered.
    pub async fn mine(&self, tokens: &impl Tokens) -> Result<Vec<MarketListing>, MarketError> {
        let Some(token) = tokens.stored().await else {
            return Ok(Vec::new());
        };
        self.listings_of(tokens, &token).await
    }

    /// The shares `token` owns; also verifies an imported credential.
    pub async fn listings_of(
        &self,
        tokens: &impl Tokens,
        token: &str,
    ) -> Result<Vec<MarketListing>, MarketError> {
        let url = self.endpoints.market_mine();
        let response = self
            .send_authed(tokens, token, true, |http| http.get(&url))
            .await?;
        let listings: Vec<ServerListing> = read_json(response).await?;
        Ok(listings.into_iter().map(|l| self.listing(l)).collect())
    }

    pub(super) async fn stored_token(&self, tokens: &impl Tokens) -> Result<String, MarketError> {
        tokens
            .stored()
            .await
            .ok_or_else(|| MarketError::local(code::NO_CREDENTIAL, "no author credential"))
    }

    pub async fn edit(
        &self,
        tokens: &impl Tokens,
        id: &str,
        patch: MarketEditPatch,
    ) -> Result<MarketListing, MarketError> {
        let token = self.stored_token(tokens).await?;
        let url = self.endpoints.market_listing(id, Some("edit"));
        // `spec_cfg_id: null` makes the share fit every spec.
        let mut body = json!({
            "title": patch.title,
            "summary": patch.summary,
            "tags": patch.tags,
            "spec_cfg_id": patch.spec_cfg_id,
            "language": patch.language,
        });
        if let Some(visibility) = patch.visibility {
            body["visibility"] = Value::String(visibility);
        }
        if let Some(images) = patch.images {
            body["images"] = json!(images);
        }
        let response = self
            .send_authed(tokens, &token, true, |http| http.post(&url).json(&body))
            .await?;
        let listing: ServerListing = read_json(response).await?;
        Ok(self.listing(listing))
    }

    pub async fn delete(&self, tokens: &impl Tokens, id: &str) -> Result<(), MarketError> {
        let token = self.stored_token(tokens).await?;
        let url = self.endpoints.market_listing(id, None);
        self.send_authed(tokens, &token, true, |http| {
            http.request(Method::DELETE, &url)
        })
        .await
        .map(drop)
    }

    pub async fn report(
        &self,
        tokens: &impl Tokens,
        id: &str,
        reason: &str,
        detail: &str,
    ) -> Result<(), MarketError> {
        let token = self.token(tokens).await?;
        let url = self.endpoints.market_listing(id, Some("reports"));
        let body = json!({ "reason": reason, "detail": detail });
        self.send_authed(tokens, &token, false, |http| http.post(&url).json(&body))
            .await
            .map(drop)
    }

    pub async fn record_import(
        &self,
        tokens: &impl Tokens,
        id: &str,
        rev: i64,
    ) -> Result<(), MarketError> {
        let token = self.token(tokens).await?;
        let url = self.endpoints.market_listing(id, Some("imports"));
        let body = json!({ "rev": rev });
        self.send_authed(tokens, &token, true, |http| http.post(&url).json(&body))
            .await
            .map(drop)
    }

    pub(super) fn listing(&self, l: ServerListing) -> MarketListing {
        MarketListing {
            manifest_json: l.manifest.to_string(),
            id: l.id,
            code: l.code,
            display_code: l.display_code,
            title: l.title,
            summary: l.summary,
            author: l.author,
            nickname: l.nickname,
            visibility: l.visibility,
            review: l.review,
            review_note: l.review_note,
            state: l.state,
            state_note: l.state_note,
            tags: l.tags,
            spec_cfg_id: l.spec_cfg_id,
            language: l.language,
            domains: l.domains,
            likes: l.likes,
            item_count: l.item_count,
            voice_bindings: l.voice_bindings,
            clip_count: l.clip_count,
            whole: l.whole,
            images: l.images,
            rev: l.rev,
            changelog: l.changelog,
            bundle_sha: l.bundle_sha,
            audio_bytes: l.audio_bytes,
            min_app: l.min_app,
            imports: l.imports,
            created_at: l.created_at,
            updated_at: l.updated_at,
        }
    }
}

async fn check(response: Response) -> Result<Response, MarketError> {
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let status = status.as_u16();
    Err(match response.json::<ServerError>().await {
        Ok(body) => MarketError::server(status, body.code, body.message),
        Err(_) => MarketError::server(status, "http_error", format!("HTTP {status}")),
    })
}

pub(super) async fn read_json<T: serde::de::DeserializeOwned>(
    response: Response,
) -> Result<T, MarketError> {
    response
        .json()
        .await
        .map_err(|e| MarketError::local(code::BAD_RESPONSE, e.to_string()))
}
