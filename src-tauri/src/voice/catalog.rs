//! On-disk layout and catalog persistence for the voice feature.
//!
//! Layout under `app_local_data_dir()/voice/`:
//! - `models/<modelVersion>/` — installed GGUF model files.
//! - `profiles/<profileId>/speaker.q3sp` — speaker embedding profile.
//! - `assets/<phraseId>/<assetId>.wav` — generated takes.
//! - `preview/` — uncataloged HTTP provider test takes.
//! - `catalog.json` — profile/phrase/asset metadata (this file).

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use log::warn;

use super::error::{VoiceError, VoiceResult};
use super::models::VOICE_CATALOG_SCHEMA_VERSION;
use super::models::{InstalledVoiceModel, VoiceCatalog, VoiceModelSize};
use super::types::{AssetId, HttpProviderId, ModelVersion, PhraseId, ProfileId, Sha256Hex};

const CATALOG_FILE_NAME: &str = "catalog.json";

/// Resolves the voice feature root directory, creating it if necessary.
pub fn voice_root_dir(app_handle: &tauri::AppHandle) -> VoiceResult<PathBuf> {
    use tauri::Manager;
    let base = app_handle
        .path()
        .app_local_data_dir()
        .map_err(|e| VoiceError::Internal(format!("failed to resolve app_local_data_dir: {e}")))?;
    let root = base.join("voice");
    std::fs::create_dir_all(&root).map_err(|e| VoiceError::io_at("create directory", &root, e))?;
    Ok(root)
}

pub fn models_dir(voice_root: &Path) -> PathBuf {
    voice_root.join("models")
}

pub fn profiles_dir(voice_root: &Path) -> PathBuf {
    voice_root.join("profiles")
}

pub fn assets_dir(voice_root: &Path) -> PathBuf {
    voice_root.join("assets")
}

/// Throwaway takes from testing an unsaved HTTP provider; never cataloged
/// and cleared on startup.
pub fn preview_dir(voice_root: &Path) -> PathBuf {
    voice_root.join("preview")
}

pub fn profile_dir(voice_root: &Path, profile_id: &str) -> PathBuf {
    profiles_dir(voice_root).join(sanitize_id(profile_id))
}

pub fn profile_q3sp_path(voice_root: &Path, profile_id: &str) -> PathBuf {
    profile_dir(voice_root, profile_id).join("speaker.q3sp")
}

pub fn phrase_asset_dir(voice_root: &Path, phrase_id: &str) -> PathBuf {
    assets_dir(voice_root).join(sanitize_id(phrase_id))
}

pub fn asset_wav_path(voice_root: &Path, phrase_id: &str, asset_id: &str) -> PathBuf {
    phrase_asset_dir(voice_root, phrase_id).join(format!("{}.wav", sanitize_id(asset_id)))
}

fn catalog_path(voice_root: &Path) -> PathBuf {
    voice_root.join(CATALOG_FILE_NAME)
}

/// Restricts ids used as path components to a conservative charset so the sidecar
/// and Rust host never write outside the controlled voice directory tree.
pub fn sanitize_id(id: &str) -> String {
    let mut out = String::with_capacity(id.len());
    for ch in id.chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
            out.push(ch);
        } else {
            out.push('_');
        }
    }
    if out.is_empty() {
        out.push('_');
    }
    out
}

