//! Each request owns a single catalog operation. Neither network waits nor disk writes hold the catalog mutex.
use super::*;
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

/// Retire all references, including older managed phrases eligible for same-slot fallback.
/// Other providers, user imports and the user's choice of default voice are independent.
pub(super) fn purge(c: &mut VoiceCatalog, keep: Option<&str>) -> Vec<(String, String)> {
    let mut removed = Vec::new();
    c.assets.retain(|a| {
        if let VoiceAssetSource::Http {
            provider_id,
            config_fingerprint,
        } = &a.source
            && provider_id == PERSONAL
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

impl VoiceService {
    fn voices_changed(&self) {
        let _ = self.inner.app_handle.emit("bptimer-voices-changed", ());
    }
    fn forget_personal(&self, keep: Option<&str>, voice_changed: bool) -> VoiceResult<()> {
        let mut catalog = self.inner.catalog.lock().clone();
        let deleted = purge(&mut catalog, keep);
        if !deleted.is_empty() {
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
        self.forget_personal(None, true)?;
        *client.known.lock() = None;
        client.credentials.replace(app, token).await;
        drop(guard);
        self.voices_changed();
        Ok(())
    }
    async fn voice_token(&self) -> VoiceResult<String> {
        let c = &self.inner.bptimer;
        c.check_origin()?;
        c.credentials
            .token(&self.inner.app_handle, &c.http, &c.endpoints)
            .await
            .map_err(|_| VoiceError::Bptimer {
                status: 503,
                retry_after_sec: None,
            })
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
            Err(VoiceError::Bptimer { status: 401, .. }) => {
                client
                    .credentials
                    .invalidate(&self.inner.app_handle, token)
                    .await;
                self.forget_personal(None, true)?;
                *client.known.lock() = None;
                let replacement = self.voice_token().await?;
                let v = client.voices(&replacement, None).await?;
                self.accept_voices(&replacement, v).await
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
            if retire_before_refresh(status, used_personal)
                && let Err(e) = self.forget_personal(None, true)
            {
                // Even a failed catalog save must not leave the revoked voice playable.
                let deleted = purge(&mut self.inner.catalog.lock(), None);
                self.discard_retired_audio(&deleted);
                log::warn!(target: "app::voice", "could not persist BPTimer voice retirement: {e}");
            }
            if status == 401 {
                self.inner
                    .bptimer
                    .credentials
                    .invalidate(&self.inner.app_handle, token)
                    .await;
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
        let tag: [u8; 32] = Sha256::digest(token.as_bytes()).into();
        self.inner
            .bptimer
            .known
            .lock()
            .as_ref()
            .filter(|(k, _)| *k == tag)
            .map(|(_, v)| v.clone())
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
        let info = match self.known_voices(&token) {
            Some(v) => v,
            None => self.refresh_voices(&token).await?,
        };
        info.check(owner, speech)?;
        self.check_current(&token).await?;
        match c.speak(&token, speech, cancel).await {
            Ok(wav) => Ok((wav, token)),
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
        {
            let known = self.inner.bptimer.known.lock();
            known
                .as_ref()
                .ok_or_else(changed)?
                .1
                .check(&r.owner, &speech)?;
        }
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
