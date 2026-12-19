//! Built-in BPTimer voice generation. The URL and bearer token never come from a provider.
mod client;
mod library;
#[cfg(test)]
mod tests;

use super::{
    VoiceService,
    error::{VoiceCommandError, VoiceError, VoiceResult},
    http_tts::HttpProviderTestResult,
    models::{VoiceAssetMeta, VoicePhraseMeta},
};
pub(super) use client::Client;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::path::PathBuf;
use tauri::State;
const CLOUD: &str = "bptimer-cloud";
const PERSONAL: &str = "bptimer-personal";
const PRESET: &str = "bptimer-preset";

pub(super) fn is_personal(source: &super::models::VoiceAssetSource) -> bool {
    matches!(source, super::models::VoiceAssetSource::Http { provider_id, .. } if provider_id == PERSONAL)
}

pub(super) fn is_builtin(id: &str) -> bool {
    matches!(id, CLOUD | PERSONAL | PRESET)
}
pub(super) fn reject_builtin(id: &str) -> VoiceResult<()> {
    if is_builtin(id) {
        return Err(VoiceError::validation("providerId", "reserved cloud voice"));
    }
    Ok(())
}
fn changed() -> VoiceError {
    VoiceError::Bptimer {
        status: 409,
        retry_after_sec: None,
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum BptimerLanguage {
    Zh,
    Ja,
    En,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize, Type)]
pub struct BptimerCloudVoice {
    pub owner: String,
    pub revision: String,
    pub languages: Vec<BptimerLanguage>,
}

impl BptimerCloudVoice {
    fn validate(&self) -> VoiceResult<()> {
        if self.owner.is_empty()
            || self.owner.len() > 256
            || !valid_revision(&self.revision)
            || self.languages.is_empty()
            || self.languages.len() > 3
            || self
                .languages
                .iter()
                .enumerate()
                .any(|(i, lang)| self.languages[..i].contains(lang))
        {
            return Err(VoiceError::validation("response", "invalid cloud voice"));
        }
        Ok(())
    }

    fn check(&self, owner: &str, speech: &Speech<'_>) -> VoiceResult<()> {
        if speech.voice != "cloud"
            || self.owner != owner
            || self.revision != speech.revision
            || !self.languages.contains(&speech.language)
        {
            return Err(changed());
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize, Type)]
pub struct BptimerPreset {
    pub language: BptimerLanguage,
    pub revision: String,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize, Type)]
pub struct BptimerPersonal {
    pub revision: String,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize, Type)]
pub struct BptimerVoices {
    pub owner: String,
    pub presets: Vec<BptimerPreset>,
    pub personal: Option<BptimerPersonal>,
}
#[derive(Debug, Clone, Copy, Deserialize, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum BptimerPriority {
    Interactive,
    Batch,
}
#[derive(Debug, Clone, Copy, Deserialize, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum BptimerMode {
    Short,
    Auto,
}

#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BptimerGenerateRequest {
    pub phrase_id: String,
    pub provider_id: String,
    pub owner: String,
    pub revision: String,
    pub priority: BptimerPriority,
    pub language: BptimerLanguage,
    pub mode: BptimerMode,
    #[serde(default)]
    pub spoken_text: Option<String>,
    #[serde(default)]
    pub seed: Option<u32>,
}

#[derive(Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BptimerPreviewRequest {
    pub text: String,
    pub language: BptimerLanguage,
    pub provider_id: String,
    pub revision: String,
    pub owner: String,
}

#[derive(Clone, Serialize, Type)]
pub struct BptimerGenerated {
    pub phrase: VoicePhraseMeta,
    pub asset: VoiceAssetMeta,
}

#[derive(Serialize)]
struct Speech<'a> {
    text: &'a str,
    language: BptimerLanguage,
    voice: &'static str,
    revision: &'a str,
    priority: BptimerPriority,
    mode: BptimerMode,
    seed: u32,
}

