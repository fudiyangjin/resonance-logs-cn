//! The selected size and the two installed model records are independent.
//! Catalog changes are serialized with generation and release pinned GGUFs.

use std::path::PathBuf;

use tokio_util::sync::CancellationToken;

use super::error::{VoiceError, VoiceResult};
use super::model_manager::{
    self, InstallReceipt, ModelDownloadSource, ModelValidationFingerprint, ModelValidationSnapshot,
};
use super::models::{
    InstalledVoiceModel, ModelState, VoiceCatalog, VoiceModelSize, VoiceOperationState,
};
use super::operation::ModelValidationCacheEntry;
use super::service::VoiceService;
use super::types::ModelVersion;

fn check_destination(
    catalog: &VoiceCatalog,
    size: VoiceModelSize,
    version: &ModelVersion,
) -> VoiceResult<()> {
    if catalog
        .installed_models
        .iter()
        .any(|entry| entry.size != size && entry.version.eq_ignore_ascii_case(version.as_str()))
    {
        return Err(VoiceError::Conflict(
            "another model already owns this installation directory".into(),
        ));
    }
    Ok(())
}

fn remember_install(
    catalog: &mut VoiceCatalog,
    size: VoiceModelSize,
    receipt: &InstallReceipt,
) -> VoiceResult<()> {
    model_manager::check_file_names(size, receipt.files.iter().map(|file| file.name.as_str()))?;
    catalog.installed_models.retain(|entry| entry.size != size);
    catalog.installed_models.push(InstalledVoiceModel {
        size,
        version: receipt.model_version.clone(),
        sha256: receipt.primary_model_sha256().map(str::to_owned),
    });
    catalog.refresh_selected_model();
    Ok(())
}

impl VoiceService {
    pub async fn install_official_model(
        &self,
        size: VoiceModelSize,
        source: ModelDownloadSource,
    ) -> VoiceResult<()> {
        let cancel = CancellationToken::new();
        let _guard = {
            let mut token = self.inner.download_cancel.lock();
            let guard = self
                .inner
                .operation
                .try_begin(VoiceOperationState::InstallingModel { cancelling: false })?;
            *token = cancel.clone();
            guard
        };
        let manifest = self
            .inner
            .model_downloader
            .fetch(size, &self.inner.http_client, &cancel)
            .await?;
        self.prepare_install(size, &manifest.model_version)?;
        let receipt = self
            .inner
            .model_downloader
            .install(
                &self.inner.app_handle,
                &self.inner.http_client,
                &self.inner.voice_root,
                &manifest,
                source,
                &cancel,
            )
            .await?;
        self.commit_install(size, &manifest.model_version, receipt)
    }

    pub fn cancel_model_download(&self) {
        let token = self.inner.download_cancel.lock();
        if self.inner.operation.cancel_model_install() {
            token.cancel();
        }
    }

