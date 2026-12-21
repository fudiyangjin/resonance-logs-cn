/** Array order supplies a group's first position. A later content edit must
 * not move the surviving panels of any loadout sharing that profile. */
import { initialCustomPanelPosition } from "../custom-panel-utils";
import { initialBuffPanelPosition } from "../monster-buff-panels";
import { initialRegionPosition } from "../skill-cd-layout";
import { defaultSkillDamageLayout } from "../skill-damage-settings";
import { defaultBuffGroupPosition } from "../skill-monitor-normalize";
import type { SkillProfileContent } from "../profile-content";
import { SETTINGS, type Loadout, type Point } from "../settings-store";
import { layoutRecords, type LayoutRecord } from "./layouts.svelte";
import { panelKey, type Panels } from "./model";

const defaults = {
  "game:skillCd": initialRegionPosition,
  "game:customPanel": initialCustomPanelPosition,
  "game:buffGroup": defaultBuffGroupPosition,
  "monster:buff": initialBuffPanelPosition,
  damage: defaultSkillDamageLayout,
};
type GroupKind = keyof typeof defaults;
type Groups = Partial<Record<GroupKind, readonly { id: string }[] | undefined>>;

export function skillGroups(
  skill: Pick<
    SkillProfileContent,
    "buffGroups" | "skillCdRegions" | "customPanelGroups"
  >,
): Groups {
  return {
    "game:skillCd": skill.skillCdRegions,
    "game:customPanel": skill.customPanelGroups,
    "game:buffGroup": skill.buffGroups,
  };
}

/** Capture ids only, including groups hidden in the HUD. */
export function currentGroups(owner: Loadout): Groups {
  const { skillMonitor, monsterMonitor, skillDamage } =
    SETTINGS.monitoring.state;
  const skill = skillMonitor.profiles.find(
    (p) => p.id === owner.skillProfileId,
  );
  const damage = skillDamage.profiles.find(
    (p) => p.id === owner.damageProfileId,
  );
  const groups: Groups = {
    ...(skill && skillGroups(skill)),
    "monster:buff": monsterMonitor.monsterBuffPanels,
    damage: damage?.groups,
  };
  return Object.fromEntries(
    Object.entries(groups).map(([kind, list]) => [
      kind,
      list?.map(({ id }) => ({ id })),
    ]),
  );
}

const pointKey = ({ x, y }: Point) => x + "," + y;

/** Each loadout can have a different gap. Only persist a new group's
 * position when its first free slot differs from the usual array index. */
function placeNewGroups(
  panels: Panels,
  keys: readonly string[],
  added: ReadonlySet<string>,
  initial: (index: number) => Point,
) {
  const occupied = new Set<string>();
  for (const [index, key] of keys.entries()) {
    const saved = panels[key]?.position;
    if (saved || !added.has(key))
      occupied.add(pointKey(saved ?? initial(index)));
  }
  let slot = 0;
  for (const [index, key] of keys.entries()) {
    if (!added.has(key) || panels[key]?.position) continue;
    while (occupied.has(pointKey(initial(slot)))) slot++;
    if (slot !== index) {
      const { x, y } = initial(slot);
      panels[key] = { ...panels[key], position: { x, y } };
    }
    slot++;
  }
}

/** Used both on content changes and when restoring an edit snapshot.
 * A rename or style edit never scans other loadouts. */
export function reconcileGroups(
  owner: Loadout,
  before: Groups,
  after: Groups,
  records: Iterable<LayoutRecord> = layoutRecords(),
) {
  const changes = [];
  for (const kind of Object.keys(before) as GroupKind[]) {
    const prior = before[kind] ?? [];
    const next = after[kind] ?? [];
    if (
      prior === next ||
      (prior.length === next.length &&
        prior.every((group, i) => group.id === next[i]?.id))
    )
      continue;
    const prefix = kind + ":";
    const keyOf = ({ id }: { id: string }) => panelKey(owner, prefix + id);
    const removed = new Map(prior.map((group, i) => [keyOf(group), i]));
    const keys = next.map(keyOf);
    const added = new Set<string>();
    const shifted = new Map<string, Point>();
    const initial = defaults[kind];
    for (const [i, key] of keys.entries()) {
      const previous = removed.get(key);
      if (previous === undefined) added.add(key);
      else if (previous !== i) shifted.set(key, initial(previous));
      removed.delete(key);
    }
    changes.push({ prefix, keys, added, shifted, removed, initial });
  }
  if (!changes.length) return;
  for (const { owner: bound, panels, placements } of records) {
    for (const { prefix, keys, added, shifted, removed, initial } of changes) {
      for (const key of removed.keys()) {
        delete panels[key];
        delete placements[key];
      }
      const linked =
        bound && panelKey(bound, prefix) === panelKey(owner, prefix);
      for (const [key, { x, y }] of shifted) {
        if (
          !panels[key]?.position &&
          (linked || panels[key] || placements[key])
        )
          panels[key] = { ...panels[key], position: { x, y } };
      }
      if (linked && added.size) placeNewGroups(panels, keys, added, initial);
    }
  }
}
