/**
 * @file Layout of the active skill damage profile's panels: one HUD layout
 * target per group, and "reset position/size" matching the other HUD domains
 * (which reset their active profile).
 */
import { t } from "$lib/i18n/index.svelte";
import { activeSkillDamageProfile } from "$lib/skill-damage-profile.svelte";
import {
  defaultSkillDamageLayout,
  type SkillDamageGroup,
  type SkillDamageLayout,
} from "$lib/skill-damage-settings";
import { scaleSize, type HudLayoutTarget } from "../hud-overlay/layout-target";

function findGroup(groupId: string): SkillDamageGroup | undefined {
  return activeSkillDamageProfile()?.groups.find((g) => g.id === groupId);
}

function patchLayout(groupId: string, patch: Partial<SkillDamageLayout>) {
  const group = findGroup(groupId);
  if (group) group.layout = { ...group.layout, ...patch };
}

export function skillDamageGroupTarget(groupId: string): HudLayoutTarget {
  return {
    id: `damage:${groupId}`,
    layer: "damage",
    get exists() {
      return findGroup(groupId)?.enabled === true;
    },
    get label() {
      return findGroup(groupId)?.name || t("skillDamage.defaultGroup");
    },
    get position() {
      const layout = findGroup(groupId)?.layout;
      return { x: layout?.x ?? 0, y: layout?.y ?? 0 };
    },
    get size() {
      return scaleSize(findGroup(groupId)?.layout.scale ?? 1);
    },
    // Rows stack away from the edge the numbers scroll in from.
    get anchor() {
      return findGroup(groupId)?.scrollDirection === "down" ? "top" : "bottom";
    },
    move: (position) => patchLayout(groupId, position),
    resize: (scale) => patchLayout(groupId, { scale }),
    reset: () => {
      const groups = activeSkillDamageProfile()?.groups ?? [];
      const index = groups.findIndex((g) => g.id === groupId);
      if (index >= 0) patchLayout(groupId, defaultSkillDamageLayout(index));
    },
  };
}

export function resetSkillDamagePositions(): void {
  activeSkillDamageProfile()?.groups.forEach((group, index) => {
    const { x, y } = defaultSkillDamageLayout(index);
    group.layout = { ...group.layout, x, y };
  });
}

export function resetSkillDamageSizes(): void {
  for (const group of activeSkillDamageProfile()?.groups ?? []) {
    group.layout = { ...group.layout, scale: 1 };
  }
}
