//! Share-code commands. None of them takes or returns the client token: the
//! author credential moves only between `stores/bptimer.json` and a file the
//! user picks.

use std::path::PathBuf;

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use super::client::{
    MarketEditPatch, MarketListing, MarketService, PublishRequest, PublishedShare,
};
use super::error::{MarketError, code};
use super::public::{
    BrowsePage, BrowseQuery, LatestRev, LikeState, MarketImageRef, MarketInfo, MarketProfile,
};
use super::tokens::AppTokens;
use crate::voice::models::{VoiceLanguage, VoicePhraseMeta};
use crate::voice::{ImportTarget, VoiceService};

type MarketResult<T> = Result<T, MarketError>;

/// The app's stored credential, as the market client takes it.
fn tokens<'a>(app: &'a AppHandle, market: &'a MarketService) -> AppTokens<'a> {
    AppTokens::new(app, market.credentials())
}

const CREDENTIAL_KIND: &str = "resonance-logs-bptimer-credential";
const MAX_CREDENTIAL_FILE: u64 = 64 * 1024;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CredentialFile {
    kind: String,
    version: u32,
    /// The server the token belongs to (informational).
    origin: String,
    token: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CredentialImported {
    /// Shares the credential owns.
    pub shares: u32,
}

/// Uploads a bundle (and its clips) and publishes a share code for it, or a
/// new version of an existing one.
#[tauri::command]
#[specta::specta]
pub async fn market_publish(
    app: AppHandle,
    market: State<'_, MarketService>,
    request: PublishRequest,
) -> MarketResult<PublishedShare> {
    market.publish(&tokens(&app, &market), request).await
}

/// The share behind a code (8 characters, already normalized).
#[tauri::command]
#[specta::specta]
pub async fn market_lookup(
    market: State<'_, MarketService>,
    share_code: String,
) -> MarketResult<MarketListing> {
    market.lookup(&share_code).await
}

/// A share's bundle as the server stores it: its clips have a hash and a
/// size but no bytes. The details page and the import wizard both read it;
/// importing fetches each clip with [`market_import_clip`].
#[tauri::command]
#[specta::specta]
pub async fn market_open(
    market: State<'_, MarketService>,
    bundle_sha: String,
) -> MarketResult<String> {
    market.open(&bundle_sha).await
}

/// Downloads one clip of a share, checks it against its hash and stores it
/// in the phrase library as a new phrase with the words the share says it
/// speaks (the same bytes always land on the same phrase). The audio never
/// passes through the window.
#[tauri::command]
#[specta::specta]
pub async fn market_import_clip(
    market: State<'_, MarketService>,
    voice: State<'_, VoiceService>,
    sha: String,
    name: String,
    text: String,
    language: VoiceLanguage,
    file_name: String,
) -> MarketResult<VoicePhraseMeta> {
    let bytes = market.blob(&sha).await?;
    let voice = voice.inner().clone();
    let target = ImportTarget::NewPhrase {
        name,
        text: Some(text),
        language,
    };
    tauri::async_runtime::spawn_blocking(move || {
        voice.import_phrase_audio_bytes(target, bytes, file_name)
    })
    .await
    .map_err(|e| MarketError::local(code::INTERNAL, e.to_string()))?
    .map_err(|e| MarketError::local(code::INVALID_AUDIO, e.to_string()))
}

/// Uploads a screenshot and its thumbnail (base64 WebP) for a public share.
#[tauri::command]
#[specta::specta]
pub async fn market_upload_image(
    app: AppHandle,
    market: State<'_, MarketService>,
    full_base64: String,
    thumb_base64: String,
) -> MarketResult<MarketImageRef> {
    let decode = |text: &str| {
        base64::engine::general_purpose::STANDARD
            .decode(text.trim())
            .map_err(|_| MarketError::local(code::INVALID_BUNDLE, "screenshot is not base64"))
    };
    let (full, thumb) = (decode(&full_base64)?, decode(&thumb_base64)?);
    market
        .upload_image(&tokens(&app, &market), &full, &thumb)
        .await
}

/// This install's shares, including taken-down ones.
#[tauri::command]
#[specta::specta]
pub async fn market_mine(
    app: AppHandle,
    market: State<'_, MarketService>,
) -> MarketResult<Vec<MarketListing>> {
    market.mine(&tokens(&app, &market)).await
}

/// Title, description, tags, spec and visibility of one of this install's shares.
#[tauri::command]
#[specta::specta]
pub async fn market_edit(
    app: AppHandle,
    market: State<'_, MarketService>,
    listing_id: String,
    patch: MarketEditPatch,
) -> MarketResult<MarketListing> {
    market
        .edit(&tokens(&app, &market), &listing_id, patch)
        .await
}

/// Whether the server runs the public market.
#[tauri::command]
#[specta::specta]
pub async fn market_info(market: State<'_, MarketService>) -> MarketResult<MarketInfo> {
    market.info().await
}

/// A page of approved public shares.
#[tauri::command]
#[specta::specta]
pub async fn market_browse(
    app: AppHandle,
    market: State<'_, MarketService>,
    query: BrowseQuery,
) -> MarketResult<BrowsePage> {
    market.browse(&tokens(&app, &market), &query).await
}

#[tauri::command]
#[specta::specta]
pub async fn market_like(
    app: AppHandle,
    market: State<'_, MarketService>,
    listing_id: String,
    on: bool,
) -> MarketResult<LikeState> {
    market.like(&tokens(&app, &market), &listing_id, on).await
}

#[tauri::command]
#[specta::specta]
pub async fn market_profile(
    app: AppHandle,
    market: State<'_, MarketService>,
) -> MarketResult<MarketProfile> {
    market.profile(&tokens(&app, &market)).await
}

/// The nickname shown on this install's shares; empty clears it.
#[tauri::command]
#[specta::specta]
pub async fn market_set_nickname(
    app: AppHandle,
    market: State<'_, MarketService>,
    nickname: String,
) -> MarketResult<MarketProfile> {
    market.set_nickname(&tokens(&app, &market), &nickname).await
}

/// Newest versions of shares this install imported from.
#[tauri::command]
#[specta::specta]
pub async fn market_latest(
    market: State<'_, MarketService>,
    ids: Vec<String>,
) -> MarketResult<Vec<LatestRev>> {
    market.latest(&ids).await
}

#[tauri::command]
#[specta::specta]
pub async fn market_delete(
    app: AppHandle,
    market: State<'_, MarketService>,
    listing_id: String,
) -> MarketResult<()> {
    market.delete(&tokens(&app, &market), &listing_id).await
}

/// `reason`: `abuse`, `copyright`, `broken` or `other`.
#[tauri::command]
#[specta::specta]
pub async fn market_report(
    app: AppHandle,
    market: State<'_, MarketService>,
    listing_id: String,
    reason: String,
    detail: String,
) -> MarketResult<()> {
    market
        .report(&tokens(&app, &market), &listing_id, &reason, &detail)
        .await
}

/// Counts an import from a share code (once per install and day).
#[tauri::command]
#[specta::specta]
pub async fn market_record_import(
    app: AppHandle,
    market: State<'_, MarketService>,
    listing_id: String,
    rev: i64,
) -> MarketResult<()> {
    market
        .record_import(&tokens(&app, &market), &listing_id, rev)
        .await
}

/// Writes the author credential to `path`, so a reinstall can keep managing
/// its shares.
#[tauri::command]
#[specta::specta]
pub async fn bptimer_export_credential(
    app: AppHandle,
    market: State<'_, MarketService>,
    path: String,
) -> MarketResult<()> {
    let token = market.credentials().stored(&app).await.ok_or_else(|| {
        MarketError::local(code::NO_CREDENTIAL, "this install has no credential yet")
    })?;
    let file = CredentialFile {
        kind: CREDENTIAL_KIND.into(),
        version: 1,
        origin: market.endpoints().origin().to_string(),
        token,
    };
    let text = serde_json::to_string_pretty(&file)
        .map_err(|e| MarketError::local(code::INTERNAL, e.to_string()))?;
    let mut path = PathBuf::from(path);
    if path.extension().is_none() {
        path.set_extension("json");
    }
    tokio::fs::write(&path, text)
        .await
        .map_err(|e| MarketError::local(code::IO, format!("{}: {e}", path.display())))?;
    log::info!(target: "app::market", "exported the author credential");
    Ok(())
}

/// Replaces this install's credential with the one in `path` after the
/// server confirmed it.
#[tauri::command]
#[specta::specta]
pub async fn bptimer_import_credential(
    app: AppHandle,
    market: State<'_, MarketService>,
    path: String,
) -> MarketResult<CredentialImported> {
    let invalid = || MarketError::local(code::INVALID_CREDENTIAL, "not an author credential");
    let path = PathBuf::from(path);
    let size = tokio::fs::metadata(&path)
        .await
        .map_err(|e| MarketError::local(code::IO, format!("{}: {e}", path.display())))?
        .len();
    if size > MAX_CREDENTIAL_FILE {
        return Err(invalid());
    }
    let text = tokio::fs::read_to_string(&path)
        .await
        .map_err(|e| MarketError::local(code::IO, format!("{}: {e}", path.display())))?;
    let file: CredentialFile = serde_json::from_str(&text).map_err(|_| invalid())?;
    let token = file.token.trim().to_string();
    if file.kind != CREDENTIAL_KIND || token.is_empty() {
        return Err(invalid());
    }
    // Verify before replacing: a token the server does not know would lose
    // access to the current shares for nothing. (A rejected candidate is not
    // the stored token, so nothing is forgotten.)
    let shares = match market.listings_of(&tokens(&app, &market), &token).await {
        Ok(shares) => shares,
        Err(error) if error.status == Some(401) => return Err(invalid()),
        Err(error) => return Err(error),
    };
    use tauri::Manager;
    if let Some(voice) = app.try_state::<VoiceService>() {
        voice
            .replace_voice_credential(token)
            .await
            .map_err(|e| MarketError::local(code::IO, e.to_string()))?;
    } else {
        market.credentials().replace(&app, token).await;
    }
    log::info!(target: "app::market", "imported an author credential ({} shares)", shares.len());
    Ok(CredentialImported {
        shares: u32::try_from(shares.len()).unwrap_or(u32::MAX),
    })
}
