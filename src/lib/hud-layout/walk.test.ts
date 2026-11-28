import { describe, expect, it } from "vitest";

import {
  createDefaultMinimapConfig,
  createDefaultMonsterMonitorProfile,
  createDefaultSkillMonitorProfile,
  type BuffGroup,
  type SkillMonitorProfile,
} from "$lib/settings-store";
import { createDefaultSkillCdRegion } from "$lib/skill-cd-layout";
import { DEFAULT_OVERLAY_POSITIONS } from "../game-overlay/overlay-constants";
import { DEFAULT_MONSTER_OVERLAY_POSITIONS } from "../monster-overlay/monster-constants";
import {
  offsetDamageProfile,
  offsetHudLayouts,
  offsetMinimapPanel,
  offsetMonsterPositions,
  offsetSkillProfile,
} from "./hud-layout-offset";

const offset = { x: 300, y: 120 };

function buffGroup(id: string, position?: BuffGroup["position"]): BuffGroup {
  return {
    id,
    name: id,
    buffIds: [],
    priorityBuffIds: [],
    monitorAll: false,
    position: position as BuffGroup["position"],
    iconSize: 44,
    columns: 6,
    rows: 3,
    gap: 6,
    showName: true,
    showTime: true,
    showLayer: true,
  };
}

function profile(
  overrides: Partial<SkillMonitorProfile> = {},
): SkillMonitorProfile {
  return { ...createDefaultSkillMonitorProfile(), ...overrides };
}

describe("offsetSkillProfile", () => {
  it("fills in default group positions before moving them", () => {
    const next = offsetSkillProfile(
      profile({
        overlayPositions:
          undefined as unknown as SkillMonitorProfile["overlayPositions"],
      }),
      offset,
    );
    expect(next.overlayPositions.textBuffPanel).toEqual({
      x: DEFAULT_OVERLAY_POSITIONS.textBuffPanel.x + 300,
      y: DEFAULT_OVERLAY_POSITIONS.textBuffPanel.y + 120,
    });
    expect(next.overlayPositions.resourceGroup).toEqual({
      x: DEFAULT_OVERLAY_POSITIONS.resourceGroup.x + 300,
      y: DEFAULT_OVERLAY_POSITIONS.resourceGroup.y + 120,
    });
  });

  it("moves per-icon positions", () => {
    const next = offsetSkillProfile(
      profile({
        overlayPositions: {
          ...DEFAULT_OVERLAY_POSITIONS,
          iconBuffPositions: { 101: { x: 1, y: 2 } },
          categoryIconPositions: { food: { x: 3, y: 4 } },
        },
      }),
      offset,
    );
    expect(next.overlayPositions.iconBuffPositions[101]).toEqual({
      x: 301,
      y: 122,
    });
    expect(next.overlayPositions.categoryIconPositions?.food).toEqual({
      x: 303,
      y: 124,
    });
  });

  it("moves buff groups, using the per-index default when unset", () => {
    const next = offsetSkillProfile(
      profile({
        buffGroups: [buffGroup("a", { x: 10, y: 20 }), buffGroup("b")],
      }),
      offset,
    );
    expect(next.buffGroups[0]?.position).toEqual({ x: 310, y: 140 });
    // Default for index 1: (80, 350).
    expect(next.buffGroups[1]?.position).toEqual({ x: 380, y: 470 });
  });

  it("moves skill CD regions, custom groups and the all-buffs group", () => {
    const region = {
      ...createDefaultSkillCdRegion("r1"),
      position: { x: 5, y: 6 },
    };
    const next = offsetSkillProfile(
      profile({
        skillCdRegions: [region],
        individualMonitorAllGroup: buffGroup("all", { x: 7, y: 8 }),
      }),
      offset,
    );
    expect(next.skillCdRegions?.[0]?.position).toEqual({ x: 305, y: 126 });
    expect(next.individualMonitorAllGroup?.position).toEqual({
      x: 307,
      y: 128,
    });
  });

  it("moves only stored resource section positions", () => {
    const next = offsetSkillProfile(
      profile({
        resourceSectionLayouts: {
          bar: { position: { x: 1, y: 1 }, visible: true },
          dots: { visible: false },
        },
      }),
      offset,
    );
    expect(next.resourceSectionLayouts?.["bar"]?.position).toEqual({
      x: 301,
      y: 121,
    });
    expect(next.resourceSectionLayouts?.["dots"]).toEqual({ visible: false });
  });
});

