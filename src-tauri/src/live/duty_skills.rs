//! Cooldown rules of the 20 duty skills, generated from the client tables by
//! `StarResonanceTool/scripts/extract_duty_skills.py` into `meter-data/DutySkillTable.json`.
//!
//! Duty skills carry the "not affected by cooldown effects" tag (103), so a
//! cooldown depends only on the skill and its combat level. That is what lets
//! a teammate's cooldown be derived from an observed cast.

use std::collections::HashMap;
use std::sync::LazyLock;

const DUTY_SKILL_TABLE_JSON: &str = include_str!("../../meter-data/DutySkillTable.json");

/// Charges of a multi-charge duty skill (3612 Unyielding Spirit).
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Charges {
    pub max: u8,
    pub per_charge_ms: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DutySkill {
    skill_id: i32,
    /// Cooldown of combat level 1, 2, … in milliseconds.
    cooldown_ms: Box<[i32]>,
    #[serde(default)]
    charges: Option<Charges>,
}

impl DutySkill {
    /// Cooldown at `level`. An unknown level (0) reads as level 1, the
    /// longest; a level past the table reads as the last one.
    #[must_use]
    pub fn cooldown_ms(&self, level: u8) -> i32 {
        let index = usize::from(level.max(1)) - 1;
        self.cooldown_ms
            .get(index)
            .or_else(|| self.cooldown_ms.last())
            .copied()
            .unwrap_or_default()
    }

    #[must_use]
    pub const fn charges(&self) -> Option<Charges> {
        self.charges
    }
}

static DUTY_SKILLS: LazyLock<HashMap<i32, DutySkill>> = LazyLock::new(|| {
    serde_json::from_str::<Vec<DutySkill>>(DUTY_SKILL_TABLE_JSON)
        .expect("duty skill table must be valid JSON")
        .into_iter()
        .map(|skill| (skill.skill_id, skill))
        .collect()
});

/// The cooldown rule of a duty skill; `None` for every other skill.
#[must_use]
pub fn get(skill_id: i32) -> Option<&'static DutySkill> {
    DUTY_SKILLS.get(&skill_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn table_covers_the_twenty_duty_skills() {
        let mut ids: Vec<i32> = DUTY_SKILLS.keys().copied().collect();
        ids.sort_unstable();
        assert_eq!(
            ids,
            vec![
                3011, 3012, 3013, 3014, 3021, 3022, 3023, 3024, 3025, 3026, 3027, 3028, 3311, 3312,
                3313, 3314, 3611, 3612, 3613, 3614,
            ]
        );
        assert!(get(1901).is_none());
    }

    #[test]
    fn cooldown_follows_the_combat_level() {
        let thunder = get(3021).expect("3021");
        assert_eq!(thunder.cooldown_ms(1), 260_000);
        assert_eq!(thunder.cooldown_ms(4), 90_000);
        assert_eq!(thunder.cooldown_ms(0), 260_000, "unknown level is level 1");
        assert_eq!(thunder.cooldown_ms(9), 90_000, "past the table is the last");
        assert_eq!(get(3011).expect("3011").cooldown_ms(1), 15_000);
    }

    #[test]
    fn unyielding_spirit_has_two_charges() {
        let spirit = get(3612).expect("3612");
        assert_eq!(
            spirit.charges(),
            Some(Charges {
                max: 2,
                per_charge_ms: 80_000
            })
        );
        assert_eq!(get(3313).expect("3313").charges(), None);
    }
}
