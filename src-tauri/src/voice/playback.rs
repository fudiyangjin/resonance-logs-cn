//! Cue resolution and the playback entry points of [`VoiceService`]: turns a
//! phrase id into a playable WAV (generated asset or bundled prompt) and hands
//! it to the player worker.

use std::path::PathBuf;
use std::time::{Duration, Instant};

use crate::live::runtime::events::monotonic_now_ms;
use log::warn;

use super::error::{VoiceError, VoiceResult};
use super::models::{CountdownTick, VoiceAssetMeta, VoiceAssetSource, VoiceCueIntent};
use super::now_ms;
use super::player::{QueuedCue, QueuedTick};
use super::service::VoiceService;
use super::types::{AssetId, PhraseId};
use super::{catalog, models, phrase_name, presets, prompts};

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
            | VoiceAssetSource::FineTuned { .. }
            | VoiceAssetSource::Imported { .. }
            | VoiceAssetSource::Http { .. } => Self::CatalogAsset {
                asset_id: asset.id.clone(),
                personal: super::bptimer::is_personal(&asset.source),
            },
        }
    }
}

/// Audio `phrase_id` may play, in preference order: its own active asset,
/// then — for a content-addressed managed phrase — the newest phrases of
/// the same binding slot that have one.
fn playable_candidates(
    catalog: &models::VoiceCatalog,
    phrase_id: &str,
) -> Vec<(String, CueAudioRef)> {
    let own = catalog_audio_ref(catalog, phrase_id).map(|audio| (phrase_id.to_string(), audio));
    let slot = catalog
        .phrases
        .iter()
        .find(|phrase| phrase.id == phrase_id)
        .and_then(|phrase| phrase_name::managed_slot(&phrase.name));
    let siblings = slot
        .map(|slot| phrase_name::slot_siblings(catalog, slot, Some(phrase_id)))
        .unwrap_or_default();
    own.into_iter()
        .chain(siblings.into_iter().filter_map(|phrase| {
            catalog_audio_ref(catalog, &phrase.id).map(|audio| (phrase.id.clone(), audio))
        }))
        .collect()
}

/// Audio countdown digit `n` may play, in preference order: the phrase the
/// voice settings picked for it (`picked[n - 1]`), then its bundled prompt.
/// The bundled prompt is looked up by name: the frontend may have created
/// the phrase before a build that bundles its recording seeded it.
fn tick_candidates(
    catalog: &models::VoiceCatalog,
    picked: &[String],
    n: u8,
) -> Vec<(String, CueAudioRef)> {
    let picked = usize::from(n)
        .checked_sub(1)
        .and_then(|index| picked.get(index))
        .map(String::as_str)
        .filter(|id| !id.is_empty());
    let bundled_name = prompts::countdown_phrase_name(n);
    let bundled = catalog
        .phrases
        .iter()
        .find(|phrase| phrase.name == bundled_name)
        .map(|phrase| phrase.id.as_str());
    picked
        .into_iter()
        .chain(bundled)
        .filter_map(|id| catalog_audio_ref(catalog, id).map(|audio| (id.to_string(), audio)))
        .collect()
}

