//! Cue resolution and the playback entry points of [`VoiceService`]: turns a
//! phrase id into a playable WAV (generated asset or bundled prompt) and hands
//! it to the player worker.

use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use crate::live::runtime::events::monotonic_now_ms;
use log::warn;

use super::error::{VoiceError, VoiceResult};
use super::models::{
    CountdownPhraseIdsByLanguage, CountdownTick, MinimapVoiceCue, PlaybackBinding, PlaybackGuard,
    VoiceAssetMeta, VoiceAssetSource, VoiceCueIntent, VoiceLanguage, VoiceRuntimeSnapshot,
};
use super::now_ms;
use super::player::{QueuedCue, QueuedTick};
use super::service::VoiceService;
use super::types::{AssetId, PhraseId};
use super::{catalog, models, presets, prompts};

pub(super) const PREVIEW_RULE_ID: &str = "__preview__";

pub(super) const TEST_TRIGGER_PRIORITY: u8 = 200;

pub(super) const PREVIEW_PRIORITY: u8 = 255;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum CueAudioRef {
    CatalogAsset {
        asset_id: String,
        personal: bool,
    },
    BundledPrompt {
        key: String,
        locale: presets::VoicePresetLocale,
    },
}

impl CueAudioRef {
    fn from_asset(asset: &VoiceAssetMeta) -> Self {
        match &asset.source {
            VoiceAssetSource::BundledPrompt { key, locale, .. } => Self::BundledPrompt {
                key: key.clone(),
                locale: *locale,
            },
            VoiceAssetSource::CloneProfile { .. }
            | VoiceAssetSource::LegacySynthesized
            | VoiceAssetSource::Imported { .. }
            | VoiceAssetSource::Http { .. } => Self::CatalogAsset {
                asset_id: asset.id.clone(),
                personal: super::bptimer::is_personal(&asset.source),
            },
        }
    }
}

/// Small runtime index changed by settings sync, never by overlay windows.
#[derive(Default)]
pub(super) struct PlaybackBindings {
    digits: CountdownPhraseIdsByLanguage,
    minimap: HashMap<String, (MinimapVoiceCue, PlaybackBinding)>,
}

impl PlaybackBindings {
    fn apply(&mut self, snapshot: &VoiceRuntimeSnapshot) {
        self.digits
            .clone_from(&snapshot.countdown_phrase_ids_by_language);
        self.minimap
            .retain(|id, (cue, _)| snapshot.minimap_cues.get(id) == Some(cue));
        for (id, cue) in &snapshot.minimap_cues {
            if !cue.phrase_id.is_empty() && !self.minimap.contains_key(id) {
                self.minimap
                    .insert(id.clone(), (cue.clone(), PlaybackBinding::default()));
            }
        }
    }

    fn digit(&self, n: u8, language: VoiceLanguage) -> Option<&str> {
        self.digits
            .for_language(language)
            .get(usize::from(n).checked_sub(1)?)
            .map(String::as_str)
            .filter(|id| !id.is_empty())
    }

    fn minimap_cue(&self, id: &str) -> Option<VoiceCueIntent> {
        let (cue, owner) = self.minimap.get(id)?;
        Some(VoiceCueIntent {
            rule_id: format!("minimap_{id}"),
            phrase_id: cue.phrase_id.clone(),
            language: Some(cue.language),
            guard: owner.guard(),
            priority: cue.priority,
            triggered_at_ms: now_ms(),
            countdown: None,
            valid_for_ms: None,
        })
    }
}

pub(super) fn catalog_audio_ref(
    catalog: &models::VoiceCatalog,
    phrase_id: &str,
) -> Option<CueAudioRef> {
    exact_audio_ref(catalog, phrase_id, None)
}

