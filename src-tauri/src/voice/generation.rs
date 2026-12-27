//! TTS generation pipeline: request types, backend selection, source
//! resolution (clone / preset) and the blocking sidecar run.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use log::warn;
use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;

use super::error::{VoiceError, VoiceResult};
use super::generator::GenerationOutcome;
use super::models::{
    EngineBackend, SIDECAR_PROTOCOL_VERSION, SidecarItem, SidecarJob, SidecarSourceSpec,
    VoiceAssetMeta, VoiceAssetSource, VoiceBackendInventory, VoiceGenerationBackend,
    VoiceGenerationProgress, VoiceOperationState, VoicePhraseMeta, VoiceProfileMeta,
};
use super::phrases::{phrase_has_imported_audio, remove_asset_files_best_effort, validate_label};
use super::service::{VoiceService, engine_ready, resolve_sidecar_path};
use super::session::SessionKey;
use super::types::{ModelVersion, PhraseId, ProfileId};
use super::{audio, catalog, loudness, model_manager, models, presets, profile_cache};
use super::{new_id, now_ms};

pub struct ProfileSelectionNew {
    pub name: String,
    pub reference_wav_path: String,
    pub keep_reference: bool,
}

pub enum ProfileSelection {
    New(ProfileSelectionNew),
    Existing {
        profile_id: ProfileId,
    },
    Refresh {
        profile_id: ProfileId,
        reference_wav_path: String,
        keep_reference: bool,
    },
}

pub enum VoiceSourceSelection {
    Clone(ProfileSelection),
    /// Auto-selects the bundled reference voice for a UI locale (see
    /// `voice::presets`), extracting-and-caching a clone profile from it
    /// on first use.
    Preset(presets::VoicePresetLocale),
}

pub struct GenerateItemRequest {
    pub phrase_id: PhraseId,
}

pub struct GenerateRequest {
    pub source: VoiceSourceSelection,
    pub expected_model_sha256: Option<String>,
    pub items: Vec<GenerateItemRequest>,
    pub backend_preference: VoiceGenerationBackend,
}

#[derive(Debug, Clone, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct GenerationSummary {
    pub completed: u32,
    pub failed: u32,
    pub profile_id: Option<String>,
    pub asset_ids: Vec<String>,
}

/// Metadata needed to persist a brand-new clone profile once the sidecar
/// confirms extraction. Kept separate from `VoiceSourceSelection` so every
/// source variant that can mint a new profile (manual upload, preset)
/// populates it the same way, instead of the commit step re-matching on
/// `request.source`.
struct PendingProfile {
    embedding_id: Option<String>,
    embedding_path: PathBuf,
    reference_copy: PathBuf,
    name: String,
    keep_reference: bool,
    preset: Option<presets::VoicePresetTag>,
}

struct ResolvedGenerationSource {
    profile_id: String,
    source_spec: SidecarSourceSpec,
    pending_profile: Option<PendingProfile>,
}

#[derive(Debug, Default)]
pub(super) struct GenerationArtifactsGuard {
    job_file: Option<PathBuf>,
    output_files: Vec<PathBuf>,
    profile_directory: Option<PathBuf>,
    committed: bool,
}

impl GenerationArtifactsGuard {
    fn track_job_file(&mut self, path: PathBuf) {
        self.job_file = Some(path);
    }

    pub(super) fn track_output_files(&mut self, paths: impl IntoIterator<Item = PathBuf>) {
        self.output_files.extend(paths);
    }

    fn track_profile_directory(&mut self, path: PathBuf) {
        self.profile_directory = Some(path);
    }

    /// Even after a successful catalog commit a killed process may have
    /// written a WAV (or .tmp) before acknowledging that item on stdout.
    fn commit_local_outputs(&mut self, unreported: Vec<PathBuf>) {
        self.output_files = unreported;
        self.profile_directory = None;
    }

    pub(super) fn commit(&mut self) {
        self.committed = true;
    }
}

impl Drop for GenerationArtifactsGuard {
    fn drop(&mut self) {
        if let Some(path) = &self.job_file {
            remove_file_if_present(path, "generation job");
        }
        if self.committed {
            return;
        }
        for path in &self.output_files {
            remove_file_if_present(path, "uncommitted generated audio");
            remove_file_if_present(&loudness::staging_path(path), "temporary generated audio");
            if let Some(parent) = path.parent()
                && let Err(error) = std::fs::remove_dir(parent)
                && error.kind() != std::io::ErrorKind::NotFound
                && error.kind() != std::io::ErrorKind::DirectoryNotEmpty
            {
                warn!(target: "app::voice", "failed to remove empty asset directory {}: {error}", parent.display());
            }
        }
        if let Some(path) = &self.profile_directory
            && let Err(error) = std::fs::remove_dir_all(path)
            && error.kind() != std::io::ErrorKind::NotFound
        {
            warn!(target: "app::voice", "failed to remove uncommitted profile directory {}: {error}", path.display());
        }
    }
}

pub(super) fn remove_file_if_present(path: &Path, description: &str) {
    if let Err(error) = std::fs::remove_file(path)
        && error.kind() != std::io::ErrorKind::NotFound
    {
        warn!(target: "app::voice", "failed to remove {description} {}: {error}", path.display());
    }
}

struct LocalTake<'a> {
    id: String,
    phrase: &'a VoicePhraseMeta,
    wav: audio::WavInfo,
}

