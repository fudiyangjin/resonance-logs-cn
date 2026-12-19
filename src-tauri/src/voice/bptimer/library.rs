//! Each request owns a single catalog operation. Neither network waits nor disk writes hold the catalog mutex.
use super::*;
use crate::bptimer::credentials::CredentialChange;
use crate::voice::{
    catalog,
    generation::{GenerationArtifactsGuard, apply_generated_assets},
    http_tts, import,
    models::{VoiceAssetSource, VoiceCatalog, VoiceOperationState},
    new_id, now_ms,
    phrases::remove_asset_files_best_effort,
    types::PhraseId,
};
use sha2::{Digest, Sha256};
use std::{collections::HashSet, path::Path};
use tauri::Emitter;
use tokio_util::sync::CancellationToken;

pub(super) fn fingerprint(provider: &str, owner: &str, revision: &str) -> String {
    let mut hash = Sha256::new();
    for field in ["bptimer-tts-v1", provider, owner, revision] {
        hash.update(field.as_bytes());
        hash.update([0]);
    }
    hex::encode(hash.finalize())
}
fn personal_fingerprint(v: &BptimerVoices) -> Option<String> {
    v.personal
        .as_ref()
        .map(|p| fingerprint(PERSONAL, &v.owner, &p.revision))
}

// Keep the sole asset and its WAV across credential changes. Only a worker
// response with the exact owner + revision may restore a suspended clip.
pub(super) fn personal_access(c: &mut VoiceCatalog, verified: Option<&str>) -> bool {
    let personal: std::collections::HashMap<_, _> = c
        .assets
        .iter()
        .filter_map(|asset| match &asset.source {
            VoiceAssetSource::Http {
                provider_id,
                config_fingerprint,
            } if provider_id == PERSONAL => Some((
                asset.phrase_id.as_str(),
                (asset.id.as_str(), config_fingerprint.as_str()),
            )),
            _ => None,
        })
        .collect();
    let mut changed = false;
    for phrase in &mut c.phrases {
        let Some(&(id, fingerprint)) = personal.get(phrase.id.as_str()) else {
            continue;
        };
        if phrase
            .active_asset_id
            .as_deref()
            .is_some_and(|active| active != id)
        {
            continue;
        }
        let active = (verified == Some(fingerprint)).then_some(id);
        if phrase.active_asset_id.as_deref() != active {
            phrase.active_asset_id = active.map(str::to_owned);
            changed = true;
        }
    }
    changed
}

// An earlier write may have failed after the in-memory suspension. A
// credential switch must persist the inactive state even on a retry.
pub(super) fn suspension_snapshot(catalog: &mut VoiceCatalog) -> Option<VoiceCatalog> {
    if !catalog
        .assets
        .iter()
        .any(|asset| is_personal(&asset.source))
    {
        return None;
    }
    personal_access(catalog, None);
    Some(catalog.clone())
}

/// Retire obsolete active revisions, including older same-slot fallbacks.
/// An inactive personal clip belongs to a suspended identity. A different
/// user's personal list cannot attest that this clip has been revoked.
/// Other providers, user imports and the user's choice of default voice are independent.
pub(super) fn purge(c: &mut VoiceCatalog, keep: Option<&str>) -> Vec<(String, String)> {
    let active: HashSet<_> = c
        .phrases
        .iter()
        .filter_map(|p| p.active_asset_id.as_deref())
        .collect();
    let mut removed = Vec::new();
    c.assets.retain(|a| {
        if let VoiceAssetSource::Http {
            provider_id,
            config_fingerprint,
        } = &a.source
            && provider_id == PERSONAL
            && active.contains(a.id.as_str())
            && Some(config_fingerprint.as_str()) != keep
        {
            removed.push((a.phrase_id.clone(), a.id.clone()));
            return false;
        }
        true
    });
    let ids: HashSet<_> = removed.iter().map(|(_, id)| id.as_str()).collect();
    for p in &mut c.phrases {
        if p.active_asset_id
            .as_deref()
            .is_some_and(|id| ids.contains(id))
        {
            p.active_asset_id = None;
        }
    }
    removed
}

pub(super) fn retire_before_refresh(status: u16, used_personal: bool) -> bool {
    status == 401 || (used_personal && matches!(status, 409 | 412))
}