/// Same-language editing fallbacks are selected by the binding compiler.
/// Never substitute a slot sibling at playback time.
fn exact_audio_ref(
    catalog: &models::VoiceCatalog,
    phrase_id: &str,
    expected: Option<VoiceLanguage>,
) -> Option<CueAudioRef> {
    let phrase = catalog
        .phrases
        .iter()
        .find(|phrase| phrase.id == phrase_id)?;
    if expected.is_some_and(|language| language != phrase.language) {
        return None;
    }
    let active_id = phrase.active_asset_id.as_deref()?;
    let asset = catalog
        .assets
        .iter()
        .find(|asset| asset.id == active_id && asset.phrase_id == phrase_id)?;
    if !asset.matches_language(phrase) {
        return None;
    }
    Some(CueAudioRef::from_asset(asset))
}

fn preview_audio_ref(
    catalog: &models::VoiceCatalog,
    phrase_id: &str,
    asset_id: &str,
) -> Option<CueAudioRef> {
    catalog.phrases.iter().find(|phrase| {
        phrase.id == phrase_id && phrase.active_asset_id.as_deref() == Some(asset_id)
    })?;
    catalog_audio_ref(catalog, phrase_id)
}

impl VoiceService {
    pub(super) fn cue_audio_ref(&self, phrase_id: &str) -> Option<CueAudioRef> {
        let catalog = self.inner.catalog.lock();
        catalog_audio_ref(&catalog, phrase_id)
    }

    pub(super) fn audio_ref_wav_path(
        &self,
        phrase_id: &str,
        audio_ref: CueAudioRef,
    ) -> Option<PathBuf> {
        match audio_ref {
            CueAudioRef::CatalogAsset { asset_id, personal } => {
                if personal && self.inner.bptimer.previous_identity_revoked() {
                    return None;
                }
                let path = catalog::asset_wav_path(&self.inner.voice_root, phrase_id, &asset_id);
                path.is_file().then_some(path)
            }
            CueAudioRef::BundledPrompt { key, locale } => {
                match prompts::resolve_prompt_path(&self.inner.app_handle, &key, locale) {
                    Ok(path) => Some(path),
                    Err(error) => {
                        warn!(
                            target: "app::voice",
                            "failed to resolve bundled prompt {key}: {error}"
                        );
                        None
                    }
                }
            }
        }
    }

    pub(super) fn cue_wav_path(&self, phrase_id: &str) -> Option<PathBuf> {
        self.audio_ref_wav_path(phrase_id, self.cue_audio_ref(phrase_id)?)
    }

    pub(crate) fn set_playback_bindings(&self, snapshot: &VoiceRuntimeSnapshot) {
        self.inner.playback_bindings.lock().apply(snapshot);
    }

    /// Missing or unverified speech stays silent. A binding can change while
    /// the WAV is being opened, so the worker also checks the guard.
    pub(crate) fn enqueue_cue(&self, intent: VoiceCueIntent) -> bool {
        if !intent.guard.is_current()
            || intent.phrase_id.is_empty()
            || intent
                .countdown
                .as_ref()
                .is_some_and(|round| !round.is_live(monotonic_now_ms()))
        {
            return false;
        }
        let audio = exact_audio_ref(
            &self.inner.catalog.lock(),
            &intent.phrase_id,
            intent.language,
        );
        let Some(wav_path) =
            audio.and_then(|audio| self.audio_ref_wav_path(&intent.phrase_id, audio))
        else {
            intent.guard.set_phrase_available(false);
            return false;
        };
        self.inner.player.enqueue(QueuedCue {
            rule_id: intent.rule_id,
            priority: intent.priority,
            wav_path,
            guard: intent.guard,
            countdown: intent.countdown,
            stale_at: intent
                .valid_for_ms
                .and_then(|ms| Instant::now().checked_add(Duration::from_millis(ms))),
        });
        true
    }

