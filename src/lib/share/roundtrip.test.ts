import { describe, expect, it } from "vitest";
import { buildLoadoutPresets } from "$lib/config/loadout-presets";
import { profileSetFromLegacy } from "./profile-set";
import { kindOf } from "./registry";
import type { ProfileSet, ShareBundle } from "./types";
import { unpackBundle } from "./unpack";
import { comparable, richProfileSet, wholeBundle } from "./test-fixtures";

function presetSets(): [string, ProfileSet][] {
  return buildLoadoutPresets("zh-CN").map((preset) => [
    preset.id,
    profileSetFromLegacy(preset.data).set,
  ]);
}

describe("share round trip", () => {
  it.each(presetSets())("rebuilds preset %s from its items", (_id, set) => {
    const unpacked = unpackBundle(wholeBundle(set));
    expect(unpacked.items.filter((item) => item.status !== "ok")).toEqual([]);
    expect(comparable(unpacked.source)).toEqual(comparable(set));
  });

  it("rebuilds a loadout using every item kind", () => {
    const set = richProfileSet();
    const bundle = wholeBundle(set);
    const kinds = new Set(bundle.items.map((item) => item.kind));
    for (const item of bundle.items) expect(kindOf(item.kind)).toBeDefined();
    expect(kinds.size).toBeGreaterThanOrEqual(30);
    const unpacked = unpackBundle(bundle);
    expect(unpacked.items.filter((item) => item.status !== "ok")).toEqual([]);
    expect(comparable(unpacked.source)).toEqual(comparable(set));
  });

  it("survives JSON", () => {
    const set = richProfileSet();
    const bundle = JSON.parse(JSON.stringify(wholeBundle(set))) as ShareBundle;
    expect(comparable(unpackBundle(bundle).source)).toEqual(comparable(set));
  });

  it("keeps the catch-all grid readable by apps from before schema twelve", () => {
    const item = wholeBundle(richProfileSet()).items.find(
      (entry) => entry.kind === "skill.options",
    );
    const group = (item?.data as Record<string, unknown>)[
      "individualMonitorAllGroup"
    ];
    expect(group).toMatchObject({ priorityBuffIds: [] });
  });
});