pub fn load_catalog(voice_root: &Path) -> VoiceResult<VoiceCatalog> {
    let path = catalog_path(voice_root);
    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(VoiceCatalog::default());
        }
        Err(error) => {
            return Err(VoiceError::io(
                format!("read catalog {}", path.display()),
                error,
            ));
        }
    };

    let mut value: serde_json::Value = match serde_json::from_slice(&bytes) {
        Ok(value) => value,
        Err(error) => {
            quarantine_catalog(&path, "invalid")?;
            warn!(target: "app::voice", "quarantined malformed catalog {}: {error}", path.display());
            return Ok(VoiceCatalog::default());
        }
    };
    let schema_version = value
        .get("schemaVersion")
        .and_then(serde_json::Value::as_u64)
        .unwrap_or(0) as u32;
    if schema_version == 2 {
        migrate_v2_to_v3(&mut value)?;
    } else if schema_version != VOICE_CATALOG_SCHEMA_VERSION {
        quarantine_voice_root(voice_root, schema_version)?;
        return Ok(VoiceCatalog::default());
    }

    let mut migrated = migrate_retired_voice(&mut value);
    let legacy_install = value.get("installedModels").is_none();
    let mut catalog: VoiceCatalog = match serde_json::from_value(value) {
        Ok(catalog) => catalog,
        Err(error) => {
            quarantine_catalog(&path, "invalid")?;
            warn!(target: "app::voice", "quarantined invalid catalog shape {}: {error}", path.display());
            return Ok(VoiceCatalog::default());
        }
    };
    if let Err(error) = validate_catalog(&catalog) {
        quarantine_catalog(&path, "unsafe")?;
        warn!(target: "app::voice", "quarantined invalid catalog {}: {error}", path.display());
        return Ok(VoiceCatalog::default());
    }
    // Every pre-inventory installation was 0.6B, even when its manually
    // supplied version looks like a newer model. Never move its directory.
    if legacy_install && let Some(version) = catalog.installed_model_version.clone() {
        catalog.installed_models.push(InstalledVoiceModel {
            size: VoiceModelSize::Base06b,
            version,
            sha256: catalog.installed_model_sha256.clone(),
        });
        migrated = true;
    }
    catalog.refresh_selected_model();
    migrate_asset_languages(&mut catalog);
    if migrated {
        save_catalog(voice_root, &catalog)?;
    }
    clear_retired_voice_cache(voice_root);
    Ok(catalog)
}

/// Strip opaque package data before deserialization. An incomplete package
/// must not quarantine a valid library, and none of its paths are trusted.
fn migrate_retired_voice(value: &mut serde_json::Value) -> bool {
    let mut changed = value
        .as_object_mut()
        .is_some_and(|root| root.remove("fineTunedVoice").is_some());
    if let Some(assets) = value
        .get_mut("assets")
        .and_then(serde_json::Value::as_array_mut)
    {
        for asset in assets {
            if let Some(source) = asset.get_mut("source")
                && source.get("kind").and_then(serde_json::Value::as_str) == Some("fineTuned")
            {
                *source = serde_json::json!({ "kind": "legacySynthesized" });
                changed = true;
            }
        }
    }
    changed
}

/// Only remove the app's own fingerprint, never a user-supplied package.
/// Retry on subsequent starts if an earlier cleanup was interrupted.
fn clear_retired_voice_cache(voice_root: &Path) {
    let directory = voice_root.join("finetuned");
    let Ok(metadata) = directory.symlink_metadata() else {
        return;
    };
    if !metadata.is_dir() {
        return;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return;
        }
    }
    for name in ["verified_fingerprint.json", "verified_fingerprint.json.tmp"] {
        let path = directory.join(name);
        if let Err(error) = std::fs::remove_file(&path)
            && error.kind() != std::io::ErrorKind::NotFound
        {
            warn!(target: "app::voice", "failed to remove retired voice cache {}: {error}", path.display());
        }
    }
}

/// Only infer a legacy recording's language before the phrase can be edited.
/// Keep unverifiable takes on disk, but never advertise them as ready.
fn migrate_asset_languages(catalog: &mut VoiceCatalog) {
    let mut phrases: std::collections::HashMap<_, _> = catalog
        .phrases
        .iter_mut()
        .map(|phrase| (phrase.id.clone(), phrase))
        .collect();
    for asset in &mut catalog.assets {
        if asset.synthesis_language.is_some() || asset.source.is_external() {
            continue;
        }
        let Some(phrase) = phrases.get_mut(&asset.phrase_id) else {
            continue;
        };
        if asset.matches_language(phrase) {
            asset.synthesis_language = Some(phrase.language);
        } else {
            asset.stale = true;
            if phrase.active_asset_id.as_ref() == Some(&asset.id) {
                phrase.active_asset_id = None;
            }
        }
    }
}

