//! The equippable fantasies (resonance skills), generated from
//! `SkillAoyiTable` by `StarResonanceTool/scripts/extract_fantasy_skills.py` into
//! `meter-data/FantasySkillTable.json`.
//!
//! The server reports everything about a fantasy by its skill id: a cast is
//! `AttrSkillId` (or the local cast request) carrying it, a character's two
//! equipped fantasies and their remodel stages sit in `AttrSkillLevelIdList`,
//! and a buff the character applies names it as its source config.
//!
//! The table also holds each fantasy's cooldown per remodel stage, which is
//! what a teammate's fantasy cooldown is derived from.

use std::sync::LazyLock;

const FANTASY_SKILL_TABLE_JSON: &str = include_str!("../../meter-data/FantasySkillTable.json");

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct FantasyRow {
    skill_id: i32,
    /// Cooldown at remodel stage 0, 1, … in milliseconds; per charge for a
    /// multi-charge fantasy. 0 when the cooldown is not time-driven.
    cooldown_ms: Box<[i32]>,
    #[serde(default)]
    max_charges: Option<u8>,
}

/// Ascending by skill id, as the generator writes it.
static FANTASY_ROWS: LazyLock<Box<[FantasyRow]>> = LazyLock::new(|| {
    let rows: Box<[FantasyRow]> = serde_json::from_str(FANTASY_SKILL_TABLE_JSON)
        .expect("fantasy skill table must be valid JSON");
    debug_assert!(
        rows.windows(2)
            .all(|pair| pair[0].skill_id < pair[1].skill_id)
    );
    rows
});

fn row_index(skill_id: i32) -> Option<usize> {
    FANTASY_ROWS
        .binary_search_by_key(&skill_id, |row| row.skill_id)
        .ok()
}

/// A skill id known to be a fantasy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct FantasySkill(i32);

impl FantasySkill {
    #[must_use]
    pub fn new(skill_id: i32) -> Option<Self> {
        row_index(skill_id).map(|_| Self(skill_id))
    }

    fn row(self) -> &'static FantasyRow {
        &FANTASY_ROWS[row_index(self.0).expect("constructed from the table")]
    }

    /// Cooldown at remodel `stage` (per charge for a multi-charge fantasy);
    /// a stage past the table reads as the last one. 0 when the cooldown
    /// cannot be timed.
    #[must_use]
    pub fn cooldown_ms(self, stage: u8) -> i32 {
        let cooldowns = &self.row().cooldown_ms;
        cooldowns
            .get(usize::from(stage))
            .or_else(|| cooldowns.last())
            .copied()
            .unwrap_or_default()
    }

    /// Charges of a multi-charge fantasy.
    #[must_use]
    pub fn max_charges(self) -> Option<u8> {
        self.row().max_charges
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
        assert_eq!(FANTASY_ROWS.len(), 103);
        // 3925 summons nothing; the old summon-marker chain never saw it.
        assert_eq!(FantasySkill::new(3925).map(FantasySkill::id), Some(3925));
        assert_eq!(FantasySkill::new(3021), None, "duty skill");
        assert_eq!(FantasySkill::new(1601), None, "class skill");
    }

    fn fantasy(skill_id: i32) -> FantasySkill {
        FantasySkill::new(skill_id).expect("fantasy")
    }

    #[test]
    fn s5_uses_the_new_skill_ids_without_a_season_check() {
        for id in 3701..=3705 {
            let skill = fantasy(id);
            assert_eq!(skill.cooldown_ms(0), 120_000);
            assert_eq!(skill.cooldown_ms(5), 80_000);
            assert_eq!(FantasySkill::from_source_config(id * 100 + 1), Some(skill));
        }
        for id in [3893, 3895, 3897] {
            assert_eq!(FantasySkill::new(id), None, "transformation variant");
        }
    }

    #[test]
    fn local_and_teammate_fantasy_charge_counts_match() {
        use crate::live::projections::skill_cd::skill_charge;

        for row in FANTASY_ROWS.iter() {
            let local = skill_charge(row.skill_id).and_then(|charge| charge.max_charges);
            assert_eq!(
                local.unwrap_or(1),
                row.max_charges.unwrap_or(1),
                "fantasy {}",
                row.skill_id
            );
        }
        for id in [3701, 3703, 3704, 3714] {
            assert_eq!(fantasy(id).max_charges(), Some(2));
        }
    }

    #[test]
    fn cooldown_shortens_with_the_remodel_stage() {
        let decree = fantasy(3921);
        assert_eq!(decree.cooldown_ms(0), 150_000);
        assert_eq!(decree.cooldown_ms(3), 125_000);
        assert_eq!(decree.cooldown_ms(5), 100_000);
        assert_eq!(decree.cooldown_ms(9), 100_000, "past the table is the last");
        assert_eq!(decree.max_charges(), None);
        assert_eq!(
            fantasy(3910).cooldown_ms(5),
            60_000,
            "60 s fantasies keep it"
        );
    }

    #[test]
    fn charged_fantasies_shorten_each_charge() {
        let spirit = fantasy(3948);
        assert_eq!(spirit.max_charges(), Some(2));
        assert_eq!(spirit.cooldown_ms(0), 120_000);
        assert_eq!(spirit.cooldown_ms(5), 80_000);
        assert_eq!(fantasy(3998).max_charges(), Some(3));
        assert_eq!(fantasy(3999).cooldown_ms(5), 0, "not time-driven");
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