pub(super) fn catalog_audio_ref(
    catalog: &models::VoiceCatalog,
    phrase_id: &str,
) -> Option<CueAudioRef> {
    let phrase = catalog
        .phrases
        .iter()
        .find(|phrase| phrase.id == phrase_id)?;
    let active_id = phrase.active_asset_id.as_deref()?;
    let asset = catalog
        .assets
        .iter()
        .find(|asset| asset.id == active_id && asset.phrase_id == phrase_id)?;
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

    /// Like [`Self::cue_wav_path`], but while the phrase has no playable
    /// audio yet it falls back to the newest phrase of the same binding slot
    /// that has, so an edited text or a freshly switched loadout keeps its
    /// previous voice until the new audio is generated.
    fn playable_wav_path(&self, phrase_id: &str) -> Option<PathBuf> {
        // Only candidate references are taken under the lock; the file
        // checks happen after it is released.
        let candidates = {
            let catalog = self.inner.catalog.lock();
            playable_candidates(&catalog, phrase_id)
        };
        candidates
            .into_iter()
            .find_map(|(phrase_id, audio)| self.audio_ref_wav_path(&phrase_id, audio))
    }

    /// Resolves `intent.phrase_id` to a generated or bundled WAV and enqueues playback.
    /// Never drops the cue silently: if the phrase is missing, has no
    /// playable asset (and no same-slot predecessor has one), or the asset
    /// file is gone from disk, a short built-in fallback tone plays instead
    /// so a misconfigured or pending rule is still noticeable.
    pub fn enqueue_cue(&self, intent: VoiceCueIntent) {
        if intent
            .countdown
            .as_ref()
            .is_some_and(|round| !round.is_live(monotonic_now_ms()))
        {
            return;
        }
        let wav_path = self.playable_wav_path(&intent.phrase_id);
        if wav_path.is_none() {
            warn!(
                target: "app::voice",
                "rule {} phrase {} has no playable audio; playing fallback tone",
                intent.rule_id, intent.phrase_id
            );
        }
        self.inner.player.enqueue(QueuedCue {
            rule_id: intent.rule_id,
            priority: intent.priority,
            wav_path,
            countdown: intent.countdown,
            stale_at: intent
                .valid_for_ms
                .and_then(|ms| Instant::now().checked_add(Duration::from_millis(ms))),
        });
    }

    /// Plays one countdown digit on the countdown track, over whatever the
    /// cue queue is speaking. Without playable audio it falls back to the
    /// built-in tone, so the beat is still audible.
    pub fn enqueue_tick(&self, tick: CountdownTick) {
        if tick
            .cast
            .as_ref()
            .is_some_and(|digit| !digit.is_current(monotonic_now_ms()))
        {
            return;
        }
        let stale_at = Instant::now().checked_add(Duration::from_millis(tick.valid_for_ms));
        let picked = self.inner.countdown_phrase_ids.lock().clone();
        // Only candidate references are taken under the lock; the file
        // checks happen after it is released.
        let candidates = {
            let catalog = self.inner.catalog.lock();
            tick_candidates(&catalog, &picked, tick.n)
        };
        let wav_path = candidates
            .into_iter()
            .find_map(|(phrase_id, audio)| self.audio_ref_wav_path(&phrase_id, audio));
        self.inner.player.enqueue_tick(QueuedTick {
            countdown: tick.countdown,
            cast: tick.cast,
            priority: tick.priority,
            wav_path,
            stale_at,
        });
    }

    /// Production playback entry point for the frontend (e.g. a minimap
    /// mechanic edge detected client-side): enqueues `phrase_id` through the
    /// same enabled/volume/queue-policy-gated path as rule-triggered cues,
    /// as opposed to `test_trigger`/`preview_asset` which are for the voice
    /// settings UI and validate the asset exists first.
    pub fn enqueue_phrase(&self, phrase_id: &PhraseId, priority: u8) {
        self.enqueue_cue(VoiceCueIntent {
            rule_id: format!("frontend_{}", phrase_id.as_str()),
            phrase_id: phrase_id.as_str().to_string(),
            priority,
            triggered_at_ms: now_ms(),
            countdown: None,
            valid_for_ms: None,
        });
    }

    /// Like [`Self::enqueue_phrase`] but resolves the phrase by its managed
    /// `name` (e.g. `auto:voice:minimapCue:...~h8`), so HUD windows can play
    /// a binding without keeping their own phrase-id cache in sync with the
    /// main window. Until the main window has materialized that name, the
    /// newest phrase of the same binding slot stands in; returns `false`
    /// (and plays nothing) when there is neither.
    pub fn enqueue_phrase_by_name(&self, name: &str, priority: u8) -> bool {
        let phrase_id = {
            let catalog = self.inner.catalog.lock();
            catalog
                .phrases
                .iter()
                .find(|phrase| phrase.name == name)
                .or_else(|| {
                    let slot = phrase_name::managed_slot(name)?;
                    phrase_name::slot_siblings(&catalog, slot, None)
                        .into_iter()
                        .next()
                })
                .map(|phrase| phrase.id.clone())
        };
        let Some(phrase_id) = phrase_id else {
            warn!(target: "app::voice", "no phrase named {name:?}; dropping cue");
            return false;
        };
        self.enqueue_cue(VoiceCueIntent {
            rule_id: format!("frontend_{name}"),
            phrase_id,
            priority,
            triggered_at_ms: now_ms(),
            countdown: None,
            valid_for_ms: None,
        });
        true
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
            wav_path: Some(wav_path),
            countdown: None,
            stale_at: None,
        });
        Ok(())
    }

    pub fn preview_asset(&self, phrase_id: &PhraseId, asset_id: &AssetId) -> VoiceResult<()> {
        // Like cues and same-slot fallbacks, previews must only resolve the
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
            wav_path: Some(wav_path),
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
    fn suspended_clips_cannot_be_previewed_or_used_as_same_slot_fallbacks() {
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
        assert!(playable_candidates(&catalog, "current").is_empty());
        assert!(tick_candidates(&catalog, &["older".into()], 1).is_empty());
        catalog.phrases[1].active_asset_id = Some("retained".into());
        assert!(preview_audio_ref(&catalog, "older", "retained").is_some());
        assert_eq!(playable_candidates(&catalog, "current").len(), 1);
    }

    #[test]
    fn phrase_without_audio_falls_back_to_the_newest_same_slot_phrase_with_audio() {
        let phrases = vec![
            named(
                "current",
                "custom:voice:skill:1420:ready~aaaaaaaa",
                false,
                30,
            ),
            named("older", "auto:voice:skill:1420:ready~bbbbbbbb", true, 10),
            named("newer", "custom:voice:skill:1420:ready~cccccccc", true, 20),
            named(
                "pending",
                "custom:voice:skill:1420:ready~dddddddd",
                false,
                25,
            ),
            named("other", "custom:voice:skill:9:ready~eeeeeeee", true, 99),
            named("hand-made", "机制来了", false, 1),
        ];
        let assets = phrases
            .iter()
            .filter_map(|phrase| phrase.active_asset_id.as_deref())
            .map(|asset| {
                let phrase_id = asset.trim_end_matches("-asset");
                asset_stub(asset, phrase_id, 0)
            })
            .collect();
        let catalog = models::VoiceCatalog {
            phrases,
            assets,
            ..Default::default()
        };

        let ids = |phrase_id: &str| {
            playable_candidates(&catalog, phrase_id)
                .into_iter()
                .map(|(id, _)| id)
                .collect::<Vec<_>>()
        };
        assert_eq!(ids("current"), ["newer", "older"]);
        // A phrase with audio plays its own first.
        assert_eq!(ids("older"), ["older", "newer"]);
        // Hand-made phrases have no slot to fall back within.
        assert!(ids("hand-made").is_empty());
    }

    #[test]
    fn countdown_digit_plays_the_picked_phrase_and_falls_back_to_the_bundled_one() {
        let mut catalog = models::VoiceCatalog::default();
        prompts::seed_catalog(&mut catalog, 1);
        // The user's own "3" has audio; their "2" is not generated yet.
        catalog
            .phrases
            .push(named("own-3", "custom:voice:countdown:3", true, 1));
        catalog
            .phrases
            .push(named("own-2", "custom:voice:countdown:2", false, 1));
        catalog.assets.push(asset_stub("own-3-asset", "own-3", 0));
        let catalog = catalog;
        let bundled = |n: u8| {
            let name = prompts::countdown_phrase_name(n);
            catalog
                .phrases
                .iter()
                .find(|phrase| phrase.name == name)
                .map(|phrase| phrase.id.clone())
                .expect("seeded digit")
        };
        let (bundled_two, bundled_three) = (bundled(2), bundled(3));

        let ids = |picked: &[&str], n: u8| {
            let picked: Vec<String> = picked.iter().map(ToString::to_string).collect();
            tick_candidates(&catalog, &picked, n)
                .into_iter()
                .map(|(id, _)| id)
                .collect::<Vec<_>>()
        };
        let picked = ["", "own-2", "own-3"];
        assert_eq!(
            ids(&picked, 3),
            ["own-3", bundled_three.as_str()],
            "the bundled digit stays behind it in case the file is gone"
        );
        assert_eq!(ids(&picked, 2), [bundled_two.as_str()]);
        assert_eq!(ids(&picked, 1), [bundled(1).as_str()]);
        // Nothing picked: the bundled digits count; digit 0 does not exist.
        assert_eq!(ids(&[], 3), [bundled_three.as_str()]);
        assert!(ids(&picked, 0).is_empty());
        // A digit beyond the picked list.
        assert_eq!(ids(&picked, 4), [bundled(4).as_str()]);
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