    pub fn manual_import_model(
        &self,
        size: VoiceModelSize,
        model_version: ModelVersion,
        source_files: Vec<PathBuf>,
    ) -> VoiceResult<()> {
        let _guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::ImportingModel)?;
        self.prepare_install(size, &model_version)?;
        let receipt = self.inner.model_store.import(
            size,
            &self.inner.voice_root,
            &model_version,
            &source_files,
        )?;
        self.commit_install(size, &model_version, receipt)
    }

    fn prepare_install(&self, size: VoiceModelSize, version: &ModelVersion) -> VoiceResult<()> {
        check_destination(&self.inner.catalog.lock(), size, version)?;
        self.inner.session.release();
        self.inner.model_validation[size as usize]
            .lock()
            .invalidate();
        Ok(())
    }

    fn commit_install(
        &self,
        size: VoiceModelSize,
        version: &ModelVersion,
        receipt: InstallReceipt,
    ) -> VoiceResult<()> {
        let dir = model_manager::model_dir(&self.inner.voice_root, version);
        let snapshot = model_manager::inspect_model(&dir, version)?;
        if snapshot.receipt != receipt {
            return Err(VoiceError::Security(
                "installed model receipt changed before commit".into(),
            ));
        }
        let mut catalog = self.inner.catalog.lock().clone();
        remember_install(&mut catalog, size, &receipt)?;
        self.commit_catalog(catalog)?;
        // Both installers hashed every staged file before publishing it.
        // Persist that fact so the next app launch need not rehash both sizes.
        if let Err(error) =
            model_manager::write_persisted_fingerprint_blocking(&dir, &snapshot.fingerprint)
        {
            log::warn!(target: "app::voice", "failed to cache installed model fingerprint: {error}");
        }
        self.inner.model_validation[size as usize]
            .lock()
            .seed_ready(version, snapshot);
        Ok(())
    }

    pub fn select_model(&self, size: VoiceModelSize) -> VoiceResult<()> {
        let _guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::UpdatingCatalog)?;
        let mut catalog = self.inner.catalog.lock().clone();
        if catalog.selected_model == size {
            return Ok(());
        }
        let model = catalog
            .installation(size)
            .ok_or_else(|| VoiceError::not_found("installed voice model", format!("{size:?}")))?;
        let (state, _) = self.validate_model_cached(model, false);
        if !matches!(state, ModelState::Ready { .. }) {
            return Err(VoiceError::Incompatible(format!(
                "cannot select unavailable voice model: {state:?}"
            )));
        }
        self.inner.session.release();
        catalog.selected_model = size;
        catalog.refresh_selected_model();
        self.commit_catalog(catalog)
    }

    pub fn remove_model(&self, size: VoiceModelSize) -> VoiceResult<()> {
        let _guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::RemovingModel)?;
        let mut catalog = self.inner.catalog.lock().clone();
        let Some(model) = catalog.installation(size) else {
            return Ok(());
        };
        let version = ModelVersion::parse(model.version.clone())?;
        check_destination(&catalog, size, &version)?;
        self.inner.session.release();
        self.inner
            .model_store
            .remove(&self.inner.voice_root, &version)?;
        catalog.installed_models.retain(|entry| entry.size != size);
        catalog.refresh_selected_model();
        self.inner.model_validation[size as usize].lock().clear();
        self.commit_catalog(catalog)
    }

    pub fn verify_model(&self, size: VoiceModelSize) -> VoiceResult<ModelState> {
        let _guard = self
            .inner
            .operation
            .try_begin(VoiceOperationState::VerifyingModel)?;
        self.inner.session.release();
        let Some(model) = self.inner.catalog.lock().installation(size).cloned() else {
            return Ok(ModelState::NotInstalled);
        };
        Ok(self.validate_model_cached(&model, true).0)
    }

    pub(super) fn validate_model_cached(
        &self,
        model: &InstalledVoiceModel,
        force: bool,
    ) -> (ModelState, Option<ModelValidationSnapshot>) {
        let mut cache = self.inner.model_validation[model.size as usize].lock();
        let validation = (|| -> VoiceResult<_> {
            let version = ModelVersion::parse(model.version.clone())?;
            let dir = model_manager::model_dir(&self.inner.voice_root, &version);
            if !dir.is_dir() {
                cache.clear();
                return Ok((ModelState::NotInstalled, None));
            }
            let snapshot = model_manager::inspect_model(&dir, &version)?;
            model_manager::check_file_names(
                model.size,
                snapshot.receipt.files.iter().map(|file| file.name.as_str()),
            )?;
            if model
                .sha256
                .as_deref()
                .is_some_and(|hash| snapshot.receipt.primary_model_sha256() != Some(hash))
            {
                return Err(VoiceError::security(
                    "installed transformer does not match the voice catalog",
                ));
            }
            if let Some((state, _)) = cache.lookup(&version, &snapshot.fingerprint, force) {
                return Ok((state, Some(snapshot)));
            }
            let state = match model_manager::verify_model_snapshot_cached(&dir, &snapshot, force) {
                Ok(()) => ModelState::Ready {
                    version: model.version.clone(),
                },
                Err(error) => ModelState::Corrupt {
                    version: model.version.clone(),
                    reason: error.to_string(),
                },
            };
            cache.entry = Some(ModelValidationCacheEntry {
                version: model.version.clone(),
                fingerprint: snapshot.fingerprint.clone(),
                state: state.clone(),
                receipt: snapshot.receipt.clone(),
            });
            cache.state = state.clone();
            Ok((state, Some(snapshot)))
        })();
        validation.unwrap_or_else(|error| {
            cache.invalidate();
            cache.state = ModelState::Corrupt {
                version: model.version.clone(),
                reason: error.to_string(),
            };
            (cache.state.clone(), None)
        })
    }

    pub(super) fn validated_model_receipt(
        &self,
        model_version: &ModelVersion,
    ) -> VoiceResult<(InstallReceipt, ModelValidationFingerprint)> {
        let active = {
            let catalog = self.inner.catalog.lock();
            catalog.installation(catalog.selected_model).cloned()
        }
        .filter(|model| model.version == model_version.as_str())
        .ok_or_else(|| VoiceError::Conflict("selected model changed during generation".into()))?;
        match self.validate_model_cached(&active, false) {
            (ModelState::Ready { .. }, Some(snapshot)) => {
                Ok((snapshot.receipt, snapshot.fingerprint))
            }
            (ModelState::NotInstalled, _) => Err(VoiceError::not_found(
                "installed voice model",
                model_version.to_string(),
            )),
            (ModelState::Corrupt { reason, .. }, _) => Err(VoiceError::Security(reason)),
            (state, _) => Err(VoiceError::Conflict(format!(
                "voice model is unavailable: {state:?}"
            ))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires both local GGUF pairs and 4.5 GB of temporary storage"]
    fn real_models_import_switch_and_remove() {
        let root = tempfile::tempdir().unwrap();
        let native = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("native/qwen3-tts");
        let mut catalog = VoiceCatalog::default();
        for (size, folder, filename, sha) in [
            (
                VoiceModelSize::Base06b,
                "models",
                "qwen3-tts-0.6b-q8_0.gguf",
                "c6ed09d25e6ce06d5804233fcce3f0c62661cc12ab5549bc25edf3d61f0dd4f8",
            ),
            (
                VoiceModelSize::Base17b,
                ".cache/gguf-1.7b",
                "qwen3-tts-1.7b-q8_0.gguf",
                "bc70c3b84b93fc44d57387e6c184ec928ce364539d58894fdf61d9de2aa01b8f",
            ),
        ] {
            let dir = native.join(folder);
            let version = model_manager::import_version(size, "local").unwrap();
            let files = [dir.join(filename), dir.join(model_manager::TOKENIZER_FILE)];
            let receipt =
                model_manager::manual_import(size, root.path(), &version, &files).unwrap();
            assert_eq!(receipt.primary_model_sha256(), Some(sha));
            assert_eq!(
                receipt.files[1].sha256,
                "d1ad9660bd99343f4851d5a4b17e31f65648feb3559f6ea062ae6575e5cd9d90"
            );
            remember_install(&mut catalog, size, &receipt).unwrap();
            assert_eq!(catalog.installed_model_version.as_deref(), Some("local"));
        }
        catalog.selected_model = VoiceModelSize::Base17b;
        catalog.refresh_selected_model();
        assert_eq!(
            catalog.installed_model_version.as_deref(),
            Some("1.7b-local")
        );
        let selected = ModelVersion::parse("1.7b-local").unwrap();
        model_manager::remove_model(root.path(), &selected).unwrap();
        assert!(!model_manager::model_dir(root.path(), &selected).exists());
        let original = ModelVersion::parse("local").unwrap();
        assert!(
            model_manager::inspect_model(
                &model_manager::model_dir(root.path(), &original),
                &original
            )
            .is_ok()
        );
    }

    #[test]
    fn reserved_versions_cannot_overwrite_an_existing_legacy_install() {
        let mut catalog = VoiceCatalog::default();
        catalog.installed_models.push(InstalledVoiceModel {
            size: VoiceModelSize::Base06b,
            version: "1.7B-Manual".into(),
            sha256: None,
        });
        let version = model_manager::import_version(VoiceModelSize::Base17b, "").unwrap();
        assert!(check_destination(&catalog, VoiceModelSize::Base17b, &version).is_err());
        assert!(model_manager::import_version(VoiceModelSize::Base06b, "1.7B-local").is_err());
        assert_eq!(
            serde_json::to_value(VoiceModelSize::Base06b).unwrap(),
            "base06b"
        );
        assert_eq!(
            serde_json::to_value(VoiceModelSize::Base17b).unwrap(),
            "base17b"
        );
    }
}
