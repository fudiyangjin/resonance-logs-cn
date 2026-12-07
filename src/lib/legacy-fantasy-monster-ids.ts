/**
 * @file Converts fantasy ids saved by older versions, which named a fantasy
 * by the monster id of its summon, to the fantasy's skill id.
 *
 * Frozen copy of the retired summon table: only settings migration and
 * imports of old exports or share packages read it. Skill ids (39xx) and
 * summon monster ids (300xxxx) do not overlap, so converting an id that is
 * already a skill id leaves it unchanged.
 */

const SKILL_ID_BY_LEGACY_MONSTER_ID: ReadonlyMap<number, number> = new Map([
  [3000000, 3901],
  [3000008, 3908],
  [3000009, 3903],
  [3000010, 3946],
  [3000011, 3946],
  [3000013, 3917],
  [3000019, 3906],
  [3000020, 3902],
  [3000021, 3946],
  [3000022, 3923],
  [3000023, 3938],
  [3000024, 3943],
  [3000025, 3942],
  [3000026, 3939],
  [3000027, 3905],
  [3000028, 3904],
  [3000029, 3937],
  [3000030, 3928],
  [3000031, 3934],
  [3000032, 3922],
  [3000033, 3921],
  [3000034, 3920],
  [3000035, 3910],
  [3000036, 3945],
  [3000037, 3947],
  [3000038, 3944],
  [3000039, 3907],
  [3000040, 3946],
  [3000041, 3911],
  [3000042, 3936],
  [3000043, 3948],
  [3000044, 3949],
  [3000045, 3950],
  [3000046, 3951],
  [3000047, 3952],
  [3000048, 3953],
  [3000049, 3954],
  [3000051, 3955],
  [3000052, 3956],
  [3000053, 3957],
  [3000054, 3958],
  [3000055, 3959],
  [3000056, 3960],
  [3000057, 3962],
  [3000058, 3961],
  [3000059, 3963],
  [3000060, 3964],
  [3000061, 3965],
  [3000062, 3966],
  [3000063, 3968],
  [3000064, 3969],
  [3000065, 3970],
  [3000066, 3970],
  [3000067, 3970],
  [3000068, 3970],
  [3000069, 3971],
  [3000070, 3972],
  [3000071, 3973],
  [3000072, 3974],
  [3000073, 3975],
  [3000074, 3976],
  [3000075, 3977],
  [3000076, 3978],
  [3000077, 3979],
  [3000078, 3980],
  [3000079, 3981],
  [3000080, 3982],
  [3000081, 3983],
  [3000082, 3988],
  [3000083, 3989],
  [3000084, 3989],
  [3000085, 3990],
  [3000086, 3991],
  [3000087, 3992],
  [3000088, 3993],
  [3000089, 3994],
  [3000090, 3995],
  [3000091, 3996],
  [3000092, 3997],
  [3000093, 3998],
  [3000094, 3999],
  [3000095, 3898],
  [3000096, 3899],
]);

/** A single fantasy skill can summon multiple monster types in v2 files. */
export function legacyMonsterIdsForFantasy(skillId: number): number[] {
  return [...SKILL_ID_BY_LEGACY_MONSTER_ID]
    .filter(([, skill]) => skill === skillId)
    .map(([monster]) => monster);
}

export function toFantasySkillId(id: number): number {
  return SKILL_ID_BY_LEGACY_MONSTER_ID.get(id) ?? id;
}

/** Monster-monitor fields that name fantasies, as saved before schema v9. */
export type LegacyFantasyFields = {
  fantasyWhitelistMonsterIds?: number[];
  fantasyMonsterAliases?: Record<string, string>;
};

type FantasyFields = {
  fantasyWhitelistSkillIds: number[];
  fantasyAliases: Record<string, string>;
};

/**
 * Moves the pre-v9 whitelist and aliases onto the skill-id fields and drops
 * the old ones. Several summons of one fantasy collapse into one entry; an
 * alias already set by skill id wins.
 */
export function adoptLegacyFantasyFields(
  target: Partial<FantasyFields> & LegacyFantasyFields,
): void {
  const { fantasyWhitelistMonsterIds: ids, fantasyMonsterAliases: aliases } =
    target;
  delete target.fantasyWhitelistMonsterIds;
  delete target.fantasyMonsterAliases;
  if (ids) {
    target.fantasyWhitelistSkillIds = [
      ...new Set([
        ...(target.fantasyWhitelistSkillIds ?? []),
        ...ids.map(toFantasySkillId),
      ]),
    ].sort((left, right) => left - right);
  }
  if (aliases) {
    const converted: Record<string, string> = {};
    for (const [id, alias] of Object.entries(aliases)) {
      converted[String(toFantasySkillId(Number(id)))] ??= alias;
    }
    target.fantasyAliases = { ...converted, ...target.fantasyAliases };
  }
}
