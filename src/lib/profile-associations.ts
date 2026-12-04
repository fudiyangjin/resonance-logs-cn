/**
 * @file Everything a settings write drops along with what it removed: the
 * voice bindings (`voice/association.ts`) and buff alert rules
 * (`buff-alert-association.ts`) whose subject the profile no longer holds.
 * Every write path of a monitor profile goes through these two, so editing
 * code never prunes by hand.
 */
import {
  pruneMonsterBuffAlerts,
  pruneSkillBuffAlerts,
  type MonsterAlertSlice,
  type SkillAlertSlice,
} from "./buff-alert-association";
import {
  pruneMonsterVoice,
  pruneSkillProfileVoice,
  type CompositeMembers,
} from "./voice/association";
import type {
  MonsterVoiceSlice,
  SkillProfileVoiceSlice,
} from "./voice/subject-types";

/** `composites` are the definitions the profile's composite references
 * resolve to: a shown composite keeps its members' voice bindings. */
export function pruneSkillProfileAssociations<
  P extends SkillProfileVoiceSlice & SkillAlertSlice,
>(profile: P, composites: CompositeMembers): P {
  return pruneSkillBuffAlerts(pruneSkillProfileVoice(profile, composites));
}

export function pruneMonsterAssociations<
  M extends MonsterVoiceSlice & MonsterAlertSlice,
>(monster: M): M {
  return pruneMonsterBuffAlerts(pruneMonsterVoice(monster));
}