fn preview_dir(root: &Path) -> PathBuf {
    catalog::preview_dir(root).join("bptimer")
}
fn cancelled() -> VoiceError {
    VoiceError::Cancelled("voice generation cancelled".into())
}

fn cached<T: Clone>(entry: &Option<([u8; 32], T)>, token: &str) -> Option<T> {
    let tag: [u8; 32] = Sha256::digest(token.as_bytes()).into();
    entry
        .as_ref()
        .filter(|(k, _)| *k == tag)
        .map(|(_, v)| v.clone())
}

impl VoiceService {
    // A shared client can reject the credential without entering a voice
    // operation. Filter UI and sharing snapshots until suspension is durable.
    pub(in crate::voice) fn accessible_catalog(&self) -> VoiceCatalog {
        let mut catalog = self.inner.catalog.lock().clone();
        if self.inner.bptimer.previous_identity_revoked() {
            personal_access(&mut catalog, None);
        }
        catalog
    }

    fn voices_changed(&self) {
        let _ = self.inner.app_handle.emit("bptimer-voices-changed", ());
    }
    fn forget_personal(&self, keep: Option<&str>, voice_changed: bool) -> VoiceResult<()> {
        let mut catalog = self.inner.catalog.lock().clone();
        let deleted = purge(&mut catalog, keep);
        let restored = keep.is_some() && personal_access(&mut catalog, keep);
        if restored || !deleted.is_empty() {
            self.commit_catalog(catalog)?;
        }
        if !deleted.is_empty() || voice_changed {
            self.discard_retired_audio(&deleted);
        }
        Ok(())
    }
    fn discard_retired_audio(&self, deleted: &[(String, String)]) {
        self.stop_playback();
        http_tts::clear_previews(&preview_dir(&self.inner.voice_root));
        remove_asset_files_best_effort(&self.inner.voice_root, deleted);
    }
    // Remove all playback references before switching credentials. Keep them
    // suspended in memory even if the catalog cannot be written.
    fn suspend_personal(&self) -> VoiceResult<()> {
        let snapshot = suspension_snapshot(&mut self.inner.catalog.lock());
        self.stop_playback();
        if let Some(catalog) = snapshot {
            catalog::save_catalog(&self.inner.voice_root, &catalog)?;
        }
        Ok(())
    }

    fn check_voice_owner(&self, owner: &str) -> VoiceResult<()> {
        let client = &self.inner.bptimer;
        let worker_changed = client
            .known
            .lock()
            .as_ref()
            .is_some_and(|(_, v)| v.owner != owner);
        let cloud_changed = client
            .known_cloud
            .lock()
            .as_ref()
            .is_some_and(|(_, v)| v.owner != owner);
        if worker_changed || cloud_changed {
            self.suspend_personal()?;
            *client.known.lock() = None;
            *client.known_cloud.lock() = None;
        }
        Ok(())
    }