/// Atomically writes the catalog: write to a temp file, then rename over the target.
pub fn save_catalog(voice_root: &Path, catalog: &VoiceCatalog) -> VoiceResult<()> {
    let path = catalog_path(voice_root);
    let tmp_path = voice_root.join(format!("{CATALOG_FILE_NAME}.tmp.{}", std::process::id()));
    let bytes = serde_json::to_vec_pretty(catalog)
        .map_err(|e| VoiceError::json("serialize voice catalog", e))?;
    std::fs::write(&tmp_path, &bytes).map_err(|e| VoiceError::io_at("write", &tmp_path, e))?;
    atomic_rename(&tmp_path, &path)
}

/// `std::fs::rename` maps to `MoveFileExW` with `MOVEFILE_REPLACE_EXISTING` on Windows and
/// to `rename(2)` (already atomic) on POSIX, so a plain rename is sufficient here.
fn atomic_rename(from: &Path, to: &Path) -> VoiceResult<()> {
    std::fs::rename(from, to)
        .map_err(|e| VoiceError::io(format!("rename {} to {}", from.display(), to.display()), e))
}

impl VoiceCatalog {
    pub(super) fn installation(&self, size: VoiceModelSize) -> Option<&InstalledVoiceModel> {
        self.installed_models
            .iter()
            .find(|model| model.size == size)
    }

    /// Keep legacy generation fields as a projection, never a second choice.
    pub(super) fn refresh_selected_model(&mut self) {
        let active = self.installation(self.selected_model);
        let version = active.map(|entry| entry.version.clone());
        self.installed_model_sha256 = active.and_then(|entry| entry.sha256.clone());
        self.installed_model_version = version;
    }
}

fn validate_catalog(catalog: &VoiceCatalog) -> VoiceResult<()> {
    for profile in &catalog.profiles {
        ProfileId::parse(profile.id.clone())?;
        ModelVersion::parse(profile.model_version.clone())?;
        Sha256Hex::parse(profile.model_sha256.clone())?;
        Sha256Hex::parse(profile.ref_audio_sha256.clone())?;
        for (hash, entry) in &profile.embeddings {
            Sha256Hex::parse(hash.clone())?;
            Sha256Hex::parse(entry.ref_audio_sha256.clone())?;
            ProfileId::parse(entry.id.clone())?;
        }
    }
    for phrase in &catalog.phrases {
        PhraseId::parse(phrase.id.clone())?;
        if let Some(asset_id) = &phrase.active_asset_id {
            AssetId::parse(asset_id.clone())?;
        }
    }
    for asset in &catalog.assets {
        AssetId::parse(asset.id.clone())?;
        PhraseId::parse(asset.phrase_id.clone())?;
        match &asset.source {
            super::models::VoiceAssetSource::CloneProfile { profile_id } => {
                ProfileId::parse(profile_id.clone())?;
            }
            super::models::VoiceAssetSource::LegacySynthesized
            | super::models::VoiceAssetSource::BundledPrompt { .. } => {}
            super::models::VoiceAssetSource::Imported { sha256, .. } => {
                Sha256Hex::parse(sha256.clone())?;
            }
            super::models::VoiceAssetSource::Http {
                provider_id,
                config_fingerprint,
            } => {
                HttpProviderId::parse(provider_id.clone())?;
                Sha256Hex::parse(config_fingerprint.clone())?;
            }
        }
        ModelVersion::parse(asset.model_version.clone())?;
    }
    let mut sizes = std::collections::HashSet::new();
    let mut versions = std::collections::HashSet::new();
    for model in &catalog.installed_models {
        ModelVersion::parse(model.version.clone())?;
        if !sizes.insert(model.size) || !versions.insert(model.version.to_ascii_lowercase()) {
            return Err(VoiceError::security(
                "duplicate voice model or installation directory",
            ));
        }
        if let Some(hash) = &model.sha256 {
            Sha256Hex::parse(hash.clone())?;
        }
    }
    if let Some(version) = &catalog.installed_model_version {
        ModelVersion::parse(version.clone())?;
    }
    if let Some(hash) = &catalog.installed_model_sha256 {
        Sha256Hex::parse(hash.clone())?;
    }
    for provider in &catalog.http_providers {
        HttpProviderId::parse(provider.id.clone())?;
        Sha256Hex::parse(provider.config_fingerprint.clone())?;
    }
    Ok(())
}

