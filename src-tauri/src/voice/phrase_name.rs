//! Content-addressed names of auto-managed voice phrases.
//!
//! A binding's generated phrase is named `{source}:{rule key}[:{variant}]~{h8}`,
//! where `h8` hashes the language and the spoken text. Every distinct text
//! therefore gets its own phrase: loadouts that speak different words for
//! the same subject each keep their audio, and identical texts share one
//! phrase. The frontend builds the same names (`src/lib/voice/phrase-key.ts`)
//! and both sides pin the hash with the same golden vectors. Bundled prompts
//! (`auto:voice:alert:*`, `auto:voice:countdown:*`) keep fixed names: the
//! catalog seeds them. The binding compiler chooses the exact phrase to
//! play, so Rust never picks another language by slot or recency.

use std::borrow::Cow;
use std::collections::HashSet;

use super::models::{VoiceCatalog, VoiceLanguage};

const SOURCE_PREFIXES: [&str; 2] = ["auto:", "custom:"];
const RULE_KEY_PREFIX: &str = "voice:";
/// Rule keys of bundled prompts, which keep fixed names. Every key of the
/// prompt manifest must fall under one of these (pinned by a test in
/// `prompts.rs`); the frontend keeps the same list (`gc.ts`).
const BUNDLED_RULE_KEY_PREFIXES: [&str; 2] = ["voice:alert:", "voice:countdown:"];
const ENTITY_RULE_KEY_PREFIX: &str = "voice:entity:";

/// FNV-1a 32-bit over the UTF-8 of `"{language}\0{text}"`, as 8 lowercase
/// hex digits.
#[must_use]
pub(crate) fn content_hash(text: &str, language: VoiceLanguage) -> String {
    let mut hash: u32 = 0x811c_9dc5;
    for byte in language.as_str().bytes().chain([0]).chain(text.bytes()) {
        hash ^= u32::from(byte);
        hash = hash.wrapping_mul(0x0100_0193);
    }
    format!("{hash:08x}")
}

/// The rule key and variant of a managed name, without its source prefix.
fn managed_key(name: &str) -> Option<&str> {
    SOURCE_PREFIXES
        .iter()
        .find_map(|source| name.strip_prefix(source))
        .filter(|key| key.starts_with(RULE_KEY_PREFIX))
}

/// A managed name from before content addressing (bundled prompts excluded).
fn is_legacy_managed(name: &str) -> bool {
    !name.contains('~')
        && managed_key(name).is_some_and(|key| {
            !BUNDLED_RULE_KEY_PREFIXES
                .iter()
                .any(|prefix| key.starts_with(prefix))
        })
}

/// `legacy` under the current rule key: entity bindings were keyed by the
/// watch entry's scope (`voice:entity:{id}:{self|any}:{event}`) before one
/// entry per monster id owned them (`voice:entity:{id}:{event}`).
fn current_rule_name(legacy: &str) -> Cow<'_, str> {
    let Some((source, key)) = SOURCE_PREFIXES
        .iter()
        .find_map(|source| Some((*source, legacy.strip_prefix(source)?)))
    else {
        return Cow::Borrowed(legacy);
    };
    let Some(rest) = key.strip_prefix(ENTITY_RULE_KEY_PREFIX) else {
        return Cow::Borrowed(legacy);
    };
    let mut parts = rest.splitn(3, ':');
    match (parts.next(), parts.next(), parts.next()) {
        (Some(monster_id), Some("self" | "any"), Some(event)) => Cow::Owned(format!(
            "{source}{ENTITY_RULE_KEY_PREFIX}{monster_id}:{event}"
        )),
        _ => Cow::Borrowed(legacy),
    }
}

/// Renames managed phrases from before content addressing to the name
/// their current text gets now (under the current rule key), keeping ids
/// and audio, so every binding whose text did not change finds its phrase
/// again. A phrase whose new name another phrase already holds keeps its
/// old name; it then shows up as unused. Idempotent. Returns how many
/// phrases were renamed.
pub(crate) fn migrate_to_content_names(catalog: &mut VoiceCatalog) -> usize {
    let mut taken: HashSet<String> = catalog
        .phrases
        .iter()
        .map(|phrase| phrase.name.clone())
        .collect();
    let mut renamed = 0;
    for phrase in &mut catalog.phrases {
        // Unpinned custom digits once shared one slot across all locales.
        // Preserve the Chinese key and move the other two to their own slots.
        let next = if phrase.language != VoiceLanguage::ZhCn
            && phrase
                .name
                .strip_prefix("custom:voice:countdown:")
                .is_some_and(|digit| digit.parse::<u8>().is_ok())
        {
            format!("{}:{}", phrase.name, phrase.language.as_str())
        } else if is_legacy_managed(&phrase.name)
            || (phrase.name.starts_with("custom:voice:alert:") && !phrase.name.contains('~'))
        {
            format!(
                "{}~{}",
                current_rule_name(&phrase.name),
                content_hash(&phrase.text, phrase.language)
            )
        } else {
            continue;
        };
        if taken.insert(next.clone()) {
            phrase.name = next;
            renamed += 1;
        }
    }
    renamed
}