    /// A missing custom digit falls back only to the same language's WAV.
    /// The bundled digit is independent of the catalog's fixed-name phrase.
    pub fn enqueue_tick(&self, tick: CountdownTick) {
        if !tick.guard.can_count_down()
            || tick
                .cast
                .as_ref()
                .is_some_and(|digit| !digit.is_current(monotonic_now_ms()))
        {
            return;
        }
        let stale_at = Instant::now().checked_add(Duration::from_millis(tick.valid_for_ms));
        let picked = self
            .inner
            .playback_bindings
            .lock()
            .digit(tick.n, tick.language)
            .map(str::to_owned);
        let path = picked
            .and_then(|id| {
                let audio = exact_audio_ref(&self.inner.catalog.lock(), &id, Some(tick.language))?;
                self.audio_ref_wav_path(&id, audio)
            })
            .or_else(|| {
                prompts::countdown_path(&self.inner.app_handle, tick.n, tick.language).ok()
            });
        let Some(wav_path) = path else { return };
        self.inner.player.enqueue_tick(QueuedTick {
            countdown: tick.countdown,
            cast: tick.cast,
            priority: tick.priority,
            guard: tick.guard,
            wav_path,
            stale_at,
        });
    }

    pub fn preview_countdown_digit(&self, digit: u8, language: VoiceLanguage) -> VoiceResult<()> {
        let path = prompts::countdown_path(&self.inner.app_handle, digit, language)?;
        self.play_preview_file(path);
        Ok(())
    }

    pub fn enqueue_minimap_cue(&self, cue_id: &str) -> bool {
        let cue = self.inner.playback_bindings.lock().minimap_cue(cue_id);
        cue.is_some_and(|cue| self.enqueue_cue(cue))
    }

    pub fn enqueue_phrase(&self, phrase_id: &PhraseId, priority: u8) {
        self.enqueue_exact(phrase_id.as_str().to_owned(), priority);
    }

    pub fn enqueue_phrase_by_name(&self, name: &str, priority: u8) -> bool {
        let id = self
            .inner
            .catalog
            .lock()
            .phrases
            .iter()
            .find(|phrase| phrase.name == name)
            .map(|phrase| phrase.id.clone());
        id.is_some_and(|id| self.enqueue_exact(id, priority))
    }

    fn enqueue_exact(&self, phrase_id: String, priority: u8) -> bool {
        self.enqueue_cue(VoiceCueIntent {
            rule_id: format!("frontend_{phrase_id}"),
            phrase_id,
            language: None,
            guard: PlaybackGuard::default(),
            priority,
            triggered_at_ms: now_ms(),
            countdown: None,
            valid_for_ms: None,
        })
    }

    pub fn test_trigger(&self, phrase_id: &PhraseId) -> VoiceResult<()> {
        let Some(wav_path) = self.cue_wav_path(phrase_id.as_str()) else {
            return Err(VoiceError::not_found(
                "active phrase asset",
                phrase_id.to_string(),
            ));
        };
        self.inner.player.enqueue(QueuedCue {
            rule_id: PREVIEW_RULE_ID.to_string(),
            priority: TEST_TRIGGER_PRIORITY,
            wav_path,
            guard: PlaybackGuard::default(),
            countdown: None,
            stale_at: None,
        });
        Ok(())
    }

    pub fn preview_asset(&self, phrase_id: &PhraseId, asset_id: &AssetId) -> VoiceResult<()> {
        // Like cues, previews must only resolve the
        // active clip. A suspended personal WAV remains on disk by design.
        let audio_ref = preview_audio_ref(
            &self.inner.catalog.lock(),
            phrase_id.as_str(),
            asset_id.as_str(),
        )
        .ok_or_else(|| VoiceError::not_found("voice asset", asset_id.to_string()))?;
        let Some(wav_path) = self.audio_ref_wav_path(phrase_id.as_str(), audio_ref) else {
            return Err(VoiceError::not_found("asset WAV", asset_id.to_string()));
        };
        self.play_preview_file(wav_path);
        Ok(())
    }

    /// Plays `wav_path` at preview priority; also used for uncataloged
    /// takes such as an HTTP provider test.
    pub(super) fn play_preview_file(&self, wav_path: PathBuf) {
        self.inner.player.enqueue(QueuedCue {
            rule_id: PREVIEW_RULE_ID.to_string(),
            priority: PREVIEW_PRIORITY,
            wav_path,
            guard: PlaybackGuard::default(),
            countdown: None,
            stale_at: None,
        });
    }