fn migrate_v2_to_v3(value: &mut serde_json::Value) -> VoiceResult<()> {
    let root = value
        .as_object_mut()
        .ok_or_else(|| VoiceError::validation("catalog", "must be a JSON object"))?;
    root.insert(
        "schemaVersion".to_string(),
        serde_json::Value::from(VOICE_CATALOG_SCHEMA_VERSION),
    );
    if let Some(assets) = root
        .get_mut("assets")
        .and_then(serde_json::Value::as_array_mut)
    {
        for asset in assets {
            let Some(asset) = asset.as_object_mut() else {
                continue;
            };
            let profile_id = asset
                .remove("profileId")
                .unwrap_or_else(|| serde_json::Value::String(String::new()));
            asset.insert(
                "source".to_string(),
                serde_json::json!({ "kind": "cloneProfile", "profileId": profile_id }),
            );
        }
    }
    Ok(())
}

fn quarantine_catalog(path: &Path, reason: &str) -> VoiceResult<()> {
    let backup = path.with_file_name(format!("catalog.{reason}.{}.json", timestamp_ms()));
    std::fs::rename(path, &backup).map_err(|error| {
        VoiceError::io(
            format!(
                "quarantine catalog {} to {}",
                path.display(),
                backup.display()
            ),
            error,
        )
    })
}

fn quarantine_voice_root(voice_root: &Path, schema_version: u32) -> VoiceResult<()> {
    let parent = voice_root
        .parent()
        .ok_or_else(|| VoiceError::Internal("voice root has no parent directory".to_string()))?;
    let backup = parent.join(format!("voice-legacy-v{schema_version}-{}", timestamp_ms()));
    std::fs::rename(voice_root, &backup).map_err(|error| {
        VoiceError::io(
            format!(
                "quarantine legacy voice directory {} to {}",
                voice_root.display(),
                backup.display()
            ),
            error,
        )
    })?;
    std::fs::create_dir_all(voice_root)
        .map_err(|error| VoiceError::io_at("recreate", voice_root, error))?;
    warn!(
        target: "app::voice",
        "moved legacy voice data schema v{schema_version} to {}",
        backup.display()
    );
    Ok(())
}

