/**
 * @file Every item kind, in apply order: composites and containers come
 * before the items that sit in them, layout comes last so it can position
 * containers created by earlier items.
 */
import {
  monsterBuffPanelKind,
  monsterBuffPanelStyleKind,
  monsterBuffPanelLayoutKind,
} from "./kinds/monster-panels";
import type { AnyItemKind } from "./kind";
import {
  buffCompositeKind,
  buffCoverageKind,
  buffGroupKind,
  buffMonitorKind,
  customPanelKind,
} from "./kinds/buff";
import {
  damageLayoutKind,
  damageOptionsKind,
  dpsAppearanceKind,
  dpsColumnsKind,
  dpsGeneralKind,
  monsterLayoutKind,
  monsterOptionsKind,
  monsterStyleKind,
  skillLayoutKind,
  skillOptionsKind,
  skillResourcesKind,
  skillStyleKind,
} from "./kinds/blocks";
import { damageGroupKind } from "./kinds/damage";
import { challengeGroupKind } from "./kinds/live";
import {
  dbmSkillKind,
  entityDurationKind,
  monsterSkillKind,
  rosterSkillKind,
} from "./kinds/mechanics";
import {
  fantasyMonsterKind,
  monsterBuffKind,
  teammateBuffKind,
  teammateCdKind,
} from "./kinds/monster";
import {
  panelAttrKind,
  presetCounterVoiceKind,
  skillCdKind,
  skillCdRegionKind,
  userCounterKind,
} from "./kinds/skill";
import type { KindId } from "./types";

export const KINDS: readonly AnyItemKind[] = [
  // Things other items reference.
  buffCompositeKind,
  skillCdRegionKind,
  buffGroupKind,
  userCounterKind,
  // Skill monitor content.
  skillCdKind,
  buffMonitorKind,
  buffCoverageKind,
  panelAttrKind,
  presetCounterVoiceKind,
  customPanelKind,
  // Monster monitor content.
  dbmSkillKind,
  entityDurationKind,
  monsterSkillKind,
  rosterSkillKind,
  monsterBuffKind,
  monsterBuffPanelKind,
  teammateBuffKind,
  teammateCdKind,
  fantasyMonsterKind,
  // DPS meter and damage numbers.
  challengeGroupKind,
  damageGroupKind,
  monsterBuffPanelStyleKind,
  // Panel looks and switches.
  skillOptionsKind,
  skillStyleKind,
  skillResourcesKind,
  monsterOptionsKind,
  monsterStyleKind,
  dpsColumnsKind,
  dpsAppearanceKind,
  dpsGeneralKind,
  damageOptionsKind,
  monsterBuffPanelLayoutKind,
  // Layout last: it positions containers the items above created.
  skillLayoutKind,
  monsterLayoutKind,
  damageLayoutKind,
];

const BY_ID = new Map<string, AnyItemKind>(
  KINDS.map((kind) => [kind.id, kind]),
);
const ORDER = new Map<string, number>(
  KINDS.map((kind, index) => [kind.id, index]),
);

export function kindOf(id: string): AnyItemKind | undefined {
  return BY_ID.get(id);
}

/** Position of `id` in apply order; unknown kinds sort last. */
export function kindOrder(id: string): number {
  return ORDER.get(id) ?? KINDS.length;
}

export function kindIds(): KindId[] {
  return KINDS.map((kind) => kind.id);
}