impl BptimerVoices {
    fn validate(&self) -> VoiceResult<()> {
        if self.owner.is_empty()
            || self.owner.len() > 256
            || self.presets.len() > 3
            || self.presets.iter().enumerate().any(|(i, v)| {
                !valid_revision(&v.revision)
                    || self.presets[..i].iter().any(|p| p.language == v.language)
            })
            || self
                .personal
                .as_ref()
                .is_some_and(|p| !valid_revision(&p.revision))
        {
            return Err(VoiceError::validation(
                "response",
                "invalid cloud voice list",
            ));
        }
        Ok(())
    }
    fn check_change(&self, owner: &str, revision: &str) -> VoiceResult<()> {
        if self.owner != owner
            || self
                .personal
                .as_ref()
                .map_or("new", |p| p.revision.as_str())
                != revision
        {
            return Err(changed());
        }
        Ok(())
    }
    fn check(&self, owner: &str, speech: &Speech<'_>) -> VoiceResult<()> {
        let revision = if speech.voice == "personal" {
            self.personal.as_ref().map(|v| v.revision.as_str())
        } else if speech.voice == "preset" {
            self.presets
                .iter()
                .find(|p| p.language == speech.language)
                .map(|p| p.revision.as_str())
        } else {
            return Err(changed());
        };
        if self.owner != owner || revision != Some(speech.revision) {
            return Err(changed());
        }
        Ok(())
    }
}
fn valid_revision(v: &str) -> bool {
    !v.is_empty() && v.len() <= 256 && v != "new" && v.bytes().all(|b| b.is_ascii_graphic())
}
fn selector(id: &str) -> VoiceResult<&'static str> {
    match id {
        CLOUD => Ok("cloud"),
        PERSONAL => Ok("personal"),
        PRESET => Ok("preset"),
        _ => Err(VoiceError::validation("providerId", "unknown cloud voice")),
    }
}
impl Speech<'_> {
    fn validate(&self) -> VoiceResult<()> {
        let len = self.text.chars().count();
        if !valid_revision(self.revision)
            || self.text.trim().is_empty()
            || self.text.chars().any(char::is_control)
            || len
                > match self.mode {
                    BptimerMode::Short if self.voice != "cloud" => 32,
                    _ => 160,
                }
        {
            return Err(VoiceError::Bptimer {
                status: 422,
                retry_after_sec: None,
            });
        }
        Ok(())
    }
}

type ResultDto<T> = Result<T, VoiceCommandError>;
#[tauri::command]
#[specta::specta]
pub async fn voice_bptimer_cloud_voice(
    voice: State<'_, VoiceService>,
    refresh: bool,
) -> ResultDto<BptimerCloudVoice> {
    Ok(voice.sync_cloud_voice(refresh).await?)
}

#[tauri::command]
#[specta::specta]
pub async fn voice_bptimer_voices(voice: State<'_, VoiceService>) -> ResultDto<BptimerVoices> {
    Ok(voice.sync_voices().await?)
}

#[tauri::command]
#[specta::specta]
pub async fn voice_bptimer_upload(
    voice: State<'_, VoiceService>,
    path: String,
    revision: String,
    owner: String,
) -> ResultDto<BptimerVoices> {
    Ok(voice
        .change_voice(Some(PathBuf::from(path)), revision, owner)
        .await?)
}
#[tauri::command]
#[specta::specta]
pub async fn voice_bptimer_delete(
    voice: State<'_, VoiceService>,
    revision: String,
    owner: String,
) -> ResultDto<BptimerVoices> {
    Ok(voice.change_voice(None, revision, owner).await?)
}
#[tauri::command]
#[specta::specta]
pub async fn voice_bptimer_generate(
    voice: State<'_, VoiceService>,
    request: BptimerGenerateRequest,
) -> ResultDto<BptimerGenerated> {
    Ok(voice.generate_bptimer(request).await?)
}
#[tauri::command]
#[specta::specta]
pub async fn voice_bptimer_preview(
    voice: State<'_, VoiceService>,
    request: BptimerPreviewRequest,
) -> ResultDto<HttpProviderTestResult> {
    Ok(voice.preview_bptimer(request).await?)
}