    pub fn stop_playback(&self) {
        self.inner.player.stop_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::voice::test_support::*;

    fn named(id: &str, name: &str, audio: bool, updated_at_ms: i64) -> models::VoicePhraseMeta {
        let asset = format!("{id}-asset");
        models::VoicePhraseMeta {
            name: name.to_string(),
            updated_at_ms,
            ..phrase_stub(id, audio.then_some(asset.as_str()))
        }
    }

    #[test]
    fn unavailable_phrases_never_borrow_same_slot_audio() {
        let mut catalog = models::VoiceCatalog {
            phrases: vec![
                named(
                    "current",
                    "custom:voice:skill:1420:ready~aaaaaaaa",
                    false,
                    30,
                ),
                named("older", "auto:voice:skill:1420:ready~bbbbbbbb", false, 10),
            ],
            assets: vec![asset_stub("retained", "older", 10)],
            ..Default::default()
        };
        assert!(preview_audio_ref(&catalog, "older", "retained").is_none());
        assert!(catalog_audio_ref(&catalog, "current").is_none());
        catalog.phrases[1].active_asset_id = Some("retained".into());
        assert!(preview_audio_ref(&catalog, "older", "retained").is_some());
        assert!(catalog_audio_ref(&catalog, "current").is_none());
    }

    #[test]
    fn a_language_mismatch_blocks_even_an_exact_id_or_preview() {
        let mut catalog = models::VoiceCatalog {
            phrases: vec![named("id", "short phrase", true, 30)],
            assets: vec![asset_stub("id-asset", "id", 10)],
            ..Default::default()
        };
        assert!(exact_audio_ref(&catalog, "id", Some(VoiceLanguage::JaJp)).is_none());
        catalog.assets[0].synthesis_language = Some(VoiceLanguage::JaJp);
        assert!(preview_audio_ref(&catalog, "id", "id-asset").is_none());
        catalog.phrases[0].language = VoiceLanguage::JaJp;
        assert!(exact_audio_ref(&catalog, "id", Some(VoiceLanguage::JaJp)).is_some());
    }

    #[test]
    fn legacy_cloud_templates_are_silent_but_compatible_recordings_can_play() {
        let mut asset = asset_stub("id-asset", "id", 10);
        asset.model_version = "bptimer-tts-v1".into();
        asset.source = VoiceAssetSource::Http {
            provider_id: "bptimer-cloud".into(),
            config_fingerprint: "old".into(),
        };
        let mut catalog = models::VoiceCatalog {
            phrases: vec![named("id", "auto:voice:buff:42:gained~aaaaaaaa", true, 30)],
            assets: vec![asset],
            ..Default::default()
        };
        // A legacy active id may survive a catalog repair.
        assert!(catalog_audio_ref(&catalog, "id").is_none());
        assert!(preview_audio_ref(&catalog, "id", "id-asset").is_none());
        catalog.phrases[0].name = "custom:voice:buff:42:gained~aaaaaaaa".into();
        assert!(catalog_audio_ref(&catalog, "id").is_some());
        catalog.phrases[0].name = "auto:voice:buff:42:gained~aaaaaaaa".into();
        catalog.assets[0].source = VoiceAssetSource::Imported {
            sha256: "a".repeat(64),
            original_file_name: "original.wav".into(),
        };
        assert!(exact_audio_ref(&catalog, "id", Some(VoiceLanguage::ZhCn)).is_some());
        assert!(exact_audio_ref(&catalog, "id", Some(VoiceLanguage::JaJp)).is_none());
    }

    #[test]
    fn countdown_choices_do_not_cross_language_boundaries() {
        let mut bindings = PlaybackBindings::default();
        let mut snapshot = VoiceRuntimeSnapshot::default();
        snapshot.countdown_phrase_ids = vec!["legacy".into()];
        snapshot.countdown_phrase_ids_by_language.zh_cn = vec!["cn1".into(), "cn2".into()];
        snapshot.countdown_phrase_ids_by_language.ja_jp = vec!["".into(), "jp2".into()];
        bindings.apply(&snapshot);
        assert_eq!(bindings.digit(2, VoiceLanguage::ZhCn), Some("cn2"));
        assert_eq!(bindings.digit(2, VoiceLanguage::JaJp), Some("jp2"));
        assert_eq!(bindings.digit(1, VoiceLanguage::JaJp), None);
        assert_eq!(bindings.digit(1, VoiceLanguage::EnUs), None);
        assert_eq!(bindings.digit(0, VoiceLanguage::ZhCn), None);
        assert_eq!(bindings.digit(11, VoiceLanguage::ZhCn), None);
    }

    #[test]
    fn minimap_edges_use_the_current_snapshot_and_revoke_old_audio() {
        let mut bindings = PlaybackBindings::default();
        let mut snapshot = VoiceRuntimeSnapshot::default();
        let cue = MinimapVoiceCue {
            phrase_id: "cn".into(),
            language: VoiceLanguage::ZhCn,
            priority: 7,
        };
        snapshot.minimap_cues.insert("fire".into(), cue.clone());
        snapshot.minimap_cues.insert("ice".into(), cue);
        bindings.apply(&snapshot);
        let fire = bindings.minimap_cue("fire").unwrap();
        let ice = bindings.minimap_cue("ice").unwrap();
        assert_eq!(fire.priority, 7);
        snapshot.minimap_cues.remove("fire");
        bindings.apply(&snapshot);
        assert!(!fire.guard.is_current());
        assert!(ice.guard.is_current());
        assert!(bindings.minimap_cue("fire").is_none());
        snapshot.minimap_cues.insert(
            "fire".into(),
            MinimapVoiceCue {
                phrase_id: "jp".into(),
                language: VoiceLanguage::JaJp,
                priority: 7,
            },
        );
        bindings.apply(&snapshot);
        let current = bindings.minimap_cue("fire").unwrap();
        assert_eq!(current.phrase_id, "jp");
        assert_eq!(current.language, Some(VoiceLanguage::JaJp));
        assert!(!fire.guard.is_current());
    }

    #[test]
    fn only_personal_refs_require_a_current_credential() {
        let mut clip = asset_stub("saved", "phrase", 1);
        for (provider, personal) in [
            ("bptimer-personal", true),
            ("bptimer-cloud", false),
            ("bptimer-preset", false),
            ("http_custom", false),
        ] {
            clip.source = VoiceAssetSource::Http {
                provider_id: provider.into(),
                config_fingerprint: "fingerprint".into(),
            };
            assert_eq!(
                CueAudioRef::from_asset(&clip),
                CueAudioRef::CatalogAsset {
                    asset_id: "saved".into(),
                    personal,
                }
            );
        }
    }

    #[test]
    fn catalog_audio_ref_distinguishes_bundled_and_generated_assets() {
        let catalog = models::VoiceCatalog {
            phrases: vec![
                phrase_stub("builtin-phrase", Some("builtin-asset")),
                phrase_stub("generated-phrase", Some("generated-asset")),
            ],
            assets: vec![
                VoiceAssetMeta {
                    id: "builtin-asset".into(),
                    phrase_id: "builtin-phrase".into(),
                    source: VoiceAssetSource::BundledPrompt {
                        key: "voice:alert:matchReady".into(),
                        locale: presets::VoicePresetLocale::ZhCn,
                        revision: 1,
                    },
                    ..VoiceAssetMeta::default()
                },
                VoiceAssetMeta {
                    id: "generated-asset".into(),
                    phrase_id: "generated-phrase".into(),
                    source: VoiceAssetSource::CloneProfile {
                        profile_id: "profile-1".into(),
                    },
                    ..VoiceAssetMeta::default()
                },
            ],
            ..Default::default()
        };

        assert_eq!(
            catalog_audio_ref(&catalog, "builtin-phrase"),
            Some(CueAudioRef::BundledPrompt {
                key: "voice:alert:matchReady".into(),
                locale: presets::VoicePresetLocale::ZhCn,
            })
        );
        assert_eq!(
            catalog_audio_ref(&catalog, "generated-phrase"),
            Some(CueAudioRef::CatalogAsset {
                asset_id: "generated-asset".into(),
                personal: false,
            })
        );
    }
}
