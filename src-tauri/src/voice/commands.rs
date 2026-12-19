//! Typed Tauri commands for the voice feature.

use std::path::PathBuf;

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;

use super::error::{VoiceCommandError, VoiceError};
use super::http_tts::{
    HttpGenerateRequest, HttpProviderInput, HttpProviderMeta, HttpProviderTestResult,
};
use super::model_manager::ModelDownloadSource;
use super::models::{
    FineTunedVoiceMeta, ModelState, VoiceGenerationBackend, VoiceLanguage, VoicePhraseMeta,
    VoiceStatus,
};
use super::presets::VoicePresetLocale;
use super::types::{AssetId, HttpProviderId, ModelVersion, PhraseId, ProfileId};
use super::{
    GenerateItemRequest, GenerateRequest, GenerationSummary, ImportTarget, ProfileSelection,
    ProfileSelectionNew, VoiceService, VoiceSourceSelection,
};

type CommandResult<T> = Result<T, VoiceCommandError>;

async fn run_blocking_voice_operation<T, F>(context: &'static str, operation: F) -> CommandResult<T>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, VoiceError> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(operation)
        .await
        .map_err(|error| {
            VoiceCommandError::from(VoiceError::Internal(format!(
                "{context} task failed: {error}"
            )))
        })?
        .map_err(VoiceCommandError::from)
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    tag = "mode"
)]
pub enum VoiceSourceSelectionDto {
    CloneNew {
        name: String,
        #[specta(rename = "referenceWavPath")]
        reference_wav_path: String,
        #[serde(default)]
        #[specta(rename = "keepReference")]
        keep_reference: bool,
    },
    CloneExisting {
        #[specta(rename = "profileId")]
        profile_id: String,
    },
    /// Auto-selects the bundled reference voice for a UI locale, extracting
    /// (and thereafter reusing) a clone profile from it on demand.
    Preset {
        locale: VoicePresetLocale,
    },
    FineTuned,
    /// A configured HTTP TTS provider; needs no local model.
    Http {
        #[specta(rename = "providerId")]
        provider_id: String,
    },
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VoiceGenerateRequestDto {
    pub source: VoiceSourceSelectionDto,
    pub phrase_ids: Vec<String>,
    #[serde(default)]
    pub backend_preference: VoiceGenerationBackend,
}

/// Local sources run the blocking sidecar pipeline; HTTP providers run the
/// async request pipeline. Splitting here keeps either side's source enum
/// free of variants it cannot handle.
enum GenerationJob {
    Local(GenerateRequest),
    Http(HttpGenerateRequest),
}

fn to_generation_job(dto: VoiceGenerateRequestDto) -> CommandResult<GenerationJob> {
    if dto.phrase_ids.is_empty() {
        return Err(VoiceError::validation("phraseIds", "must not be empty").into());
    }
    let items = dto
        .phrase_ids
        .into_iter()
        .map(PhraseId::parse)
        .map(|result| result.map(|phrase_id| GenerateItemRequest { phrase_id }))
        .collect::<Result<Vec<_>, _>>()
        .map_err(VoiceCommandError::from)?;
    let source = match dto.source {
        VoiceSourceSelectionDto::CloneNew {
            name,
            reference_wav_path,
            keep_reference,
        } => VoiceSourceSelection::Clone(ProfileSelection::New(ProfileSelectionNew {
            name,
            reference_wav_path,
            keep_reference,
        })),
        VoiceSourceSelectionDto::CloneExisting { profile_id } => {
            VoiceSourceSelection::Clone(ProfileSelection::Existing {
                profile_id: ProfileId::parse(profile_id).map_err(VoiceCommandError::from)?,
            })
        }
        VoiceSourceSelectionDto::Preset { locale } => VoiceSourceSelection::Preset(locale),
        VoiceSourceSelectionDto::FineTuned => VoiceSourceSelection::FineTuned,
        VoiceSourceSelectionDto::Http { provider_id } => {
            return Ok(GenerationJob::Http(HttpGenerateRequest {
                provider_id: HttpProviderId::parse(provider_id).map_err(VoiceCommandError::from)?,
                items,
            }));
        }
    };
    Ok(GenerationJob::Local(GenerateRequest {
        source,
        items,
        backend_preference: dto.backend_preference,
    }))
}

#[tauri::command]
#[specta::specta]
pub async fn voice_get_status(
    voice: State<'_, VoiceService>,
    force_refresh: bool,
) -> CommandResult<VoiceStatus> {
    Ok(voice.status(force_refresh).await)
}

#[tauri::command]
#[specta::specta]
pub async fn voice_install_model(
    voice: State<'_, VoiceService>,
    source: ModelDownloadSource,
) -> CommandResult<()> {
    voice
        .install_official_model(source)
        .await
        .map_err(VoiceCommandError::from)
}

#[tauri::command]
#[specta::specta]
pub fn voice_cancel_model_download(voice: State<'_, VoiceService>) {
    voice.cancel_model_download();
}

#[tauri::command]
#[specta::specta]
pub async fn voice_manual_import_model(
    voice: State<'_, VoiceService>,
    model_version: String,
    source_files: Vec<String>,
) -> CommandResult<()> {
    let model_version = ModelVersion::parse(model_version).map_err(VoiceCommandError::from)?;
    let source_files = source_files.into_iter().map(PathBuf::from).collect();
    let service = voice.inner().clone();
    run_blocking_voice_operation("model import", move || {
        service.manual_import_model(model_version, source_files)
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_remove_model(
    voice: State<'_, VoiceService>,
    model_version: String,
) -> CommandResult<()> {
    let model_version = ModelVersion::parse(model_version).map_err(VoiceCommandError::from)?;
    let service = voice.inner().clone();
    run_blocking_voice_operation("model removal", move || service.remove_model(model_version)).await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_verify_model(voice: State<'_, VoiceService>) -> CommandResult<ModelState> {
    let service = voice.inner().clone();
    run_blocking_voice_operation("model verification", move || service.verify_model()).await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_inspect_finetuned_package(
    voice: State<'_, VoiceService>,
    package_path: String,
) -> CommandResult<FineTunedVoiceMeta> {
    let service = voice.inner().clone();
    run_blocking_voice_operation("fine-tuned package inspection", move || {
        service.inspect_fine_tuned_package(PathBuf::from(package_path).as_path())
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_set_finetuned_voice(
    voice: State<'_, VoiceService>,
    package_path: String,
    expected_sha256: String,
    replace_existing: bool,
) -> CommandResult<FineTunedVoiceMeta> {
    let service = voice.inner().clone();
    run_blocking_voice_operation("fine-tuned voice setup", move || {
        service.set_fine_tuned_voice(
            PathBuf::from(package_path).as_path(),
            &expected_sha256,
            replace_existing,
        )
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_relink_finetuned_voice(
    voice: State<'_, VoiceService>,
    package_path: String,
    expected_sha256: String,
) -> CommandResult<FineTunedVoiceMeta> {
    let service = voice.inner().clone();
    run_blocking_voice_operation("fine-tuned voice relink", move || {
        service.relink_fine_tuned_voice(PathBuf::from(package_path).as_path(), &expected_sha256)
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_remove_finetuned_voice(voice: State<'_, VoiceService>) -> CommandResult<()> {
    let service = voice.inner().clone();
    run_blocking_voice_operation("fine-tuned voice removal", move || {
        service.remove_fine_tuned_voice()
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_delete_profile(
    voice: State<'_, VoiceService>,
    profile_id: String,
) -> CommandResult<()> {
    let profile_id = ProfileId::parse(profile_id).map_err(VoiceCommandError::from)?;
    let service = voice.inner().clone();
    run_blocking_voice_operation("profile deletion", move || {
        service.delete_profile(profile_id)
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub fn voice_create_phrase(
    voice: State<'_, VoiceService>,
    name: String,
    text: String,
    language: VoiceLanguage,
) -> CommandResult<VoicePhraseMeta> {
    voice
        .create_phrase(name, text, language)
        .map_err(VoiceCommandError::from)
}

#[tauri::command]
#[specta::specta]
pub fn voice_update_phrase(
    voice: State<'_, VoiceService>,
    id: String,
    name: String,
    text: String,
    language: VoiceLanguage,
) -> CommandResult<VoicePhraseMeta> {
    voice
        .update_phrase(
            PhraseId::parse(id).map_err(VoiceCommandError::from)?,
            name,
            text,
            language,
        )
        .map_err(VoiceCommandError::from)
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    tag = "kind"
)]
pub enum VoiceImportTargetDto {
    NewPhrase {
        name: String,
        language: Option<VoiceLanguage>,
    },
    ExistingPhrase {
        #[specta(rename = "phraseId")]
        phrase_id: String,
    },
}

/// Imports an arbitrary audio file (wav/mp3/flac/ogg/m4a) as the active
/// asset of a new or existing phrase.
#[tauri::command]
#[specta::specta]
pub async fn voice_import_phrase_audio(
    voice: State<'_, VoiceService>,
    target: VoiceImportTargetDto,
    source_path: String,
) -> CommandResult<VoicePhraseMeta> {
    let target = match target {
        VoiceImportTargetDto::NewPhrase { name, language } => ImportTarget::NewPhrase {
            name,
            text: None,
            language: language.unwrap_or_default(),
        },
        VoiceImportTargetDto::ExistingPhrase { phrase_id } => ImportTarget::ExistingPhrase {
            phrase_id: PhraseId::parse(phrase_id).map_err(VoiceCommandError::from)?,
        },
    };
    let service = voice.inner().clone();
    run_blocking_voice_operation("audio import", move || {
        service.import_phrase_audio(target, PathBuf::from(source_path).as_path())
    })
    .await
}

/// A phrase's audio for a shared loadout bundle.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportedPhraseAudio {
    /// Base64 of the stored WAV.
    pub data_base64: String,
    pub sha256: String,
    pub bytes: u32,
    pub duration_ms: u32,
    pub file_name: String,
}

/// Reads a phrase's active audio so a loadout export can carry it.
#[tauri::command]
#[specta::specta]
pub async fn voice_export_phrase_audio(
    voice: State<'_, VoiceService>,
    phrase_id: String,
) -> CommandResult<ExportedPhraseAudio> {
    let phrase_id = PhraseId::parse(phrase_id).map_err(VoiceCommandError::from)?;
    let service = voice.inner().clone();
    let audio =
        run_blocking_voice_operation("audio export", move || service.phrase_audio(&phrase_id))
            .await?;
    Ok(ExportedPhraseAudio {
        data_base64: base64::engine::general_purpose::STANDARD.encode(&audio.bytes),
        sha256: audio.sha256,
        bytes: u32::try_from(audio.bytes.len()).unwrap_or(u32::MAX),
        duration_ms: (audio.duration_sec * 1000.0)
            .round()
            .clamp(0.0, f64::from(u32::MAX)) as u32,
        file_name: audio.file_name,
    })
}

/// Imports base64 audio (a shared loadout's custom clip) as a new phrase,
/// with the words the share says it speaks.
#[tauri::command]
#[specta::specta]
pub async fn voice_import_phrase_audio_bytes(
    voice: State<'_, VoiceService>,
    name: String,
    text: String,
    language: VoiceLanguage,
    data_base64: String,
    file_name: String,
) -> CommandResult<VoicePhraseMeta> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.trim())
        .map_err(|_| VoiceCommandError::from(VoiceError::validation("data", "invalid base64")))?;
    let service = voice.inner().clone();
    let target = ImportTarget::NewPhrase {
        name,
        text: Some(text),
        language,
    };
    run_blocking_voice_operation("audio import", move || {
        service.import_phrase_audio_bytes(target, bytes, file_name)
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_delete_phrase(voice: State<'_, VoiceService>, id: String) -> CommandResult<()> {
    let phrase_id = PhraseId::parse(id).map_err(VoiceCommandError::from)?;
    let service = voice.inner().clone();
    run_blocking_voice_operation("phrase deletion", move || service.delete_phrase(phrase_id)).await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_generate(
    voice: State<'_, VoiceService>,
    request: VoiceGenerateRequestDto,
) -> CommandResult<GenerationSummary> {
    match to_generation_job(request)? {
        GenerationJob::Local(request) => {
            let service = voice.inner().clone();
            run_blocking_voice_operation("generation", move || service.generate_blocking(request))
                .await
        }
        GenerationJob::Http(request) => voice
            .generate_http(request)
            .await
            .map_err(VoiceCommandError::from),
    }
}

#[tauri::command]
#[specta::specta]
pub async fn voice_save_http_provider(
    voice: State<'_, VoiceService>,
    provider: HttpProviderInput,
) -> CommandResult<HttpProviderMeta> {
    let service = voice.inner().clone();
    run_blocking_voice_operation("HTTP provider save", move || {
        service.save_http_provider(provider)
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn voice_delete_http_provider(
    voice: State<'_, VoiceService>,
    provider_id: String,
) -> CommandResult<()> {
    let provider_id = HttpProviderId::parse(provider_id).map_err(VoiceCommandError::from)?;
    let service = voice.inner().clone();
    run_blocking_voice_operation("HTTP provider deletion", move || {
        service.delete_http_provider(provider_id)
    })
    .await
}

/// Synthesizes `text` with an unsaved provider draft and plays it without
/// cataloging the take.
#[tauri::command]
#[specta::specta]
pub async fn voice_test_http_provider(
    voice: State<'_, VoiceService>,
    provider: HttpProviderInput,
    text: String,
    language: VoiceLanguage,
) -> CommandResult<HttpProviderTestResult> {
    voice
        .test_http_provider(provider, text, language)
        .await
        .map_err(VoiceCommandError::from)
}

#[tauri::command]
#[specta::specta]
pub fn voice_cancel_generation(voice: State<'_, VoiceService>) {
    voice.cancel_generation();
}

#[tauri::command]
#[specta::specta]
pub fn voice_preview_asset(
    voice: State<'_, VoiceService>,
    phrase_id: String,
    asset_id: String,
) -> CommandResult<()> {
    voice
        .preview_asset(
            &PhraseId::parse(phrase_id).map_err(VoiceCommandError::from)?,
            &AssetId::parse(asset_id).map_err(VoiceCommandError::from)?,
        )
        .map_err(VoiceCommandError::from)
}

#[tauri::command]
#[specta::specta]
pub fn voice_test_trigger(voice: State<'_, VoiceService>, phrase_id: String) -> CommandResult<()> {
    voice
        .test_trigger(&PhraseId::parse(phrase_id).map_err(VoiceCommandError::from)?)
        .map_err(VoiceCommandError::from)
}

/// Preview the bundled recording without changing the catalog's active language.
#[tauri::command]
#[specta::specta]
pub fn voice_preview_countdown_digit(
    voice: State<'_, VoiceService>,
    digit: u8,
    language: VoiceLanguage,
) -> CommandResult<()> {
    voice
        .preview_countdown_digit(digit, language)
        .map_err(Into::into)
}

/// The overlay only reports an edge. The latest settings select the audio.
#[tauri::command]
#[specta::specta]
pub fn voice_enqueue_minimap_cue(
    voice: State<'_, VoiceService>,
    cue_id: String,
) -> CommandResult<bool> {
    Ok(voice.enqueue_minimap_cue(&cue_id))
}

/// Enqueues an exact phrase if it has playable audio.
#[tauri::command]
#[specta::specta]
pub fn voice_enqueue_phrase(
    voice: State<'_, VoiceService>,
    phrase_id: String,
    priority: u8,
) -> CommandResult<()> {
    voice.enqueue_phrase(
        &PhraseId::parse(phrase_id).map_err(VoiceCommandError::from)?,
        priority,
    );
    Ok(())
}

/// Plays the phrase with managed name `name` through the production cue
/// path. Returns whether an exact playable phrase was found.
#[tauri::command]
#[specta::specta]
pub fn voice_enqueue_phrase_by_name(
    voice: State<'_, VoiceService>,
    name: String,
    priority: u8,
) -> CommandResult<bool> {
    Ok(voice.enqueue_phrase_by_name(&name, priority))
}

/// Creates-or-updates a phrase by `name`, used by the frontend voice
/// binding compiler so "auto"/"custom" bindings resolve to a stable phrase
/// id without the user visiting the phrase library manually.
#[tauri::command]
#[specta::specta]
pub fn voice_upsert_phrase(
    voice: State<'_, VoiceService>,
    name: String,
    text: String,
    language: VoiceLanguage,
) -> CommandResult<VoicePhraseMeta> {
    voice
        .upsert_phrase(name, text, language)
        .map_err(VoiceCommandError::from)
}

#[tauri::command]
#[specta::specta]
pub fn voice_stop_playback(voice: State<'_, VoiceService>) {
    voice.stop_playback();
}