#[cfg(test)]
mod tests {
    use super::super::models::VoicePhraseMeta;
    use super::*;

    fn phrase(id: &str, name: &str, text: &str, updated_at_ms: i64) -> VoicePhraseMeta {
        VoicePhraseMeta {
            id: id.to_string(),
            name: name.to_string(),
            text: text.to_string(),
            language: VoiceLanguage::ZhCn,
            active_asset_id: None,
            updated_at_ms,
        }
    }

    #[test]
    fn content_hash_matches_the_frontend_golden_vectors() {
        // Same vectors as `src/lib/voice/phrase-key.test.ts`.
        assert_eq!(content_hash("", VoiceLanguage::ZhCn), "0f03554a");
        assert_eq!(
            content_hash("镰车还有5秒消失", VoiceLanguage::ZhCn),
            "76ddfb4a"
        );
        assert_eq!(
            content_hash("镰车还有3秒消失", VoiceLanguage::ZhCn),
            "bbf8b0a8"
        );
        assert_eq!(content_hash("Ready check", VoiceLanguage::EnUs), "1295c939");
        assert_eq!(content_hash("準備完了", VoiceLanguage::JaJp), "849889d1");
    }

    #[test]
    fn migrates_custom_prompts_without_renaming_the_bundled_ones() {
        let mut catalog = VoiceCatalog::default();
        let mut digit = phrase("owned", "custom:voice:countdown:1", "いち", 1);
        digit.language = VoiceLanguage::JaJp;
        catalog.phrases = vec![
            digit,
            phrase("custom", "custom:voice:alert:matchReady", "方便", 1),
            phrase("builtin", "auto:voice:alert:matchReady", "匹配成功", 1),
        ];
        assert_eq!(migrate_to_content_names(&mut catalog), 2);
        assert_eq!(catalog.phrases[0].name, "custom:voice:countdown:1:jaJp");
        assert!(
            catalog.phrases[1]
                .name
                .starts_with("custom:voice:alert:matchReady~")
        );
        assert_eq!(catalog.phrases[2].name, "auto:voice:alert:matchReady");
        assert_eq!(migrate_to_content_names(&mut catalog), 0);
    }

    #[test]
    fn migration_renames_legacy_managed_names_once_and_skips_the_rest() {
        let mut catalog = VoiceCatalog {
            phrases: vec![
                phrase("skill", "auto:voice:skill:1420:ready", "技能就绪", 1),
                phrase("tier", "custom:voice:buff:101:lost:tier3", "", 1),
                phrase("alert", "auto:voice:alert:matchReady", "匹配成功", 1),
                phrase("mine", "机制来了", "机制来了", 1),
                phrase("done", "auto:voice:buff:1:gained~12345678", "x", 1),
                phrase("digit", "auto:voice:countdown:3", "三", 1),
            ],
            ..VoiceCatalog::default()
        };
        assert_eq!(migrate_to_content_names(&mut catalog), 2);
        let skill_hash = content_hash("技能就绪", VoiceLanguage::ZhCn);
        let names: Vec<&str> = catalog
            .phrases
            .iter()
            .map(|phrase| phrase.name.as_str())
            .collect();
        assert_eq!(
            names,
            [
                format!("auto:voice:skill:1420:ready~{skill_hash}").as_str(),
                "custom:voice:buff:101:lost:tier3~0f03554a",
                "auto:voice:alert:matchReady",
                "机制来了",
                "auto:voice:buff:1:gained~12345678",
                "auto:voice:countdown:3",
            ]
        );
        assert_eq!(migrate_to_content_names(&mut catalog), 0);
    }

    #[test]
    fn migration_drops_the_entity_scope_and_skips_taken_names() {
        let mut catalog = VoiceCatalog {
            phrases: vec![
                phrase(
                    "self",
                    "custom:voice:entity:179901:self:expiring",
                    "镰车还有5秒消失",
                    1,
                ),
                // The other scope's copy of the same text: its new name is taken.
                phrase(
                    "any",
                    "custom:voice:entity:179901:any:expiring",
                    "镰车还有5秒消失",
                    2,
                ),
                phrase(
                    "other",
                    "auto:voice:entity:179901:any:expiring",
                    "镰车还有3秒消失",
                    3,
                ),
            ],
            ..VoiceCatalog::default()
        };
        assert_eq!(migrate_to_content_names(&mut catalog), 2);
        let names: Vec<&str> = catalog
            .phrases
            .iter()
            .map(|phrase| phrase.name.as_str())
            .collect();
        assert_eq!(
            names,
            [
                "custom:voice:entity:179901:expiring~76ddfb4a",
                "custom:voice:entity:179901:any:expiring",
                "auto:voice:entity:179901:expiring~bbf8b0a8",
            ]
        );
        assert_eq!(migrate_to_content_names(&mut catalog), 0);
    }
}
