//! [`VoiceService`] construction, lifecycle and status reporting. The
//! behaviour is spread over sibling modules by feature (`playback`,
//! `phrases`, `generation`, `model_lifecycle`); this file owns the shared
//! state and the pieces that don't belong to any one of them.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::UNIX_EPOCH;

use parking_lot::Mutex;
use tauri::{AppHandle, Manager};
use tokio_util::sync::CancellationToken;

use super::error::{VoiceError, VoiceResult};
use super::generation::recommended_backend;
use super::model_manager::{ModelDownloader, ModelStore};
use super::models::{
    EngineBackend, EngineState, ModelState, VoiceBackendInventory, VoiceBackendStatus,
    VoiceModelSize, VoiceModelStatus, VoiceQueuePolicy, VoiceStatus,
};
use super::now_ms;
use super::operation::{
    EngineProbeCache, ModelValidationCache, VoiceOperationCoordinator, operation_mutates_model,
};
use super::phrases::{reconcile_single_asset_per_phrase, remove_asset_files_best_effort};
use super::player::{PlaybackSink, PlayerHandle};
use super::session::SessionRunner;
use super::{catalog, generator, http_tts, model_manager, models, phrase_name, prompts};

pub(super) struct VoiceServiceInner {
    pub(super) app_handle: AppHandle,
    pub(super) voice_root: PathBuf,
    pub(super) catalog: Mutex<models::VoiceCatalog>,
    /// Missing takes are hidden from status, without deleting their metadata
    /// or making an imported recording eligible for automatic replacement.
    missing_audio: HashSet<String>,
    pub(super) playback_bindings: Mutex<super::playback::PlaybackBindings>,
    pub(super) player: Arc<dyn PlaybackSink>,
    pub(super) http_client: reqwest::Client,
    /// HTTP TTS provider calls; unlike `http_client` it allows plain HTTP to
    /// local/LAN endpoints.
    pub(super) tts_http_client: reqwest::Client,
    pub(super) bptimer: super::bptimer::Client,
    pub(super) session: SessionRunner,
    pub(super) model_downloader: Arc<dyn ModelDownloader>,
    pub(super) model_store: Arc<dyn ModelStore>,
    pub(super) operation: VoiceOperationCoordinator,
    pub(super) model_validation: [Mutex<ModelValidationCache>; 2],
    pub(super) engine_probe_cache: Mutex<EngineProbeCache>,
    pub(super) generation_cancel: Mutex<CancellationToken>,
    pub(super) download_cancel: Mutex<CancellationToken>,
}

#[derive(Clone)]
pub struct VoiceService {
    pub(super) inner: Arc<VoiceServiceInner>,
}

