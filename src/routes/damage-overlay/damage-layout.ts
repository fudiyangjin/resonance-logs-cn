/**
 * @file Each damage group contributes one panel to the current loadout.
 * The group still supplies its name and scrolling direction.
 */
import { t } from "$lib/i18n/index.svelte";
import { activeSkillDamageProfile } from "$lib/skill-damage-profile.svelte";
import {
  clearPanel,
  patchPanel,
  readPanel,
  resetLayer,
} from "$lib/hud-layout/layouts.svelte";
import { defaultSkillDamageLayout } from "$lib/skill-damage-settings";
import { scaleSize, type HudLayoutTarget } from "../hud-overlay/layout-target";

/** Include disabled groups, whose positions need to move with the layout. */
export function damageLayoutTargets(): HudLayoutTarget[] {
  return (activeSkillDamageProfile()?.groups ?? []).map((group) =>
    skillDamageGroupTarget(group.id),
  );
}

export function skillDamageGroupTarget(groupId: string): HudLayoutTarget {
  const id = `damage:${groupId}`;
  const groups = () => activeSkillDamageProfile()?.groups ?? [];
  const index = () => groups().findIndex((group) => group.id === groupId);
  const group = () => groups()[index()];
  return {
    id,
    layer: "damage",
    get label() {
      return group()?.name || t("skillDamage.defaultGroup");
    },
    get position() {
      const saved = readPanel(id).position;
      if (saved) return saved;
      const { x, y } = defaultSkillDamageLayout(Math.max(0, index()));
      return { x, y };
    },
    get size() {
      return scaleSize(readPanel(id).scale ?? 1);
    },
    // Rows stack away from the edge the numbers scroll in from.
    get anchor() {
      return group()?.scrollDirection === "down" ? "top" : "bottom";
    },
    move: (position) => patchPanel(id, { position }),
    resize: (scale) => patchPanel(id, { scale }),
    reset: () => clearPanel(id),
  };
}

export function resetSkillDamagePositions(): void {
  resetLayer("damage", "position");
}

export function resetSkillDamageSizes(): void {
  resetLayer("damage", "size");
}
