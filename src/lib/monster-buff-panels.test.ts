import { describe, expect, it } from "vitest";
import { createDefaultMonsterMonitorConfig } from "./settings-store";
import {
  createMonsterBuffPanel,
  migrateMonsterBuffPanels,
  removeMonsterBuffPanel,
  setMonsterBuffEntry,
} from "./monster-buff-panels";

describe("monster buff panels", () => {
  it("migrates the legacy geometry, source order and style only once", () => {
    const old = {
      ...createDefaultMonsterMonitorConfig(),
      monitoredBuffIds: [8, 7, 9],
      selfAppliedBuffIds: [7, 5],
      buffPriorityIds: [99],
    };
    old.overlayPositions.monsterBuffPanel = { x: 333, y: 222 };
    old.overlaySizes.monsterBuffPanelScale = 1.5;
    const result = migrateMonsterBuffPanels(old, old.panelStyle);
    expect(result.monsterBuffPanels).toEqual([
      {
        id: "default",
        name: "",
        style: old.panelStyle,
        scale: 1.5,
        position: { x: 333, y: 222 },
        entries: [
          { buffId: 8, scope: "global" },
          { buffId: 7, scope: "self" },
          { buffId: 9, scope: "global" },
          { buffId: 5, scope: "self" },
        ],
      },
    ]);
    expect(result.buffPriorityIds).toEqual([99]);
    expect(migrateMonsterBuffPanels(result, old.panelStyle)).toEqual(result);
  });
  it("moves between panels and scopes atomically and returns deleted panels' members to default", () => {
    const config = createDefaultMonsterMonitorConfig();
    const groups = [
      ...config.monsterBuffPanels,
      createMonsterBuffPanel(config.panelStyle, 1, "team", "Team"),
    ];
    const selected = setMonsterBuffEntry(groups, 12, "default", "global");
    const moved = setMonsterBuffEntry(selected, 12, "team", "self");
    expect(moved.map((p) => p.entries)).toEqual([
      [],
      [{ buffId: 12, scope: "self" }],
    ]);
    expect(removeMonsterBuffPanel(moved, "team")[0]!.entries).toEqual(
      moved[1]!.entries,
    );
    expect(removeMonsterBuffPanel(moved, "default")).toBe(moved);
    expect(
      setMonsterBuffEntry(moved, 12, "team", null).every(
        (p) => !p.entries.length,
      ),
    ).toBe(true);
  });
});