/// The session has already reconciled the raw counts and paths. Keep
/// unsuccessful or unacknowledged IDs in pending for the artifact guard.
fn prepare_local_takes<'a>(
    outcome: &GenerationOutcome,
    pending: &mut HashMap<String, (&'a VoicePhraseMeta, PathBuf)>,
    cancel: &CancellationToken,
    mut emit: impl FnMut(VoiceGenerationProgress),
) -> VoiceResult<Vec<LocalTake<'a>>> {
    let mut takes = Vec::with_capacity(outcome.completed as usize);
    for item in outcome.item_results.iter().filter(|item| item.ok) {
        if cancel.is_cancelled() {
            return Err(VoiceError::Cancelled("voice generation cancelled".into()));
        }
        let &(phrase, ref path) = pending.get(&item.id).ok_or_else(|| {
            VoiceError::Security(format!("unexpected generated item {}", item.id))
        })?;
        match loudness::normalize_local(path) {
            Ok(wav) => {
                pending.remove(&item.id);
                takes.push(LocalTake {
                    id: item.id.clone(),
                    phrase,
                    wav,
                });
            }
            Err(error) => emit(VoiceGenerationProgress::Item {
                id: item.id.clone(),
                status: "error".into(),
                error: Some(error.to_string()),
            }),
        }
    }
    Ok(takes)
}

pub(super) fn generation_fingerprint(
    phrase: &VoicePhraseMeta,
    model_sha256: &str,
    profile_id: Option<&str>,
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(phrase.text.as_bytes());
    hasher.update([0]);
    hasher.update(phrase.language.sidecar_id().to_le_bytes());
    hasher.update(model_sha256.as_bytes());
    hasher.update(profile_id.unwrap_or_default().as_bytes());
    hex::encode(hasher.finalize())
}

/// Rejects the batch up front when any phrase plays imported audio, so a
/// mixed batch fails before a single item is synthesized.
pub(super) fn ensure_generatable(
    catalog: &models::VoiceCatalog,
    items: &[GenerateItemRequest],
) -> VoiceResult<()> {
    match items
        .iter()
        .find(|item| phrase_has_imported_audio(catalog, item.phrase_id.as_str()))
    {
        Some(item) => Err(VoiceError::validation(
            "phraseIds",
            format!(
                "phrase {} uses imported audio and cannot be generated",
                item.phrase_id
            ),
        )),
        None => Ok(()),
    }
}

/// A phrase keeps at most one asset: each freshly generated take becomes
/// active immediately and replaces whatever used to be there, so users never
/// need to confirm a take or clean up old versions by hand. Returns the
/// replaced `(phrase_id, asset_id)` pairs, whose files the caller removes
/// once the catalog is committed.
pub(super) fn apply_generated_assets(
    catalog: &mut models::VoiceCatalog,
    generated: Vec<VoiceAssetMeta>,
) -> Vec<(String, String)> {
    let mut replaced = Vec::new();
    for asset in generated {
        replaced.extend(
            catalog
                .assets
                .iter()
                .filter(|existing| existing.phrase_id == asset.phrase_id)
                .map(|existing| (existing.phrase_id.clone(), existing.id.clone())),
        );
        catalog
            .assets
            .retain(|existing| existing.phrase_id != asset.phrase_id);
        if let Some(phrase) = catalog
            .phrases
            .iter_mut()
            .find(|phrase| phrase.id == asset.phrase_id)
        {
            phrase.active_asset_id = Some(asset.id.clone());
        }
        catalog.assets.push(asset);
    }
    replaced
}

/// Pure catalog lookup backing [`VoiceService::find_matching_preset_profile`],
/// split out so the locale/revision/model matching rules can be unit tested
/// without a real `AppHandle`. A profile only matches when its stored
/// [`presets::VoicePresetTag`] is identical to `tag` (same locale *and* same
/// manifest revision) and it was extracted from the currently installed
/// model.
pub(super) fn find_preset_profile_id_in_catalog<'catalog>(
    catalog: &'catalog models::VoiceCatalog,
    tag: &presets::VoicePresetTag,
    model_version: &str,
    base_model_sha256: &str,
) -> Option<&'catalog str> {
    catalog.profiles.iter().find_map(|profile| {
        (profile.preset.as_ref() == Some(tag)
            && profile.model_version == model_version
            && profile.model_sha256 == base_model_sha256)
            .then_some(profile.id.as_str())
    })
}

pub(super) fn recommended_backend(inventory: &VoiceBackendInventory) -> EngineBackend {
    if engine_ready(&inventory.vulkan.engine) {
        EngineBackend::Vulkan
    } else {
        EngineBackend::Cpu
    }
}

pub(super) fn select_backend(
    preference: VoiceGenerationBackend,
    inventory: &VoiceBackendInventory,
) -> VoiceResult<EngineBackend> {
    let backend = match preference {
        VoiceGenerationBackend::Auto => recommended_backend(inventory),
        VoiceGenerationBackend::Cpu => EngineBackend::Cpu,
        VoiceGenerationBackend::Vulkan => EngineBackend::Vulkan,
    };
    let status = match backend {
        EngineBackend::Cpu => &inventory.cpu,
        EngineBackend::Vulkan => &inventory.vulkan,
    };
    if !engine_ready(&status.engine) {
        return Err(VoiceError::Incompatible(format!(
            "requested voice generation backend is unavailable: {}",
            backend.as_str()
        )));
    }
    Ok(backend)
}

