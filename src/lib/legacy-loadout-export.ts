import type { LoadoutExport } from "./loadout-import";
import { ensureResourceSections } from "./resource-sections";
import { legacyMonsterIdsForFantasy } from "./legacy-fantasy-monster-ids";

/** Only explicit legacy downloads need concrete dimensions and summon ids.
 * Preserve inheritance in normal share files and stored profiles. */
export function legacyLoadoutFile(data: LoadoutExport) {
  const skill = data.skillProfile,
    monster = data.monsterProfile;
  const layouts = new Map(
    ensureResourceSections(skill).map((s) => [s.key, s.layout]),
  );
  const entries = monster.monsterBuffPanels.flatMap((p) => p.entries);
  const slot = monster.teammateCdPanelStyle.slots;
  return {
    ...data,
    skillProfile: {
      ...skill,
      resourceSectionLayouts: Object.fromEntries(
        Object.entries(skill.resourceSectionLayouts ?? {}).map(([k, v]) => [
          k,
          {
            position:
              v.position ??
              layouts.get(k)?.position ??
              skill.overlayPositions.resourceGroup,
            scale:
              v.scale ??
              layouts.get(k)?.scale ??
              skill.overlaySizes.resourceGroupScale,
            visible: v.visible ?? true,
          },
        ]),
      ),
    },
    monsterProfile: {
      ...monster,
      monitoredBuffIds: entries
        .filter((e) => e.scope === "global")
        .map((e) => e.buffId),
      selfAppliedBuffIds: entries
        .filter((e) => e.scope === "self")
        .map((e) => e.buffId),
      fantasyWhitelistMonsterIds: monster.fantasyWhitelistSkillIds.flatMap(
        legacyMonsterIdsForFantasy,
      ),
      fantasyMonsterAliases: Object.fromEntries(
        Object.entries(monster.fantasyAliases).flatMap(([id, name]) =>
          legacyMonsterIdsForFantasy(Number(id)).map((key) => [key, name]),
        ),
      ),
      teammateCdPanelStyle: {
        ...monster.teammateCdPanelStyle,
        slots: {
          ...slot,
          five: { ...slot.five, rowPitch: 44 },
          twenty: {
            ...slot.twenty,
            rowPitch: 36,
            columnOffset: 340,
            blockOffset: 200,
          },
        },
      },
    },
  };
}
