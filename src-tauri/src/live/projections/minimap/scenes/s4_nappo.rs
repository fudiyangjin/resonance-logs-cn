use super::super::scene::MinimapSceneConfig;

pub const CONFIG: MinimapSceneConfig = MinimapSceneConfig {
    scene_ids: &[1723],
    mechanic_buff_ids: &[
        833009, 833018, 833019, 833020, // bomb room
        510571, 881915, 881919, 881921, 881950, 881951, 881954, 881955, // boss and party
        881961, 881962, // gift orbs
    ],
    relevant_monster_ids: &[
        1960, 5040, // hidden bomb and footprints
        5011, 5020, 5021, 5022, 5023, 5024, 5025, 5026, 5027, 5028, 5029, 5037, 5038, 5039, 140150,
        140151, 140152, 140153, 140159, // door guides
        33420, 3405, 3406, // boss and collectible gifts
    ],
};
