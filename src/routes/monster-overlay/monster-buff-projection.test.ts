import { it, expect, vi } from "vitest";
import { buffPanelFixture } from "$lib/monster-buff-panels.fixture";
import { indexMonsterBuffs } from "$lib/monster-buff-panels";
import type { BuffUpdateState } from "$lib/api";
import {
  indexBuffPriority,
  projectMonsterBuffs,
} from "./monster-buff-projection";

it("routes each target row once, with discovery and priority scoped to its panel", () => {
  const panels = [
    ...buffPanelFixture([10]),
    { ...buffPanelFixture([20, 21])[0]!, id: "team" },
  ];
  const members = indexMonsterBuffs(panels);
  const state = (baseId: number): BuffUpdateState => ({
    baseId,
    layer: 1,
    durationMs: 2000,
    createTimeMs: 0,
    sourceRemodelLevel: null,
  });
  const watched = new Map([10, 11, 20, 21].map((id) => [id, state(id)]));
  const row = vi.fn((_target: string, buff: BuffUpdateState) => ({
    key: String(buff.baseId),
    label: "",
    valueText: "",
    progressPercent: 0,
    showProgress: false,
  }));
  const inputs = {
    buffs: new Map([["target1", watched]]),
    members,
    priority: indexBuffPriority([21], members.keys()),
    monitorAll: true,
    row,
    title: (id: string) => id,
  };
  const sections = projectMonsterBuffs(inputs);
  expect(row).toHaveBeenCalledTimes(4);
  expect(sections.get("team")![0]!.rows.map((r) => r.key)).toEqual([
    "21",
    "20",
  ]);
  expect(sections.get("default")![0]!.rows.map((r) => r.key)).toEqual([
    "10",
    "11",
  ]);
  const switched = projectMonsterBuffs({
    ...inputs,
    monitorAll: false,
    buffs: new Map([
      [
        "target2",
        new Map([
          [11, state(11)],
          [20, state(20)],
        ]),
      ],
    ]),
  });
  expect([...switched.keys()]).toEqual(["team"]);
  expect(switched.get("team")![0]!.bossEntityUuid).toBe("target2");
  expect(row).toHaveBeenCalledTimes(5);
});