    /// Linearize a credential import with the generation that owns the catalog.
    pub(crate) async fn replace_voice_credential(&self, token: String) -> VoiceResult<()> {
        let client = &self.inner.bptimer;
        let app = &self.inner.app_handle;
        if client.credentials.stored(app).await.as_deref() == Some(&token) {
            return Ok(());
        }
        let guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::UpdatingCatalog)?;
        self.suspend_personal()?;
        *client.known.lock() = None;
        *client.known_cloud.lock() = None;
        client
            .credentials
            .change_after_suspension(app, CredentialChange::Import(token))
            .await;
        drop(guard);
        self.voices_changed();
        Ok(())
    }
    async fn voice_token(&self) -> VoiceResult<String> {
        let c = &self.inner.bptimer;
        c.check_origin()?;
        let token = c
            .credentials
            .token(&self.inner.app_handle, &c.http, &c.endpoints)
            .await
            .map_err(|_| VoiceError::Bptimer {
                status: 503,
                retry_after_sec: None,
            })?;
        // All callers hold the operation guard. Persist the suspension
        // before consulting a new owner's worker list, even on a cold start.
        if c.previous_identity_revoked() {
            self.suspend_personal()?;
            *c.known.lock() = None;
            *c.known_cloud.lock() = None;
            if !c
                .credentials
                .acknowledge_revocation(&self.inner.app_handle, &token)
                .await
            {
                return Err(changed());
            }
        }
        Ok(token)
    }
    async fn check_current(&self, token: &str) -> VoiceResult<()> {
        if self
            .inner
            .bptimer
            .credentials
            .stored(&self.inner.app_handle)
            .await
            .as_deref()
            != Some(token)
        {
            return Err(changed());
        }
        Ok(())
    }
    async fn accept_voices(
        &self,
        token: &str,
        voices: BptimerVoices,
    ) -> VoiceResult<BptimerVoices> {
        self.check_current(token).await?;
        let client = &self.inner.bptimer;
        self.check_voice_owner(&voices.owner)?;
        let fp = personal_fingerprint(&voices);
        let changed = client
            .known
            .lock()
            .as_ref()
            .is_some_and(|(_, old)| personal_fingerprint(old) != fp);
        self.forget_personal(fp.as_deref(), changed)?;
        *client.known.lock() = Some((Sha256::digest(token.as_bytes()).into(), voices.clone()));
        Ok(voices)
    }

    // A credential may have been invalidated by a separate BPTimer service. Never
    // replay a mutating action against a newly registered owner's voice.
    async fn refresh_voices(&self, token: &str) -> VoiceResult<BptimerVoices> {
        let client = &self.inner.bptimer;
        match client.voices(token, None).await {
            Ok(v) => self.accept_voices(token, v).await,
            Err(error @ VoiceError::Bptimer { status: 401, .. }) => {
                // The queue must see the rejection before a new owner can be registered.
                self.invalidate_voice_credential(token).await?;
                Err(error)
            }
            Err(e) => Err(e),
        }
    }
    pub(super) async fn sync_voices(&self) -> VoiceResult<BptimerVoices> {
        let _guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::UpdatingCatalog)?;
        self.refresh_voices(&self.voice_token().await?).await
    }
    async fn recover(&self, token: &str, error: VoiceError, used_personal: bool) -> VoiceError {
        if let VoiceError::Bptimer { status, .. } = error
            && matches!(status, 401 | 409 | 412)
        {
            // A rejected personal revision is already obsolete even if the GET below fails.
            // The operation guard and owner/revision check pin the sole local personal voice.
            if status == 401 {
                if let Err(e) = self.invalidate_voice_credential(token).await {
                    log::warn!(target: "app::voice", "could not persist personal voice suspension: {e}");
                    self.voices_changed();
                    return error;
                }
            } else if retire_before_refresh(status, used_personal)
                && let Err(e) = self.forget_personal(None, true)
            {
                // Even a failed catalog save must not leave the revoked voice playable.
                let deleted = purge(&mut self.inner.catalog.lock(), None);
                self.discard_retired_audio(&deleted);
                log::warn!(target: "app::voice", "could not persist BPTimer voice retirement: {e}");
            }
            *self.inner.bptimer.known.lock() = None;
            if let Ok(t) = self.voice_token().await {
                let _ = self.refresh_voices(&t).await;
            }
            self.voices_changed();
        }
        error
    }
    fn known_voices(&self, token: &str) -> Option<BptimerVoices> {
        cached(&self.inner.bptimer.known.lock(), token)
    }

    // A cloud description is never a worker list. It cannot confirm
    // the absence or deletion of a personal voice.
    async fn cloud_voice(&self, token: &str, refresh: bool) -> VoiceResult<BptimerCloudVoice> {
        let client = &self.inner.bptimer;
        if !refresh && let Some(v) = cached(&client.known_cloud.lock(), token) {
            return Ok(v);
        }
        let v = match client.cloud_voice(token).await {
            Ok(voice) => voice,
            Err(error) => {
                *client.known_cloud.lock() = None;
                if matches!(error, VoiceError::Bptimer { status: 401, .. }) {
                    self.invalidate_voice_credential(token).await?;
                }
                return Err(error);
            }
        };
        self.check_current(token).await?;
        self.check_voice_owner(&v.owner)?;
        *client.known_cloud.lock() = Some((Sha256::digest(token.as_bytes()).into(), v.clone()));
        Ok(v)
    }

    pub(super) async fn sync_cloud_voice(&self, refresh: bool) -> VoiceResult<BptimerCloudVoice> {
        let _guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::UpdatingCatalog)?;
        let token = self.voice_token().await?;
        // Report 401 to the queue before registering a replacement so that
        // pending speech cannot silently cross into a different identity.
        self.cloud_voice(&token, refresh).await
    }

    async fn invalidate_voice_credential(&self, token: &str) -> VoiceResult<()> {
        let client = &self.inner.bptimer;
        self.suspend_personal()?;
        client
            .credentials
            .change_after_suspension(&self.inner.app_handle, CredentialChange::Reject(token))
            .await;
        *client.known_cloud.lock() = None;
        *client.known.lock() = None;
        Ok(())
    }

    fn check_known_voice(&self, token: &str, owner: &str, speech: &Speech<'_>) -> VoiceResult<()> {
        if speech.voice == "cloud" {
            cached(&self.inner.bptimer.known_cloud.lock(), token)
                .ok_or_else(changed)?
                .check(owner, speech)
        } else {
            self.known_voices(token)
                .ok_or_else(changed)?
                .check(owner, speech)
        }
    }
    pub(super) async fn change_voice(
        &self,
        path: Option<PathBuf>,
        revision: String,
        owner: String,
    ) -> VoiceResult<BptimerVoices> {
        if !(valid_revision(&revision) || (revision == "new" && path.is_some())) {
            return Err(changed());
        }
        let _guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::UpdatingCatalog)?;
        let token = self.voice_token().await?;
        let client = &self.inner.bptimer;
        // Even "new" belongs to the identity that opened the file picker.
        self.known_voices(&token)
            .ok_or_else(changed)?
            .check_change(&owner, &revision)?;
        let body = if let Some(p) = path {
            Some(
                tauri::async_runtime::spawn_blocking(move || import::reference_wav(&p))
                    .await
                    .map_err(|_| VoiceError::Internal("reference conversion failed".into()))??
                    .into(),
            )
        } else {
            None
        };
        self.check_current(&token).await?;
        match client.voices(&token, Some((&revision, body))).await {
            Ok(v) => self.accept_voices(&token, v).await,
            Err(e) => Err(self.recover(&token, e, revision != "new").await),
        }
    }
    async fn fetch_voice(
        &self,
        owner: &str,
        speech: &Speech<'_>,
        cancel: &CancellationToken,
    ) -> VoiceResult<(Vec<u8>, String)> {
        speech.validate()?;
        let c = &self.inner.bptimer;
        let token = self.voice_token().await?;
        if speech.voice == "cloud" {
            self.cloud_voice(&token, false).await?;
        } else if self.known_voices(&token).is_none() {
            self.refresh_voices(&token).await?;
        }
        self.check_known_voice(&token, owner, speech)?;
        self.check_current(&token).await?;
        match c.speak(&token, speech, cancel).await {
            Ok(wav) => Ok((wav, token)),
            Err(e) if speech.voice == "cloud" => {
                match e {
                    VoiceError::Bptimer { status: 401, .. } => {
                        self.invalidate_voice_credential(&token).await?
                    }
                    VoiceError::Bptimer {
                        status: 403 | 404 | 409 | 412,
                        ..
                    } => *c.known_cloud.lock() = None,
                    _ => {}
                }
                Err(e)
            }
            Err(e) => Err(self.recover(&token, e, speech.voice == "personal").await),
        }
    }

    pub(super) async fn preview_bptimer(
        &self,
        r: BptimerPreviewRequest,
    ) -> VoiceResult<HttpProviderTestResult> {
        let cancel = CancellationToken::new();
        let _guard = self.begin_clip(&cancel)?;
        let speech = Speech {
            text: r.text.trim(),
            language: r.language,
            voice: selector(&r.provider_id)?,
            revision: &r.revision,
            priority: BptimerPriority::Interactive,
            mode: BptimerMode::Auto,
            seed: 42,
        };
        let (wav, token) = self.fetch_voice(&r.owner, &speech, &cancel).await?;
        let dir = preview_dir(&self.inner.voice_root);
        http_tts::clear_previews(&dir);
        let path = dir.join(format!("{}.wav", new_id("preview")));
        let mut guard = GenerationArtifactsGuard::default();
        guard.track_output_files([path.clone()]);
        let info = http_tts::save_bptimer_clip(wav, path.clone()).await?;
        self.check_current(&token).await?;
        if cancel.is_cancelled() {
            return Err(cancelled());
        }
        self.check_known_voice(&token, &r.owner, &speech)?;
        guard.commit();
        self.play_preview_file(path);
        Ok(HttpProviderTestResult {
            duration_sec: info.duration_sec,
        })
    }
    fn begin_clip(
        &self,
        token: &CancellationToken,
    ) -> VoiceResult<crate::voice::operation::VoiceOperationGuard<'_>> {
        // Install cancellation atomically with publication of the generating state.
        let mut current = self.inner.generation_cancel.lock();
        let guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::Generating { cancelling: false })?;
        *current = token.clone();
        Ok(guard)
    }
    pub(super) async fn generate_bptimer(
        &self,
        r: BptimerGenerateRequest,
    ) -> VoiceResult<BptimerGenerated> {
        let cancel = CancellationToken::new();
        let _guard = self.begin_clip(&cancel)?;
        PhraseId::parse(&r.phrase_id)?;
        let phrase = {
            let catalog = self.inner.catalog.lock();
            eligible(&catalog, &r.phrase_id)?.clone()
        };
        let speech = Speech {
            text: r.spoken_text.as_deref().unwrap_or(&phrase.text).trim(),
            language: r.language,
            voice: selector(&r.provider_id)?,
            revision: &r.revision,
            priority: r.priority,
            mode: r.mode,
            seed: r.seed.unwrap_or(42),
        };
        let (wav, token) = self.fetch_voice(&r.owner, &speech, &cancel).await?;
        let id = new_id("asset");
        let path = catalog::asset_wav_path(&self.inner.voice_root, &phrase.id, &id);
        let mut guard = GenerationArtifactsGuard::default();
        guard.track_output_files([path.clone()]);
        let info = http_tts::save_bptimer_clip(wav, path).await?;
        self.check_current(&token).await?;
        if cancel.is_cancelled() {
            return Err(cancelled());
        }
        self.check_known_voice(&token, &r.owner, &speech)?;
        let config_fingerprint = fingerprint(&r.provider_id, &r.owner, &r.revision);
        let params = serde_json::to_vec(&(
            &config_fingerprint,
            &phrase.text,
            phrase.language,
            speech.text,
            speech.language,
            speech.mode,
            speech.seed,
        ))
        .map_err(|e| VoiceError::json("serialize speech fingerprint", e))?;
        let asset = VoiceAssetMeta {
            id,
            phrase_id: phrase.id.clone(),
            source: VoiceAssetSource::Http {
                provider_id: r.provider_id,
                config_fingerprint,
            },
            model_version: "bptimer-tts-v1".into(),
            params_fingerprint: hex::encode(Sha256::digest(params)),
            created_at_ms: now_ms(),
            duration_sec: info.duration_sec,
            sample_rate: info.sample_rate as i32,
            stale: false,
        };
        let mut catalog = self.inner.catalog.lock().clone();
        let (result, replaced) = stage(&mut catalog, &phrase, asset)?;
        self.commit_catalog(catalog)?;
        guard.commit();
        remove_asset_files_best_effort(&self.inner.voice_root, &replaced);
        Ok(result)
    }
}
fn eligible<'a>(catalog: &'a VoiceCatalog, id: &str) -> VoiceResult<&'a VoicePhraseMeta> {
    let phrase = catalog
        .phrases
        .iter()
        .find(|p| p.id == id)
        .ok_or_else(|| VoiceError::not_found("phrase", id.to_owned()))?;
    if catalog.assets.iter().any(|a| {
        a.phrase_id == id
            && matches!(
                a.source,
                VoiceAssetSource::Imported { .. } | VoiceAssetSource::BundledPrompt { .. }
            )
    }) {
        return Err(VoiceError::validation(
            "phraseId",
            "recordings cannot be replaced",
        ));
    }
    Ok(phrase)
}
type Staged = (BptimerGenerated, Vec<(String, String)>);
pub(super) fn stage(
    c: &mut VoiceCatalog,
    original: &VoicePhraseMeta,
    asset: VoiceAssetMeta,
) -> VoiceResult<Staged> {
    let mut p = eligible(c, &original.id)?.clone();
    if p.text != original.text
        || p.language != original.language
        || p.active_asset_id != original.active_asset_id
        || p.id != asset.phrase_id
    {
        return Err(changed());
    }
    p.active_asset_id = Some(asset.id.clone());
    let deleted = apply_generated_assets(c, vec![asset.clone()]);
    Ok((BptimerGenerated { phrase: p, asset }, deleted))
}
