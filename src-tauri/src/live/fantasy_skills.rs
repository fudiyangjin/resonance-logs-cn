//! The equippable fantasies (resonance skills), generated from
//! `SkillAoyiTable` by `scripts/extract_fantasy_skills.py` into
//! `meter-data/FantasySkillTable.json`.
//!
//! The server reports everything about a fantasy by its skill id: a cast is
//! `AttrSkillId` (or the local cast request) carrying it, a character's two
//! equipped fantasies and their remodel stages sit in `AttrSkillLevelIdList`,
//! and a buff the character applies names it as its source config.

use std::sync::LazyLock;

const FANTASY_SKILL_TABLE_JSON: &str = include_str!("../../meter-data/FantasySkillTable.json");

/// Ascending, as the generator writes it.
static FANTASY_SKILL_IDS: LazyLock<Box<[i32]>> = LazyLock::new(|| {
    let ids: Box<[i32]> = serde_json::from_str(FANTASY_SKILL_TABLE_JSON)
        .expect("fantasy skill table must be valid JSON");
    debug_assert!(ids.windows(2).all(|pair| pair[0] < pair[1]));
    ids
});

/// A skill id known to be a fantasy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct FantasySkill(i32);

impl FantasySkill {
    #[must_use]
    pub fn new(skill_id: i32) -> Option<Self> {
        FANTASY_SKILL_IDS
            .binary_search(&skill_id)
            .is_ok()
            .then_some(Self(skill_id))
    }

    /// The fantasy a buff's source config names: the skill itself, or one of
    /// its sub-skills (`skill_id * 100 + n`).
    #[must_use]
    pub fn from_source_config(config_id: i32) -> Option<Self> {
        Self::new(config_id).or_else(|| Self::new(config_id / 100))
    }

    #[must_use]
    pub const fn id(self) -> i32 {
        self.0
    }
}

/// Monster ids of the entities fantasies summon. A summon carries its
/// fantasy's remodel stage as `AttrSkillRemodelLevel`; class-skill summons
/// carry that attribute too, so the id range is what tells them apart.
#[must_use]
pub const fn is_summon_monster(monster_id: i32) -> bool {
    monster_id >= 3_000_000 && monster_id <= 3_009_999
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn table_lists_every_fantasy_including_non_summoning_ones() {
        assert_eq!(FANTASY_SKILL_IDS.len(), 87);
        // 3925 summons nothing; the old summon-marker chain never saw it.
        assert_eq!(FantasySkill::new(3925).map(FantasySkill::id), Some(3925));
        assert_eq!(FantasySkill::new(3021), None, "duty skill");
        assert_eq!(FantasySkill::new(1601), None, "class skill");
    }

    #[test]
    fn source_config_resolves_the_fantasy_or_its_sub_skill() {
        assert_eq!(
            FantasySkill::from_source_config(3950),
            FantasySkill::new(3950)
        );
        assert_eq!(
            FantasySkill::from_source_config(390_301),
            FantasySkill::new(3903)
        );
        assert_eq!(FantasySkill::from_source_config(2_110_064), None);
        assert_eq!(FantasySkill::from_source_config(0), None);
    }

    #[test]
    fn summon_range_excludes_class_summons() {
        assert!(is_summon_monster(3_000_064));
        assert!(!is_summon_monster(3_100_002));
    }
}
