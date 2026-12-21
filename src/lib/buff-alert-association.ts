/**
 * @file Which buff alert rules still have a buff to light up: the same
 * test as the buff's voice binding (`voice/association.ts`) — on the skill
 * page any display area that names the buff, on the monster page a monitor
 * list.
 *
 * Pruning runs inside the settings writes that prune voice bindings (see
 * `profile-associations.ts`), so it must stay cheap: it only looks at the
 * buffs that carry a rule, and returns the input itself when nothing goes.
 */
import type { BuffAlertMap } from "$lib/settings-store";
import type {
  MonsterDataContent,
  SkillProfileContent,
} from "$lib/profile-content";
import {
  resolveMonsterBuffSourceScope,
  skillBuffKeeper,
} from "$lib/voice/association";
import type { SkillBuffDisplaySlice } from "$lib/voice/subject-types";

export type SkillAlertSlice = SkillBuffDisplaySlice &
  Pick<SkillProfileContent, "buffAlerts">;

export type MonsterAlertSlice = Pick<
  MonsterDataContent,
  "monsterBuffPanels" | "selfAppliedMonitorAll" | "buffAlerts"
>;

/** `alerts` limited to the buffs `keep` accepts; the same object when
 * nothing goes. */
function pruneAlerts(
  alerts: BuffAlertMap | undefined,
  keep: (buffId: number) => boolean,
): BuffAlertMap | undefined {
  if (!alerts) return alerts;
  let changed = false;
  const next: BuffAlertMap = {};
  for (const [key, rule] of Object.entries(alerts)) {
    if (keep(Number(key))) next[key] = rule;
    else changed = true;
  }
  return changed ? next : alerts;
}

/** `profile` without the alert rules of buffs it no longer shows; the same
 * object when nothing changed. */
export function pruneSkillBuffAlerts<P extends SkillAlertSlice>(profile: P): P {
  const alerts = profile.buffAlerts;
  if (!alerts || Object.keys(alerts).length === 0) return profile;
  const buffAlerts = pruneAlerts(alerts, skillBuffKeeper(profile));
  return buffAlerts === alerts ? profile : { ...profile, buffAlerts };
}

/** `monster` (the live mirror or a stored profile) without the alert rules
 * of buffs it no longer watches; the same object when nothing changed. */
export function pruneMonsterBuffAlerts<M extends MonsterAlertSlice>(
  monster: M,
): M {
  const buffAlerts = pruneAlerts(
    monster.buffAlerts,
    (buffId) => resolveMonsterBuffSourceScope(monster, buffId) !== null,
  );
  return buffAlerts === monster.buffAlerts
    ? monster
    : { ...monster, buffAlerts: buffAlerts ?? {} };
}