describe("offsetMonsterPositions", () => {
  it("fills in defaults and moves every panel", () => {
    const next = offsetMonsterPositions({ hpPanel: { x: 0, y: 0 } }, offset);
    expect(next.hpPanel).toEqual({ x: 300, y: 120 });
    expect(next.rosterPanel).toEqual({
      x: DEFAULT_MONSTER_OVERLAY_POSITIONS.rosterPanel.x + 300,
      y: DEFAULT_MONSTER_OVERLAY_POSITIONS.rosterPanel.y + 120,
    });
    expect(Object.keys(next).sort()).toEqual(
      Object.keys(DEFAULT_MONSTER_OVERLAY_POSITIONS).sort(),
    );
  });
});

describe("offsetDamageProfile / offsetMinimapPanel", () => {
  it("moves damage groups and minimap panels", () => {
    const damage = offsetDamageProfile(
      {
        id: "p",
        name: "p",
        enabled: true,
        autoHideInDailyScenes: false,
        groups: [{ layout: { x: 1, y: 2, scale: 1.5 } }],
      } as never,
      offset,
    );
    expect(damage.groups[0]?.layout).toEqual({ x: 301, y: 122, scale: 1.5 });

    const minimap = createDefaultMinimapConfig();
    expect(offsetMinimapPanel(minimap.mapPanel, offset)).toEqual({
      ...minimap.mapPanel,
      x: minimap.mapPanel.x + 300,
      y: minimap.mapPanel.y + 120,
    });
  });
});

describe("offsetHudLayouts", () => {
  it("moves every profile of every layer, not only the active ones", () => {
    const minimap = createDefaultMinimapConfig();
    const monster = createDefaultMonsterMonitorProfile("b");
    const layouts = offsetHudLayouts(
      {
        skillProfiles: [
          profile({
            id: "a",
            overlayPositions: { ...DEFAULT_OVERLAY_POSITIONS },
          }),
          profile({
            id: "b",
            overlayPositions: { ...DEFAULT_OVERLAY_POSITIONS },
          }),
        ],
        monsterPositions: { hpPanel: { x: 0, y: 0 } },
        monsterProfiles: [{ ...monster, id: "b" }],
        damageProfiles: [
          { groups: [{ layout: { x: 1, y: 2, scale: 1 } }] },
          { groups: [{ layout: { x: 3, y: 4, scale: 1 } }] },
        ] as never,
        mapPanel: minimap.mapPanel,
        infoPanel: minimap.infoPanel,
      },
      offset,
    );
    const moved = (point: { x: number; y: number }) => ({
      x: point.x + offset.x,
      y: point.y + offset.y,
    });
    for (const skill of layouts.skillProfiles) {
      expect(skill.overlayPositions.textBuffPanel).toEqual(
        moved(DEFAULT_OVERLAY_POSITIONS.textBuffPanel),
      );
    }
    expect(layouts.monsterPositions?.hpPanel).toEqual({ x: 300, y: 120 });
    expect(layouts.monsterProfiles[0]?.overlayPositions.hpPanel).toEqual(
      moved(monster.overlayPositions.hpPanel),
    );
    expect(layouts.damageProfiles.map((p) => p.groups[0]?.layout)).toEqual([
      { x: 301, y: 122, scale: 1 },
      { x: 303, y: 124, scale: 1 },
    ]);
    expect(layouts.mapPanel).toEqual({
      ...minimap.mapPanel,
      ...moved(minimap.mapPanel),
    });
    expect(layouts.infoPanel).toEqual({
      ...minimap.infoPanel,
      ...moved(minimap.infoPanel),
    });
  });
});