impl VoiceService {
    pub fn cancel_generation(&self) {
        // The reader polls this token even when the child produces no output.
        // Never kill by PID: a delayed cancellation can hit the next batch.
        let current = self.inner.generation_cancel.lock();
        if self.inner.operation.cancel_generation() {
            current.cancel();
        }
    }

    pub fn generate_blocking(&self, request: GenerateRequest) -> VoiceResult<GenerationSummary> {
        let mut current = self.inner.generation_cancel.lock();
        let _guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::Generating { cancelling: false })?;
        let cancel = CancellationToken::new();
        *current = cancel.clone();
        drop(current);
        self.generate_blocking_inner(request, &cancel)
    }

    pub(super) fn generate_blocking_inner(
        &self,
        request: GenerateRequest,
        cancel: &CancellationToken,
    ) -> VoiceResult<GenerationSummary> {
        let started = std::time::Instant::now();
        let mut artifacts = GenerationArtifactsGuard::default();
        if request.items.is_empty() {
            return Err(VoiceError::validation("phraseIds", "must not be empty"));
        }
        // Backend selection already verifies the executable using the probe
        // cache. The batch handshake still checks the actual process.
        let (backend, sidecar_path, probe) =
            self.resolve_generation_backend(request.backend_preference)?;
        let model_version = self
            .inner
            .catalog
            .lock()
            .installed_model_version
            .clone()
            .ok_or_else(|| VoiceError::not_found("installed voice model", "active"))?;
        let model_version = ModelVersion::parse(model_version)?;
        let model_dir = model_manager::model_dir(&self.inner.voice_root, &model_version);
        let (receipt, fingerprint) = self.validated_model_receipt(&model_version)?;
        let transformer = receipt
            .primary_model()
            .ok_or_else(|| VoiceError::Security("base transformer is missing".to_string()))?;
        let model_sha256 = transformer.sha256.as_str();
        if request
            .expected_model_sha256
            .as_deref()
            .is_some_and(|expected| expected != model_sha256)
        {
            return Err(VoiceError::Incompatible(
                "local model changed during generation".into(),
            ));
        }
        let transformer_path = model_dir.join(&transformer.name);
        let tokenizer_path = model_dir.join(model_manager::TOKENIZER_FILE);

        let ResolvedGenerationSource {
            profile_id,
            source_spec,
            pending_profile,
        } = match &request.source {
            VoiceSourceSelection::Clone(ProfileSelection::Existing { profile_id }) => {
                self.resolve_existing_clone_source(&mut artifacts, profile_id, model_sha256, None)?
            }
            VoiceSourceSelection::Clone(ProfileSelection::Refresh {
                profile_id,
                reference_wav_path,
                keep_reference,
            }) => self.resolve_existing_clone_source(
                &mut artifacts,
                profile_id,
                model_sha256,
                Some((Path::new(reference_wav_path), *keep_reference)),
            )?,
            VoiceSourceSelection::Clone(ProfileSelection::New(specification)) => {
                validate_label("profile.name", &specification.name, 120)?;
                self.prepare_new_clone_source(
                    &mut artifacts,
                    Path::new(&specification.reference_wav_path),
                    specification.name.clone(),
                    specification.keep_reference,
                    None,
                )?
            }
            VoiceSourceSelection::Preset(locale) => {
                let tag = presets::current_tag(*locale);
                let existing_profile_id =
                    self.find_matching_preset_profile(&tag, &model_version, model_sha256);
                if let Some(profile_id) = existing_profile_id {
                    self.resolve_existing_clone_source(
                        &mut artifacts,
                        &profile_id,
                        model_sha256,
                        None,
                    )?
                } else {
                    let reference_wav_path =
                        presets::resolve_audio_path(&self.inner.app_handle, *locale)?;
                    let display_name = presets::display_name(*locale);
                    validate_label("profile.name", &display_name, 120)?;
                    self.prepare_new_clone_source(
                        &mut artifacts,
                        &reference_wav_path,
                        display_name,
                        false,
                        Some(tag),
                    )?
                }
            }
        };

        let catalog_snapshot = self.inner.catalog.lock().clone();
        ensure_generatable(&catalog_snapshot, &request.items)?;
        let fingerprint_source = format!("clone:{profile_id}");
        let mut sidecar_items = Vec::with_capacity(request.items.len());
        let mut pending_items = HashMap::with_capacity(request.items.len());
        for item in &request.items {
            let phrase = catalog_snapshot
                .phrases
                .iter()
                .find(|phrase| phrase.id == item.phrase_id.as_str())
                .ok_or_else(|| VoiceError::not_found("voice phrase", item.phrase_id.to_string()))?;
            let asset_id = new_id("asset");
            let output_dir = catalog::phrase_asset_dir(&self.inner.voice_root, &phrase.id);
            std::fs::create_dir_all(&output_dir)
                .map_err(|error| VoiceError::io_at("create", &output_dir, error))?;
            let output_path =
                catalog::asset_wav_path(&self.inner.voice_root, &phrase.id, &asset_id);
            sidecar_items.push(SidecarItem {
                id: asset_id.clone(),
                text: phrase.text.clone(),
                language_id: phrase.language.sidecar_id(),
                output_path: output_path.display().to_string(),
            });
            pending_items.insert(asset_id, (phrase, output_path));
        }
        let job = SidecarJob {
            protocol_version: SIDECAR_PROTOCOL_VERSION,
            transformer_path: transformer_path.display().to_string(),
            tokenizer_path: tokenizer_path.display().to_string(),
            source: source_spec,
            items: sidecar_items,
        };
        let job_file_path =
            self.inner
                .voice_root
                .join(format!("job_{}_{}.json", std::process::id(), now_ms()));
        artifacts.track_job_file(job_file_path.clone());
        artifacts.track_output_files(pending_items.values().map(|(_, path)| path.clone()));
        let key = SessionKey::new(
            sidecar_path,
            backend,
            &probe,
            &job,
            model_sha256,
            fingerprint,
        )?;
        let mut first_wav = None;
        let emit = |progress| super::generator::emit_progress(&self.inner.app_handle, progress);
        let outcome = self
            .inner
            .session
            .run(key, &job, &job_file_path, cancel, |progress| {
                if matches!(&progress, VoiceGenerationProgress::Item {status, ..} if status == "ok")
                {
                    first_wav.get_or_insert_with(|| started.elapsed().as_millis());
                    // Confirm each success once, only after the catalog write.
                    return;
                }
                emit(progress)
            })?;
        let batch_ms = started.elapsed().as_millis();

        if pending_profile.is_some() && outcome.profile_meta.is_none() {
            return Err(VoiceError::Process(
                "sidecar completed without returning new profile metadata".to_string(),
            ));
        }

        let loudness_started = std::time::Instant::now();
        let takes = prepare_local_takes(&outcome, &mut pending_items, cancel, emit)
            .inspect_err(|_| self.inner.session.release())?;
        let loudness_ms = loudness_started.elapsed().as_millis();
        let completed = takes.len() as u32;
        // Includes jobs lost on a disconnect as well as processing failures.
        let failed = outcome.failed + (outcome.completed - completed);
        let generated: Vec<_> = takes
            .into_iter()
            .map(|LocalTake { id, phrase, wav }| VoiceAssetMeta {
                id,
                phrase_id: phrase.id.clone(),
                source: VoiceAssetSource::CloneProfile {
                    profile_id: profile_id.clone(),
                },
                synthesis_language: Some(phrase.language),
                model_version: model_version.as_str().to_owned(),
                params_fingerprint: generation_fingerprint(
                    phrase,
                    model_sha256,
                    Some(&fingerprint_source),
                ),
                created_at_ms: now_ms(),
                duration_sec: wav.duration_sec,
                sample_rate: wav.sample_rate as i32,
                stale: false,
            })
            .collect();

        let unreported = pending_items.into_values().map(|(_, path)| path).collect();
        let mut catalog = catalog_snapshot;
        let mut replaced_embedding = None;
        if let (Some(pending), Some(meta)) = (pending_profile, outcome.profile_meta) {
            let expected = match catalog.selected_model {
                models::VoiceModelSize::Base06b => 1024,
                models::VoiceModelSize::Base17b => 2048,
            };
            if meta.model_sha256 != model_sha256
                || meta.embedding_dim != expected
                || !profile_cache::valid(
                    &pending.embedding_path,
                    model_sha256,
                    &meta.ref_audio_sha256,
                    expected,
                )
                || !model_manager::verify_sha256(&pending.reference_copy, &meta.ref_audio_sha256)?
            {
                return Err(VoiceError::Incompatible(
                    "sidecar profile does not match the model or reference recording".to_string(),
                ));
            }
            if !pending.keep_reference {
                remove_file_if_present(&pending.reference_copy, "reference WAV");
            }
            if let Some(id) = pending.embedding_id {
                let profile = catalog
                    .profiles
                    .iter_mut()
                    .find(|p| p.id == profile_id)
                    .ok_or_else(|| VoiceError::not_found("voice profile", &profile_id))?;
                let entry = models::ProfileEmbedding {
                    id,
                    ref_audio_sha256: meta.ref_audio_sha256,
                    embedding_dim: meta.embedding_dim,
                };
                if let Some(old) = profile.embeddings.insert(meta.model_sha256, entry) {
                    replaced_embedding = Some(
                        catalog::profile_dir(&self.inner.voice_root, &profile_id)
                            .join(format!("{}.q3sp", ProfileId::parse(old.id)?)),
                    );
                }
                profile.ref_audio_retained = pending.keep_reference;
            } else {
                catalog.profiles.push(VoiceProfileMeta {
                    id: profile_id.clone(),
                    name: pending.name,
                    created_at_ms: now_ms(),
                    model_version: model_version.as_str().to_string(),
                    embedding_dim: meta.embedding_dim,
                    model_sha256: meta.model_sha256,
                    ref_audio_sha256: meta.ref_audio_sha256,
                    ref_audio_retained: pending.keep_reference,
                    preset: pending.preset,
                    ..Default::default()
                });
            }
        }
        let committed_asset_ids: Vec<_> = generated.iter().map(|asset| asset.id.clone()).collect();
        let replaced_assets = apply_generated_assets(&mut catalog, generated);
        if cancel.is_cancelled() {
            self.inner.session.release();
            return Err(VoiceError::Cancelled("voice generation cancelled".into()));
        }
        self.commit_catalog(catalog)?;
        log::debug!(target: "app::voice",
            "TTS backend={} completed={} failed={} first_wav_ms={:?} batch_ms={} loudness_ms={} committed_ms={}",
            backend.as_str(), completed, failed, first_wav, batch_ms, loudness_ms,
            started.elapsed().as_millis());
        artifacts.commit_local_outputs(unreported);
        if let Some(path) = replaced_embedding {
            remove_file_if_present(&path, "obsolete speaker embedding");
        }
        for id in &committed_asset_ids {
            emit(VoiceGenerationProgress::Item {
                id: id.clone(),
                status: "ok".into(),
                error: None,
            });
        }
        emit(VoiceGenerationProgress::Finished { completed, failed });
        remove_asset_files_best_effort(&self.inner.voice_root, &replaced_assets);
        Ok(GenerationSummary {
            completed,
            failed,
            profile_id: Some(profile_id),
            asset_ids: committed_asset_ids,
        })
    }

    /// A profile directory can contain existing recordings and vectors.
    /// Track only newly created files when adding another model to a voice.
    fn resolve_existing_clone_source(
        &self,
        artifacts: &mut GenerationArtifactsGuard,
        profile_id: &ProfileId,
        model_sha256: &str,
        supplied: Option<(&Path, bool)>,
    ) -> VoiceResult<ResolvedGenerationSource> {
        let profile = self
            .inner
            .catalog
            .lock()
            .profiles
            .iter()
            .find(|p| p.id == profile_id.as_str())
            .cloned()
            .ok_or_else(|| VoiceError::not_found("voice profile", profile_id.to_string()))?;
        let root = &self.inner.voice_root;
        if let Some(path) = profile_cache::embedding(root, &profile, model_sha256) {
            return Ok(ResolvedGenerationSource {
                profile_id: profile.id,
                source_spec: SidecarSourceSpec::ProfileExisting {
                    existing_q3sp_path: path.display().to_string(),
                },
                pending_profile: None,
            });
        }

        let directory = catalog::profile_dir(root, &profile.id);
        std::fs::create_dir_all(&directory)
            .map_err(|e| VoiceError::io_at("create", &directory, e))?;
        let reference = directory.join("reference.wav");
        let embedding_id = new_id("embedding");
        let output = directory.join(format!("{embedding_id}.q3sp"));
        let (reference_copy, keep_reference) = if let Some(tag) = &profile.preset {
            if presets::current_tag(tag.locale) != *tag {
                return Err(VoiceError::Incompatible("preset revision changed".into()));
            }
            let audio_path = presets::resolve_audio_path(&self.inner.app_handle, tag.locale)?;
            let copy = directory.join(format!("{embedding_id}.wav"));
            artifacts.track_output_files([copy.clone()]);
            audio::validate_and_copy_reference_wav(&audio_path, &copy)?;
            (copy, false)
        } else if profile.ref_audio_retained && reference.is_file() {
            (reference, true)
        } else if let Some((path, keep)) = supplied {
            let copy = if keep {
                reference
            } else {
                directory.join(format!("{embedding_id}.wav"))
            };
            if copy.exists() {
                return Err(VoiceError::Incompatible(
                    "reference file already exists".into(),
                ));
            }
            artifacts.track_output_files([copy.clone()]);
            audio::validate_and_copy_reference_wav(path, &copy)?;
            (copy, keep)
        } else {
            return Err(VoiceError::validation(
                "referenceWavPath",
                "reference WAV required for this model",
            ));
        };
        artifacts.track_output_files([output.clone()]);
        Ok(ResolvedGenerationSource {
            profile_id: profile.id,
            source_spec: SidecarSourceSpec::ProfileNew {
                reference_wav_path: reference_copy.display().to_string(),
                save_q3sp_path: output.display().to_string(),
            },
            pending_profile: Some(PendingProfile {
                embedding_id: Some(embedding_id),
                embedding_path: output,
                reference_copy,
                name: profile.name,
                keep_reference,
                preset: profile.preset,
            }),
        })
    }

    /// Resolves a source spec that extracts a brand-new clone profile from
    /// `reference_wav_path`, shared by manual "clone from this WAV"
    /// requests and by preset generation the first time (or after the
    /// bundled reference audio moves to a new revision).
    fn prepare_new_clone_source(
        &self,
        artifacts: &mut GenerationArtifactsGuard,
        reference_wav_path: &Path,
        profile_name: String,
        keep_reference: bool,
        preset: Option<presets::VoicePresetTag>,
    ) -> VoiceResult<ResolvedGenerationSource> {
        let profile_id = new_id("profile");
        let destination = catalog::profile_dir(&self.inner.voice_root, &profile_id);
        std::fs::create_dir_all(catalog::profiles_dir(&self.inner.voice_root))
            .map_err(|error| VoiceError::io("create voice profiles directory", error))?;
        std::fs::create_dir(&destination)
            .map_err(|error| VoiceError::io_at("create", &destination, error))?;
        artifacts.track_profile_directory(destination.clone());
        let reference_copy = destination.join("reference.wav");
        audio::validate_and_copy_reference_wav(reference_wav_path, &reference_copy)?;
        Ok(ResolvedGenerationSource {
            profile_id,
            source_spec: SidecarSourceSpec::ProfileNew {
                reference_wav_path: reference_copy.display().to_string(),
                save_q3sp_path: destination.join("speaker.q3sp").display().to_string(),
            },
            pending_profile: Some(PendingProfile {
                embedding_id: None,
                embedding_path: destination.join("speaker.q3sp"),
                reference_copy,
                name: profile_name,
                keep_reference,
                preset,
            }),
        })
    }

    /// Keep a preset identity across models within a bundled revision.
    pub(super) fn find_matching_preset_profile(
        &self,
        tag: &presets::VoicePresetTag,
        model_version: &ModelVersion,
        base_model_sha256: &str,
    ) -> Option<ProfileId> {
        let catalog = self.inner.catalog.lock();
        let id = find_preset_profile_id_in_catalog(
            &catalog,
            tag,
            model_version.as_str(),
            base_model_sha256,
        )
        .or_else(|| {
            catalog
                .profiles
                .iter()
                .find(|p| p.preset.as_ref() == Some(tag))
                .map(|p| p.id.as_str())
        })?;
        ProfileId::parse(id.to_string()).ok()
    }

    pub(super) fn resolve_generation_backend(
        &self,
        preference: VoiceGenerationBackend,
    ) -> VoiceResult<(EngineBackend, PathBuf, models::EngineProbe)> {
        let inventory = self.backend_inventory(false);
        let backend = select_backend(preference, &inventory)?;
        let path = resolve_sidecar_path(&self.inner.app_handle, backend)?;
        let engine = match backend {
            EngineBackend::Cpu => inventory.cpu.engine,
            EngineBackend::Vulkan => inventory.vulkan.engine,
        };
        let models::EngineState::Ready { probe } = engine else {
            return Err(VoiceError::Incompatible(
                "selected sidecar not ready".into(),
            ));
        };
        Ok((backend, path, probe))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::voice::models::{EngineState, VoiceBackendStatus, VoiceLanguage};

    fn preset_profile_stub(
        id: &str,
        preset: Option<presets::VoicePresetTag>,
        model_version: &str,
        model_sha256: &str,
    ) -> VoiceProfileMeta {
        VoiceProfileMeta {
            id: id.to_string(),
            model_version: model_version.to_string(),
            model_sha256: model_sha256.to_string(),
            preset,
            ..VoiceProfileMeta::default()
        }
    }

    #[test]
    fn preset_lookup_matches_on_locale_revision_and_installed_model() {
        let tag = presets::VoicePresetTag {
            locale: presets::VoicePresetLocale::ZhCn,
            revision: 1,
        };
        let mut catalog = models::VoiceCatalog::default();
        catalog.profiles = vec![preset_profile_stub(
            "preset-zh",
            Some(tag.clone()),
            "model-v1",
            "sha-current",
        )];

        let found = find_preset_profile_id_in_catalog(&catalog, &tag, "model-v1", "sha-current");

        assert_eq!(found, Some("preset-zh"));
    }

    #[test]
    fn preset_lookup_ignores_a_stale_manifest_revision() {
        let current_tag = presets::VoicePresetTag {
            locale: presets::VoicePresetLocale::EnUs,
            revision: 2,
        };
        let stored_tag = presets::VoicePresetTag {
            locale: presets::VoicePresetLocale::EnUs,
            revision: 1,
        };
        let mut catalog = models::VoiceCatalog::default();
        catalog.profiles = vec![preset_profile_stub(
            "preset-en-old",
            Some(stored_tag),
            "model-v1",
            "sha-current",
        )];

        // The bundled reference audio moved on to revision 2: the
        // revision-1 profile must not be reused, so generation re-extracts
        // from the newer audio instead of silently keeping the old voice.
        assert_eq!(
            find_preset_profile_id_in_catalog(&catalog, &current_tag, "model-v1", "sha-current"),
            None
        );
    }

    #[test]
    fn preset_lookup_ignores_a_profile_extracted_for_a_different_model() {
        let tag = presets::VoicePresetTag {
            locale: presets::VoicePresetLocale::JaJp,
            revision: 0,
        };
        let mut catalog = models::VoiceCatalog::default();
        catalog.profiles = vec![preset_profile_stub(
            "preset-ja-old-model",
            Some(tag.clone()),
            "model-v1",
            "sha-old",
        )];

        assert_eq!(
            find_preset_profile_id_in_catalog(&catalog, &tag, "model-v2", "sha-new"),
            None
        );
    }

    #[test]
    fn preset_lookup_ignores_manually_cloned_profiles_and_other_locales() {
        let tag = presets::VoicePresetTag {
            locale: presets::VoicePresetLocale::ZhCn,
            revision: 0,
        };
        let other_locale_tag = presets::VoicePresetTag {
            locale: presets::VoicePresetLocale::JaJp,
            revision: 0,
        };
        let mut catalog = models::VoiceCatalog::default();
        catalog.profiles = vec![
            preset_profile_stub("manual-clone", None, "model-v1", "sha-current"),
            preset_profile_stub(
                "preset-ja",
                Some(other_locale_tag),
                "model-v1",
                "sha-current",
            ),
        ];

        assert_eq!(
            find_preset_profile_id_in_catalog(&catalog, &tag, "model-v1", "sha-current"),
            None
        );
    }

    #[test]
    fn generated_assets_replace_the_phrase_take_and_become_active() {
        use crate::voice::test_support::{asset_stub, phrase_stub};
        let mut catalog = models::VoiceCatalog {
            phrases: vec![
                phrase_stub("phrase_a", Some("old_a")),
                phrase_stub("phrase_b", None),
            ],
            assets: vec![
                VoiceAssetMeta {
                    source: VoiceAssetSource::LegacySynthesized,
                    ..asset_stub("old_a", "phrase_a", 1)
                },
                asset_stub("keep_c", "phrase_c", 1),
            ],
            ..models::VoiceCatalog::default()
        };
        ensure_generatable(
            &catalog,
            &[GenerateItemRequest {
                phrase_id: PhraseId::parse("phrase_a").unwrap(),
            }],
        )
        .unwrap();
        let replaced = apply_generated_assets(
            &mut catalog,
            vec![
                asset_stub("new_a", "phrase_a", 2),
                asset_stub("new_b", "phrase_b", 2),
            ],
        );

        assert_eq!(replaced, [("phrase_a".to_string(), "old_a".to_string())]);
        let ids: Vec<_> = catalog
            .assets
            .iter()
            .map(|asset| asset.id.as_str())
            .collect();
        assert_eq!(ids, ["keep_c", "new_a", "new_b"]);
        let active: Vec<_> = catalog
            .phrases
            .iter()
            .map(|phrase| phrase.active_asset_id.as_deref())
            .collect();
        assert_eq!(active, [Some("new_a"), Some("new_b")]);
    }

    #[test]
    fn postprocessing_failure_replaces_only_the_valid_take() {
        use crate::voice::generator::ItemResult;
        use crate::voice::test_support::{asset_stub, phrase_stub};
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let mut catalog = models::VoiceCatalog {
            phrases: vec![
                phrase_stub("a", Some("old_a")),
                phrase_stub("b", Some("old_b")),
            ],
            assets: vec![asset_stub("old_a", "a", 1), asset_stub("old_b", "b", 1)],
            ..Default::default()
        };
        let mut guard = GenerationArtifactsGuard::default();
        let mut pending = HashMap::new();
        let mut raw = GenerationOutcome::default();
        for phrase in &catalog.phrases {
            let id = format!("new_{}", phrase.id);
            let path = catalog::asset_wav_path(root, &phrase.id, &id);
            let old = catalog::asset_wav_path(
                root,
                &phrase.id,
                phrase.active_asset_id.as_deref().unwrap(),
            );
            crate::voice::import::write_pcm16_wav(&old, &vec![1000; 3840], 24000).unwrap();
            std::fs::copy(&old, &path).unwrap();
            if phrase.id == "b" {
                std::fs::write(&path, b"broken").unwrap();
            }
            guard.track_output_files([path.clone()]);
            pending.insert(id.clone(), (phrase, path.clone()));
            raw.completed += 1;
            raw.item_results.push(ItemResult {
                id,
                ok: true,
                output_path: Some(path.display().to_string()),
                duration_sec: Some(0.16),
                sample_rate: Some(24000),
                error: None,
            });
        }
        let mut errors = Vec::new();
        let takes = prepare_local_takes(&raw, &mut pending, &CancellationToken::new(), |event| {
            errors.push(event)
        })
        .unwrap();
        assert_eq!(takes.len(), 1);
        assert_eq!(takes[0].id, "new_a");
        assert_eq!(takes[0].wav.duration_sec, 0.16);
        assert_eq!(raw.completed, 2);
        assert!(matches!(
            &errors[..],
            [VoiceGenerationProgress::Item { id, status, error: Some(_) }]
                if id == "new_b" && status == "error"
        ));
        let unreported = pending.into_values().map(|(_, path)| path).collect();
        let assets = takes
            .into_iter()
            .map(|take| asset_stub(&take.id, &take.phrase.id, 2))
            .collect();
        let replaced = apply_generated_assets(&mut catalog, assets);
        assert_eq!(replaced, [("a".into(), "old_a".into())]);
        assert_eq!(catalog.phrases[1].active_asset_id.as_deref(), Some("old_b"));
        catalog::save_catalog(root, &catalog).unwrap();
        guard.commit_local_outputs(unreported);
        drop(guard);
        remove_asset_files_best_effort(root, &replaced);
        assert!(catalog::asset_wav_path(root, "a", "new_a").exists());
        assert!(!catalog::asset_wav_path(root, "a", "old_a").exists());
        assert!(catalog::asset_wav_path(root, "b", "old_b").exists());
        assert!(!catalog::asset_wav_path(root, "b", "new_b").exists());
    }

    #[test]
    fn cancellation_or_failed_write_discards_only_uncommitted_generated_files() {
        use crate::voice::generator::ItemResult;
        use crate::voice::test_support::{asset_stub, phrase_stub};
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let old = catalog::asset_wav_path(root, "phrase", "old");
        let new = catalog::asset_wav_path(root, "phrase", "new");
        let catalog = models::VoiceCatalog {
            phrases: vec![phrase_stub("phrase", Some("old"))],
            assets: vec![asset_stub("old", "phrase", 1)],
            ..Default::default()
        };
        catalog::save_catalog(root, &catalog).unwrap();
        crate::voice::import::write_pcm16_wav(&old, &vec![30000; 3840], 24000).unwrap();
        let original = std::fs::read(&old).unwrap();
        let saved = std::fs::read(root.join("catalog.json")).unwrap();
        let raw = GenerationOutcome {
            completed: 1,
            item_results: vec![ItemResult {
                id: "new".into(),
                ok: true,
                output_path: Some(new.display().to_string()),
                duration_sec: Some(0.16),
                sample_rate: Some(24000),
                error: None,
            }],
            ..Default::default()
        };
        let tmp = loudness::staging_path(&new);
        for failure in ["cancel", "staging", "catalog"] {
            std::fs::copy(&old, &new).unwrap();
            let mut guard = GenerationArtifactsGuard::default();
            guard.track_output_files([new.clone()]);
            let mut pending =
                HashMap::from([("new".to_owned(), (&catalog.phrases[0], new.clone()))]);
            let cancel = CancellationToken::new();
            if failure == "cancel" {
                cancel.cancel();
            } else if failure == "staging" {
                std::fs::write(&tmp, b"blocked").unwrap();
            }
            let mut events = vec![];
            let takes =
                prepare_local_takes(&raw, &mut pending, &cancel, |event| events.push(event));
            match failure {
                "cancel" => assert!(matches!(takes, Err(VoiceError::Cancelled(_)))),
                "staging" => {
                    assert!(takes.unwrap().is_empty());
                    assert_eq!(events.len(), 1);
                }
                _ => {
                    assert_eq!(takes.unwrap().len(), 1);
                    assert_ne!(std::fs::read(&new).unwrap(), original);
                    let mut updated = catalog.clone();
                    apply_generated_assets(&mut updated, vec![asset_stub("new", "phrase", 2)]);
                    std::fs::create_dir(
                        root.join(format!("catalog.json.tmp.{}", std::process::id())),
                    )
                    .unwrap();
                    assert!(catalog::save_catalog(root, &updated).is_err());
                }
            }
            drop(guard);
            assert!(!tmp.exists() && !new.exists());
            assert_eq!(std::fs::read(&old).unwrap(), original);
            assert_eq!(std::fs::read(root.join("catalog.json")).unwrap(), saved);
        }
    }

    #[test]
    fn generation_artifacts_are_removed_unless_committed() {
        let directory = tempfile::tempdir().unwrap();
        let job = directory.path().join("job.json");
        let output = directory.path().join("assets").join("asset.wav");
        let output_tmp = PathBuf::from(format!("{}.tmp", output.display()));
        let profile = directory.path().join("profile");
        std::fs::create_dir_all(output.parent().unwrap()).unwrap();
        std::fs::create_dir_all(&profile).unwrap();
        std::fs::write(&job, b"job").unwrap();
        std::fs::write(&output, b"wav").unwrap();
        std::fs::write(&output_tmp, b"partial").unwrap();
        std::fs::write(profile.join("speaker.q3sp"), b"profile").unwrap();

        let mut guard = GenerationArtifactsGuard::default();
        guard.track_job_file(job.clone());
        guard.track_output_files([output.clone()]);
        guard.track_profile_directory(profile.clone());
        drop(guard);

        assert!(!job.exists());
        assert!(!output.exists());
        assert!(!output_tmp.exists());
        assert!(!profile.exists());
    }

    #[test]
    fn partial_commit_discards_unreported_wav_and_temporary_files() {
        let dir = tempfile::tempdir().unwrap();
        let saved = dir.path().join("saved.wav");
        let orphan = dir.path().join("unreported.wav");
        let staging = dir.path().join("unreported.wav.tmp");
        for path in [&saved, &orphan, &staging] {
            std::fs::write(path, b"wav").unwrap();
        }
        let mut guard = GenerationArtifactsGuard::default();
        guard.track_output_files([saved.clone(), orphan.clone()]);
        guard.commit_local_outputs(vec![orphan.clone()]);
        drop(guard);
        assert!(saved.exists());
        assert!(!orphan.exists());
        assert!(!staging.exists());
    }

    #[test]
    fn committed_generation_keeps_outputs_but_removes_job() {
        let directory = tempfile::tempdir().unwrap();
        let job = directory.path().join("job.json");
        let output = directory.path().join("asset.wav");
        let profile = directory.path().join("profile");
        std::fs::create_dir_all(&profile).unwrap();
        std::fs::write(&job, b"job").unwrap();
        std::fs::write(&output, b"wav").unwrap();

        let mut guard = GenerationArtifactsGuard::default();
        guard.track_job_file(job.clone());
        guard.track_output_files([output.clone()]);
        guard.track_profile_directory(profile.clone());
        guard.commit();
        drop(guard);

        assert!(!job.exists());
        assert!(output.exists());
        assert!(profile.exists());
    }

    fn ready_backend(backend: EngineBackend) -> VoiceBackendStatus {
        VoiceBackendStatus {
            backend,
            engine: EngineState::Ready {
                probe: models::EngineProbe {
                    engine: "qwen3-tts-sidecar".into(),
                    protocol_version: SIDECAR_PROTOCOL_VERSION,
                    session_protocol: None,
                    source_commit: "test".into(),
                    build_type: "Debug".into(),
                    variant: backend.as_str().into(),
                    stub: false,
                    compiled_backends: vec![backend],
                    devices: vec![models::EngineDevice {
                        backend,
                        name: backend.as_str().into(),
                        device_type: if backend == EngineBackend::Cpu {
                            models::EngineDeviceType::Cpu
                        } else {
                            models::EngineDeviceType::DiscreteGpu
                        },
                    }],
                    supported_languages: vec![
                        VoiceLanguage::ZhCn,
                        VoiceLanguage::EnUs,
                        VoiceLanguage::JaJp,
                    ],
                },
            },
            component_version: None,
            update_available: false,
        }
    }

    #[test]
    fn automatic_backend_selection_uses_vulkan_then_cpu() {
        let mut inventory = VoiceBackendInventory::default();
        inventory.cpu = ready_backend(EngineBackend::Cpu);
        assert_eq!(
            select_backend(VoiceGenerationBackend::Auto, &inventory).unwrap(),
            EngineBackend::Cpu
        );

        inventory.vulkan = ready_backend(EngineBackend::Vulkan);
        assert_eq!(
            select_backend(VoiceGenerationBackend::Auto, &inventory).unwrap(),
            EngineBackend::Vulkan
        );
    }

    #[test]
    fn unavailable_manual_backend_does_not_fall_back() {
        let mut inventory = VoiceBackendInventory::default();
        inventory.cpu = ready_backend(EngineBackend::Cpu);
        assert!(select_backend(VoiceGenerationBackend::Vulkan, &inventory).is_err());
    }
}
