//! Buffs history always records ("内置记录"), on top of the skill monitor's
//! coverage list and the user's own list, and never counted against the
//! latter's limit: battle imagine buffs and the concerto tiers. Shared with
//! the frontend via `meter-data/HistoryBuiltinBuffs.json`.

use std::sync::LazyLock;

const HISTORY_BUILTIN_BUFFS_JSON: &str = include_str!("../../meter-data/HistoryBuiltinBuffs.json");

pub static HISTORY_BUILTIN_BUFF_IDS: LazyLock<Box<[i32]>> = LazyLock::new(|| {
    serde_json::from_str(HISTORY_BUILTIN_BUFFS_JSON)
        .expect("bundled history buff list must be valid")
});

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_bundled_list_is_sorted_unique_and_positive() {
        let ids = &*HISTORY_BUILTIN_BUFF_IDS;
        assert!(!ids.is_empty() && ids[0] > 0);
        assert!(ids.windows(2).all(|pair| pair[0] < pair[1]));
        assert!(ids.contains(&2207651) && ids.contains(&2110140));
    }
}