pub(super) fn resolve_sidecar_path(
    app_handle: &AppHandle,
    backend: EngineBackend,
) -> VoiceResult<PathBuf> {
    let backend_name = backend.as_str();
    let file_name = format!("qwen3-tts-sidecar-{backend_name}.exe");
    let override_key = format!(
        "QWEN3_TTS_SIDECAR_{}_PATH",
        backend_name.to_ascii_uppercase()
    );
    if let Ok(override_path) = std::env::var(override_key) {
        let path = PathBuf::from(override_path);
        if path.is_file() {
            return Ok(path);
        }
    }
    #[cfg(debug_assertions)]
    {
        let candidate = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("binaries")
            .join(format!(
                "qwen3-tts-sidecar-{backend_name}-x86_64-pc-windows-msvc.exe"
            ));
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    if let Ok(executable) = std::env::current_exe()
        && let Some(directory) = executable.parent()
    {
        let candidate = directory.join(&file_name);
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    if let Ok(resource_dir) = app_handle.path().resource_dir() {
        let candidate = resource_dir.join(&file_name);
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    Err(VoiceError::not_found(
        "qwen3-tts sidecar",
        format!("{backend_name}:{file_name}"),
    ))
}

pub(super) fn engine_ready(state: &EngineState) -> bool {
    matches!(state, EngineState::Ready { .. })
}

/// Probe files once at startup, outside the catalog lock. Include suspended
/// clips too, since an account refresh may make one active again.
fn missing_audio_ids(
    root: &Path,
    catalog: &models::VoiceCatalog,
    bundled_exists: impl Fn(&str, super::presets::VoicePresetLocale) -> bool,
) -> HashSet<String> {
    catalog
        .assets
        .iter()
        .filter(|asset| match &asset.source {
            models::VoiceAssetSource::BundledPrompt { key, locale, .. } => {
                !bundled_exists(key, *locale)
            }
            _ => !catalog::asset_wav_path(root, &asset.phrase_id, &asset.id).is_file(),
        })
        .map(|asset| asset.id.clone())
        .collect()
}

fn hide_missing_audio(catalog: &mut models::VoiceCatalog, missing: &HashSet<String>) {
    if missing.is_empty() {
        return;
    }
    for phrase in &mut catalog.phrases {
        if phrase
            .active_asset_id
            .as_ref()
            .is_some_and(|id| missing.contains(id))
        {
            phrase.active_asset_id = None;
        }
    }
}

impl VoiceService {
    pub fn new(
        app_handle: AppHandle,
        credentials: Arc<crate::bptimer::Credentials>,
    ) -> VoiceResult<Self> {
        let voice_root = catalog::voice_root_dir(&app_handle)?;
        let mut catalog_data = catalog::load_catalog(&voice_root)?;
        // Upgrades catalogs written before generation started enforcing a
        // single asset per phrase (e.g. from an older build), so leftover
        // unconfirmed takes don't linger forever with no way to clean them
        // up from the UI.
        let mut removed_assets = reconcile_single_asset_per_phrase(&mut catalog_data);
        // Managed phrases are named by their content now; renaming the old
        // ones keeps every binding whose text did not change on its audio.
        let renamed = phrase_name::migrate_to_content_names(&mut catalog_data);
        let prompt_sync = prompts::seed_catalog(&mut catalog_data, now_ms());
        removed_assets.extend(prompt_sync.removed_user_assets);
        if prompt_sync.changed || renamed > 0 || !removed_assets.is_empty() {
            catalog::save_catalog(&voice_root, &catalog_data)?;
            remove_asset_files_best_effort(&voice_root, &removed_assets);
        }
        let missing_audio = missing_audio_ids(&voice_root, &catalog_data, |key, locale| {
            prompts::resolve_prompt_path(&app_handle, key, locale).is_ok()
        });
        let http_client = reqwest::Client::builder()
            .https_only(true)
            .build()
            .map_err(|source| VoiceError::Http {
                context: "build voice HTTP client".to_string(),
                source,
            })?;
        http_tts::clear_previews(&catalog::preview_dir(&voice_root));
        Ok(Self {
            inner: Arc::new(VoiceServiceInner {
                app_handle,
                voice_root,
                catalog: Mutex::new(catalog_data),
                missing_audio,
                playback_bindings: Mutex::default(),
                player: Arc::new(PlayerHandle::spawn()?),
                http_client,
                tts_http_client: http_tts::build_client()?,
                bptimer: super::bptimer::Client::new(
                    credentials,
                    crate::bptimer::Endpoints::from_env(),
                )?,
                session: SessionRunner::default(),
                model_downloader: Arc::new(model_manager::SignedHttpModelDownloader),
                model_store: Arc::new(model_manager::FileModelStore),
                operation: VoiceOperationCoordinator::default(),
                model_validation: Default::default(),
                engine_probe_cache: Mutex::new(EngineProbeCache::default()),
                generation_cancel: Mutex::new(CancellationToken::new()),
                download_cancel: Mutex::new(CancellationToken::new()),
            }),
        })
    }

    pub fn voice_root(&self) -> &Path {
        &self.inner.voice_root
    }

    pub fn apply_runtime_settings(&self, enabled: bool, volume: f32, policy: VoiceQueuePolicy) {
        self.inner
            .player
            .apply_settings(super::player::PlaybackSettings {
                enabled,
                volume,
                policy,
            });
    }

    /// Persists `updated` to disk, then swaps it in as the in-memory
    /// catalog. The disk write happens *before* the lock is taken, so
    /// `catalog`'s mutex is never held across file IO: callers on the live
    /// event loop's hot path (`enqueue_cue`) can then never end up blocked
    /// behind a slow catalog save from an unrelated settings-page action.
    /// All catalog-mutating operations are already serialized by
    /// `VoiceOperationCoordinator`, so this can't lose a concurrent update.
    pub(super) fn commit_catalog(&self, updated: models::VoiceCatalog) -> VoiceResult<()> {
        catalog::save_catalog(&self.inner.voice_root, &updated)?;
        *self.inner.catalog.lock() = updated;
        Ok(())
    }

    pub fn shutdown(&self) {
        self.cancel_generation();
        self.inner.session.shutdown();
        self.cancel_model_download();
        self.inner.player.stop_all();
        self.inner.player.shutdown();
    }

    pub(super) fn probe_backend_state(&self, backend: EngineBackend, path: &Path) -> EngineState {
        match generator::probe_sidecar(path) {
            Ok(probe)
                if probe.variant == backend.as_str()
                    && probe.compiled_backends.contains(&backend)
                    && probe.devices.iter().any(|device| device.backend == backend) =>
            {
                EngineState::Ready { probe }
            }
            Ok(probe) => EngineState::Incompatible {
                reason: format!(
                    "{} sidecar does not expose an initialized {} device (variant={})",
                    backend.as_str(),
                    backend.as_str(),
                    probe.variant
                ),
            },
            Err(VoiceError::Incompatible(reason)) => EngineState::Incompatible { reason },
            Err(error) => EngineState::Error {
                message: error.to_string(),
            },
        }
    }

    /// Resolves one backend's readiness, consulting (and refreshing) the
    /// probe cache unless `force` is set. Probing spawns the sidecar
    /// executable with `--probe` and can take up to a few seconds (see the
    /// probe timeout in `generator.rs`), so callers on the page-load /
    /// generation-start hot paths should prefer `force = false`.
    pub(super) fn backend_status(&self, backend: EngineBackend, force: bool) -> VoiceBackendStatus {
        let engine = match resolve_sidecar_path(&self.inner.app_handle, backend) {
            Ok(path) => match std::fs::metadata(&path) {
                Ok(metadata) => {
                    let modified_nanos = metadata
                        .modified()
                        .ok()
                        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
                        .map_or(0, |duration| duration.as_nanos());
                    let size_bytes = metadata.len();
                    let cached = (!force)
                        .then(|| {
                            self.inner.engine_probe_cache.lock().lookup(
                                backend,
                                &path,
                                modified_nanos,
                                size_bytes,
                            )
                        })
                        .flatten();
                    match cached {
                        Some(state) => state,
                        None => {
                            let state = self.probe_backend_state(backend, &path);
                            self.inner.engine_probe_cache.lock().store(
                                backend,
                                path,
                                modified_nanos,
                                size_bytes,
                                state.clone(),
                            );
                            state
                        }
                    }
                }
                Err(_) => self.probe_backend_state(backend, &path),
            },
            Err(VoiceError::NotFound { .. }) => EngineState::Missing,
            Err(VoiceError::Incompatible(reason)) => EngineState::Incompatible { reason },
            Err(error) => EngineState::Error {
                message: error.to_string(),
            },
        };
        VoiceBackendStatus {
            backend,
            engine,
            component_version: None,
            update_available: false,
        }
    }

    /// Probes both backends. Runs the CPU and Vulkan `--probe` sidecar
    /// processes concurrently (each can take up to a few seconds) instead of
    /// sequentially, since they are independent and the caller usually
    /// wants both results at once.
    pub(super) fn backend_inventory(&self, force: bool) -> VoiceBackendInventory {
        let cpu_service = self.clone();
        let cpu_handle =
            std::thread::spawn(move || cpu_service.backend_status(EngineBackend::Cpu, force));
        let vulkan = self.backend_status(EngineBackend::Vulkan, force);
        let cpu = cpu_handle.join().unwrap_or_else(|_| VoiceBackendStatus {
            backend: EngineBackend::Cpu,
            engine: EngineState::Error {
                message: "cpu backend probe thread panicked".to_string(),
            },
            component_version: None,
            update_available: false,
        });
        let mut inventory = VoiceBackendInventory {
            cpu,
            vulkan,
            recommended: EngineBackend::Cpu,
        };
        inventory.recommended = recommended_backend(&inventory);
        inventory
    }

    pub async fn status(&self, force_refresh: bool) -> VoiceStatus {
        let mut catalog = self.accessible_catalog();
        hide_missing_audio(&mut catalog, &self.inner.missing_audio);
        let operation = self.inner.operation.state();
        let generation = operation.generation_state();
        let selected_model = catalog.selected_model;
        let installed = catalog.installed_models.clone();
        let inventory_service = self.clone();
        let service = self.clone();
        let skip_model_files = operation_mutates_model(&operation);

        let engine_task = tauri::async_runtime::spawn_blocking(move || {
            inventory_service.backend_inventory(force_refresh)
        });
        let model_task = tauri::async_runtime::spawn_blocking(move || {
            VoiceModelSize::ALL
                .into_iter()
                .map(|size| {
                    let entry = installed.iter().find(|entry| entry.size == size);
                    let (state, hash) = match entry {
                        None => (ModelState::NotInstalled, None),
                        Some(entry) if skip_model_files => {
                            let state = service.inner.model_validation[size as usize]
                                .lock()
                                .state
                                .clone();
                            (state, entry.sha256.clone())
                        }
                        Some(entry) => {
                            let (state, validated) = service.validate_model_cached(entry, false);
                            let hash = validated.and_then(|snapshot| {
                                snapshot.receipt.primary_model_sha256().map(str::to_owned)
                            });
                            (state, hash)
                        }
                    };
                    let row = VoiceModelStatus {
                        size,
                        state,
                        download_available: model_manager::download_available(size),
                    };
                    (row, hash)
                })
                .collect::<Vec<_>>()
        });
        let voice_root = self.inner.voice_root.clone();
        let mut profiles = std::mem::take(&mut catalog.profiles);
        let profile_task = tauri::async_runtime::spawn_blocking(move || {
            super::profile_cache::annotate(&voice_root, &mut profiles);
            profiles
        });
        let (engine, rows, profiles) = tokio::join!(engine_task, model_task, profile_task);
        catalog.profiles = profiles.unwrap_or_else(|_| self.accessible_catalog().profiles);
        let rows = rows.unwrap_or_else(|error| {
            VoiceModelSize::ALL
                .into_iter()
                .map(|size| {
                    (
                        VoiceModelStatus {
                            size,
                            state: ModelState::Corrupt {
                                version: "unknown".into(),
                                reason: format!("model verification task failed: {error}"),
                            },
                            download_available: model_manager::download_available(size),
                        },
                        None,
                    )
                })
                .collect()
        });
        let mut models = Vec::with_capacity(rows.len());
        for (row, hash) in rows {
            if matches!(row.state, ModelState::Ready { .. })
                && let Some(entry) = catalog
                    .installed_models
                    .iter_mut()
                    .find(|entry| entry.size == row.size)
            {
                entry.sha256 = hash;
            }
            models.push(row);
        }
        catalog.refresh_selected_model();
        let model = models[selected_model as usize].state.clone();
        let backends = engine.unwrap_or_default();
        let engine = match backends.recommended {
            EngineBackend::Cpu => backends.cpu.engine.clone(),
            EngineBackend::Vulkan => backends.vulkan.engine.clone(),
        };
        VoiceStatus {
            catalog,
            operation,
            generation,
            engine,
            backends,
            model,
            models,
            selected_model,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::voice::test_support::{asset_stub, phrase_stub};

    #[test]
    fn startup_masks_missing_wavs_without_losing_the_import_or_other_languages() {
        let root = tempfile::tempdir().unwrap();
        let mut data = models::VoiceCatalog::default();
        prompts::seed_catalog(&mut data, 0);
        data.phrases.push(phrase_stub("recording", Some("missing")));
        data.phrases.push(phrase_stub("spoken", Some("existing")));
        let mut imported = asset_stub("missing", "recording", 0);
        imported.source = models::VoiceAssetSource::Imported {
            original_file_name: "voice.wav".into(),
            sha256: "a".repeat(64),
        };
        data.assets
            .extend([imported, asset_stub("existing", "spoken", 0)]);
        let path = catalog::asset_wav_path(root.path(), "spoken", "existing");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, b"present").unwrap();

        let missing = missing_audio_ids(root.path(), &data, |_, _| true);
        assert_eq!(missing, HashSet::from(["missing".to_owned()]));
        let mut status = data.clone();
        hide_missing_audio(&mut status, &missing);
        assert_eq!(status.assets.len(), data.assets.len());
        assert!(data.phrases.iter().all(|p| p.active_asset_id.is_some()));
        assert!(
            status
                .phrases
                .iter()
                .all(|p| p.active_asset_id.is_none() == (p.id == "recording"))
        );
    }
}