fn timestamp_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |duration| duration.as_millis())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_cloud_templates_are_suspended_without_removing_the_asset() {
        use crate::voice::{
            models::VoiceLanguage,
            test_support::{asset_stub, phrase_stub},
        };
        let mut catalog = VoiceCatalog::default();
        for (key, name, model) in [
            (
                "cloud",
                "auto:voice:buff:101:gained~00abcdef",
                "bptimer-tts-v1",
            ),
            (
                "manual",
                "custom:voice:buff:101:gained~00abcdef",
                "bptimer-tts-v1",
            ),
            ("local", "auto:voice:skill:12:cast~00abcdef", "model-v1"),
        ] {
            let mut phrase = phrase_stub(key, Some(key));
            phrase.name = name.to_owned();
            phrase.language = VoiceLanguage::JaJp;
            let mut asset = asset_stub(key, key, 0);
            asset.model_version = model.to_owned();
            catalog.phrases.push(phrase);
            catalog.assets.push(asset);
        }
        migrate_asset_languages(&mut catalog);
        migrate_asset_languages(&mut catalog);
        assert_eq!(catalog.assets.len(), 3);
        assert!(catalog.assets[0].stale);
        assert_eq!(catalog.phrases[0].active_asset_id, None);
        assert!(!catalog.assets[0].matches_language(&catalog.phrases[0]));
        for index in [1, 2] {
            let asset = &catalog.assets[index];
            let phrase = &mut catalog.phrases[index];
            assert!(asset.matches_language(phrase));
            assert_eq!(asset.synthesis_language, Some(VoiceLanguage::JaJp));
            phrase.language = VoiceLanguage::ZhCn;
            assert!(!asset.matches_language(phrase));
        }
    }

    #[test]
    fn old_install_is_preserved_and_selected_removal_never_switches_size() {
        let root = tempfile::tempdir().unwrap();
        std::fs::write(
            catalog_path(root.path()),
            br#"{"schemaVersion":3,"installedModelVersion":"custom-1"}"#,
        )
        .unwrap();
        let mut catalog = load_catalog(root.path()).unwrap();
        assert_eq!(catalog.selected_model, VoiceModelSize::Base06b);
        assert_eq!(catalog.installed_models[0].version, "custom-1");
        catalog.installed_models.push(InstalledVoiceModel {
            size: VoiceModelSize::Base17b,
            version: "1.7b-new".into(),
            sha256: Some("b".repeat(64)),
        });
        catalog.refresh_selected_model();
        assert_eq!(catalog.installed_model_version.as_deref(), Some("custom-1"));
        catalog.selected_model = VoiceModelSize::Base17b;
        catalog.refresh_selected_model();
        assert_eq!(catalog.installed_model_version.as_deref(), Some("1.7b-new"));
        catalog.installed_models.pop();
        catalog.refresh_selected_model();
        save_catalog(root.path(), &catalog).unwrap();
        let restored = load_catalog(root.path()).unwrap();
        assert_eq!(restored.selected_model, VoiceModelSize::Base17b);
        assert!(restored.installed_model_version.is_none());
        assert_eq!(restored.installed_models.len(), 1);
    }

    #[test]
    fn v2_catalog_migrates_assets_in_place() {
        let directory = tempfile::tempdir().unwrap();
        let voice_root = directory.path().join("voice");
        std::fs::create_dir_all(assets_dir(&voice_root)).unwrap();
        std::fs::write(assets_dir(&voice_root).join("keep.txt"), b"keep").unwrap();
        let catalog = serde_json::json!({
            "schemaVersion": 2,
            "profiles": [],
            "phrases": [],
            "assets": [{
                "id": "asset-1",
                "phraseId": "phrase-1",
                "profileId": "profile-1",
                "modelVersion": "model-v1",
                "modelSha256": "0".repeat(64),
                "textSha256": "1".repeat(64),
                "generationFingerprint": "2".repeat(64),
                "language": "zhCn",
                "createdAtMs": 1,
                "durationSec": 1.0,
                "sampleRate": 24000,
                "stale": false
            }],
            "installedModelVersion": null,
            "installedModelSha256": null
        });
        std::fs::write(
            voice_root.join(CATALOG_FILE_NAME),
            serde_json::to_vec_pretty(&catalog).unwrap(),
        )
        .unwrap();

        let migrated = load_catalog(&voice_root).unwrap();
        assert_eq!(migrated.schema_version, VOICE_CATALOG_SCHEMA_VERSION);
        assert!(matches!(
            &migrated.assets[0].source,
            super::super::models::VoiceAssetSource::CloneProfile { profile_id }
                if profile_id == "profile-1"
        ));
        assert!(assets_dir(&voice_root).join("keep.txt").is_file());
        assert!(!directory.path().join("voice-legacy-v2-1").exists());
    }

    #[test]
    fn retired_model_migration_keeps_bound_audio_and_forgets_only_local_references() {
        let directory = tempfile::tempdir().unwrap();
        let root = directory.path().join("voice");
        let external = directory.path().join("external.gguf");
        let cache = root.join("finetuned/verified_fingerprint.json");
        let wav = asset_wav_path(&root, "phrase-1", "asset-1");
        std::fs::create_dir_all(cache.parent().unwrap()).unwrap();
        std::fs::create_dir_all(wav.parent().unwrap()).unwrap();
        std::fs::write(&cache, b"old fingerprint").unwrap();
        std::fs::write(&external, b"user model").unwrap();
        std::fs::write(&wav, b"original recording").unwrap();
        let catalog = serde_json::json!({
            "schemaVersion": 3,
            // A partial package entry must not quarantine an otherwise valid catalog.
            "fineTunedVoice": { "transformerPath": external, "packagePath": "missing" },
            "phrases": [{
                "id": "phrase-1", "text": "Hi", "language": "enUs",
                "activeAssetId": "asset-1"
            }],
            "assets": [{
                "id": "asset-1", "phraseId": "phrase-1",
                "source": {
                    "kind": "fineTuned", "speakerName": "old speaker",
                    "speakerTokenId": 3000, "modelSha256": "1".repeat(64)
                },
                "modelVersion": "fine-tuned-1111111111111111", "stale": false
            }]
        });
        let path = catalog_path(&root);
        std::fs::write(&path, catalog.to_string()).unwrap();
        let migrated = load_catalog(&root).unwrap();
        assert_eq!(
            migrated.phrases[0].active_asset_id.as_deref(),
            Some("asset-1")
        );
        assert!(!migrated.assets[0].stale);
        assert_eq!(
            migrated.assets[0].synthesis_language,
            Some(migrated.phrases[0].language)
        );
        let saved = std::fs::read(&path).unwrap();
        let value: serde_json::Value = serde_json::from_slice(&saved).unwrap();
        assert!(value.get("fineTunedVoice").is_none());
        assert_eq!(
            value["assets"][0]["source"],
            serde_json::json!({"kind":"legacySynthesized"})
        );
        assert!(!cache.exists());
        load_catalog(&root).unwrap();
        assert_eq!(std::fs::read(&path).unwrap(), saved);
        assert_eq!(std::fs::read(wav).unwrap(), b"original recording");
        assert_eq!(std::fs::read(external).unwrap(), b"user model");
    }

    #[test]
    fn v3_catalog_without_a_preset_tag_still_loads_with_it_defaulted_to_none() {
        // A v3 catalog written before the preset-voice feature existed has
        // no `preset` key on its profiles at all. Adding the field must not
        // require a schema bump: it has to default to `None` for every
        // profile that predates it.
        let directory = tempfile::tempdir().unwrap();
        let voice_root = directory.path().join("voice");
        std::fs::create_dir_all(&voice_root).unwrap();
        let catalog = serde_json::json!({
            "schemaVersion": VOICE_CATALOG_SCHEMA_VERSION,
            "profiles": [{
                "id": "profile-1",
                "name": "My Voice",
                "createdAtMs": 1,
                "modelVersion": "model-v1",
                "embeddingDim": 1024,
                "modelSha256": "0".repeat(64),
                "refAudioSha256": "1".repeat(64),
                "refAudioRetained": false
            }],
            "phrases": [],
            "assets": [],
            "installedModelVersion": null,
            "installedModelSha256": null
        });
        std::fs::write(
            voice_root.join(CATALOG_FILE_NAME),
            serde_json::to_vec_pretty(&catalog).unwrap(),
        )
        .unwrap();

        let loaded = load_catalog(&voice_root).unwrap();

        assert_eq!(loaded.schema_version, VOICE_CATALOG_SCHEMA_VERSION);
        assert_eq!(loaded.profiles.len(), 1);
        assert!(loaded.profiles[0].preset.is_none());
    }

    #[test]
    fn legacy_catalog_quarantines_the_entire_voice_root() {
        let directory = tempfile::tempdir().unwrap();
        let voice_root = directory.path().join("voice");
        std::fs::create_dir(&voice_root).unwrap();
        std::fs::write(
            voice_root.join(CATALOG_FILE_NAME),
            br#"{"schemaVersion":1}"#,
        )
        .unwrap();
        std::fs::write(voice_root.join("legacy.marker"), b"legacy").unwrap();

        let catalog = load_catalog(&voice_root).unwrap();

        assert_eq!(catalog.schema_version, VOICE_CATALOG_SCHEMA_VERSION);
        assert!(voice_root.is_dir());
        assert!(!voice_root.join("legacy.marker").exists());
        let backup = std::fs::read_dir(directory.path())
            .unwrap()
            .filter_map(Result::ok)
            .map(|entry| entry.path())
            .find(|path| {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("voice-legacy-v1-"))
            })
            .expect("legacy backup directory");
        assert_eq!(
            std::fs::read(backup.join("legacy.marker")).unwrap(),
            b"legacy"
        );
    }
}
