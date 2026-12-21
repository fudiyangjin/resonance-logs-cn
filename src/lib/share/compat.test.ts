import { skillContent } from "../profile-content";
/**
 * @file What other versions wrote keeps importing, and what this one writes
 * reads back.
 *
 * `fixtures/v2` holds real loadout files from earlier releases;
 * `fixtures/bundle` holds share bundles as a release wrote them. Both are
 * what players and the market still have: add a file when a release changes
 * how a kind is written, and never edit one.
 */
import { legacyLoadoutFile } from "$lib/legacy-loadout-export";
import { parseLoadoutExport } from "$lib/loadout-import";
import { describe, expect, it } from "vitest";
import { buildLoadoutPresets } from "$lib/config/loadout-presets";
import type { LoadoutExport } from "$lib/loadout-import";
import {
  createDefaultCustomPanelGroup,
  deepCloneSettings,
  type CustomPanelGroup,
  type ResourceSectionOverride,
} from "$lib/settings-store";
import { normalizeSkillProfile } from "$lib/skill-monitor-normalize";
import { extractPanels, withPanels } from "$lib/hud-layout/legacy-geometry";
import { assembleBundle, buildItems, listRefs, readBundle } from "./bundle";
import { skillProfileOf } from "./profile-set";
import { richProfileSet, wholeBundle } from "./test-fixtures";
import { refId, type ShareItem } from "./types";
import { unpackBundle } from "./unpack";

const earlierFiles = {
  ...import.meta.glob<unknown>("./fixtures/v2/*.json", {
    eager: true,
    import: "default",
  }),
  ...import.meta.glob<unknown>("./fixtures/bundle/*.json", {
    eager: true,
    import: "default",
  }),
};

function bundleOf(items: ShareItem[]) {
  return assembleBundle({
    items,
    assets: [],
    fonts: [],
    meta: {
      title: "",
      description: "",
      whole: true,
      loadoutName: "",
      classKey: null,
      specCfgId: null,
      frame: null,
    },
    appVersion: "",
    locale: "",
  });
}

function presetExport(): LoadoutExport {
  return deepCloneSettings(buildLoadoutPresets("zh-CN")[0]!.data);
}

function invalidOrigins(input: unknown): string[] {
  const read = readBundle(input);
  if (!read.success) throw new Error(read.issues.join("\n"));
  return unpackBundle(read.bundle)
    .items.filter((item) => item.status !== "ok")
    .map((item) => item.origin);
}

describe("files from earlier versions", () => {
  it("has fixtures", () => {
    expect(Object.keys(earlierFiles).length).toBeGreaterThanOrEqual(2);
  });

  it.each(Object.entries(earlierFiles))("%s imports every item", (_, input) => {
    expect(invalidOrigins(input)).toEqual([]);
  });

  it("writes the concrete layout and retired keys v2 readers need without changing the source", () => {
    const parsed = parseLoadoutExport(
      earlierFiles["./fixtures/v2/0.3.1-stormblade.json"],
    );
    if (!parsed.success) throw Error(parsed.issues.join("\n"));
    const before = structuredClone(parsed.output);
    const file = legacyLoadoutFile(parsed.output);
    expect(parsed.output).toEqual(before);
    expect(file.liveProfile).toEqual(before.liveProfile);
    expect(
      file.skillProfile.resourceSectionLayouts["professionCount"]?.scale,
    ).toBeTypeOf("number");
    expect(file.monsterProfile.teammateCdPanelStyle.slots.twenty).toMatchObject(
      { rowPitch: 36, blockOffset: 200, columnOffset: 340 },
    );
    expect(file.monsterProfile.monitoredBuffIds).toBeInstanceOf(Array);
    expect(parseLoadoutExport(JSON.parse(JSON.stringify(file))).success).toBe(
      true,
    );
  });
  it("edits and exports the DPS profile from a legacy loadout without merging the window preferences", () => {
    const original = readBundle(
      earlierFiles["./fixtures/v2/0.3.1-stormblade.json"],
    );
    if (!original.success) throw Error(original.issues.join("\n"));
    const set = unpackBundle(original.bundle).source;
    set.live.general.abbreviationStyle = "cn";
    set.live.history.general.abbreviationStyle = "western";
    set.live.dpsPlayers.totalDmg = false;
    set.live.history.dpsPlayers.totalDmg = true;
    const { items, rejected } = buildItems(
      set,
      listRefs(set),
      new Map(),
      false,
    );
    expect(rejected).toEqual([]);
    const exported = bundleOf(items);
    const reread = readBundle(JSON.parse(JSON.stringify(exported)));
    if (!reread.success) throw Error(reread.issues.join("\n"));
    const result = unpackBundle(reread.bundle);
    expect(result.items.every((x) => x.status === "ok")).toBe(true);
    expect(result.source.live).toMatchObject({
      general: { abbreviationStyle: "cn" },
      history: {
        general: { abbreviationStyle: "western" },
        dpsPlayers: { totalDmg: true },
      },
      dpsPlayers: { totalDmg: false },
    });
  });

  it("keeps a section's missing scale missing, so it follows the default", () => {
    const read = readBundle(
      earlierFiles["./fixtures/v2/0.3.1-stormblade.json"],
    );
    if (!read.success) throw new Error(read.issues.join("\n"));
    const source = unpackBundle(read.bundle).source;
    expect(source.skill.resourceSectionLayouts?.["professionCount"]).toEqual({
      position: { x: 40, y: 298 },
      visible: true,
    });
  });
});

describe("layouts the HUD editor writes", () => {
  const stored = {
    "bar:12051:12057": {
      position: { x: 40, y: 170 },
      scale: 1.4,
      visible: true,
    },
    professionCount: { position: { x: 40, y: 298 }, scale: 1, visible: false },
  };

  function roundTrip(layouts: Record<string, ResourceSectionOverride>) {
    const set = richProfileSet();
    set.skill.resourceSectionLayouts = deepCloneSettings(layouts);
    const { items, rejected } = buildItems(
      set,
      listRefs(set),
      new Map(),
      false,
    );
    expect(rejected).toEqual([]);
    return unpackBundle(bundleOf(items)).source.skill.resourceSectionLayouts;
  }

  it.each([["scale"], ["position"]] as const)(
    "exports and imports after resetting %s",
    (field) => {
      const reset: Record<string, ResourceSectionOverride> =
        deepCloneSettings(stored);
      for (const section of Object.values(reset)) delete section[field];
      expect(roundTrip(reset)).toEqual(reset);
    },
  );

  it("exports and imports after reverting an edit that added a section", () => {
    const set = richProfileSet();
    const saved = extractPanels(set);
    const edited = {
      ...set.skill,
      resourceSectionLayouts: {
        ...set.skill.resourceSectionLayouts,
        professionCount: stored.professionCount,
      },
    };
    const { skill: reverted } = withPanels(
      {
        ...set,
        skill: {
          ...edited,
          resourceSectionLayouts:
            skillContent(edited).resourceSectionLayouts ?? {},
        },
      },
      saved,
    );
    expect(reverted.resourceSectionLayouts?.["professionCount"]).toEqual({
      visible: false,
    });
    expect(roundTrip(reverted.resourceSectionLayouts!)).toEqual(
      reverted.resourceSectionLayouts,
    );
  });
});

describe("custom panel groups stored before their kind existed", () => {
  function withoutKind(): CustomPanelGroup {
    const { kind: _kind, ...group } = createDefaultCustomPanelGroup();
    void _kind;
    return group as CustomPanelGroup;
  }

  it("are manual once a profile is normalized", () => {
    const profile = skillProfileOf(richProfileSet());
    profile.customPanelGroups = [withoutKind()];
    expect(normalizeSkillProfile(profile).customPanelGroups?.[0]?.kind).toBe(
      "manual",
    );
  });

  it("import from a loadout file", () => {
    const data = presetExport();
    data.skillProfile.customPanelGroups = [withoutKind()];
    expect(invalidOrigins(data)).toEqual([]);
  });
});

describe("exporting", () => {
  it("round-trips the independent first-icon distances of a teammate CD grid", () => {
    const set = richProfileSet();
    const slots = set.monster.teammateCdPanelStyle.slots;
    slots.five.firstIconGap = 0;
    slots.twenty.leftFirstIconGap = 68;
    slots.twenty.rightFirstIconGap = 7;
    slots.iconGap = 0;
    const read = readBundle(JSON.parse(JSON.stringify(wholeBundle(set))));
    if (!read.success) throw new Error(read.issues.join("\n"));
    expect(
      unpackBundle(read.bundle).source.monster.teammateCdPanelStyle.slots,
    ).toEqual(slots);
  });
  it("leaves out an item that would not import, and keeps the rest", () => {
    const set = richProfileSet();
    (set.skill as { resourceSectionLayouts?: unknown }).resourceSectionLayouts =
      { professionCount: { scale: "big" } };
    const refs = listRefs(set);
    const { items, rejected } = buildItems(set, refs, new Map(), false);
    expect(rejected.map((item) => refId(item.ref))).toEqual([
      "skill.resources|",
    ]);
    expect(rejected[0]!.issue).toContain("scale");
    expect(items.map((item) => refId(item))).toEqual(
      refs.map((ref) => refId(ref)).filter((id) => id !== "skill.resources|"),
    );
  });

  it("writes nothing it could not read back", () => {
    const bundle = wholeBundle(richProfileSet());
    expect(invalidOrigins(bundle)).toEqual([]);
  });

  it("leaves out an item whose key is over the protocol's limit", () => {
    const set = richProfileSet();
    const long = "r".repeat(65);
    set.skill.skillCdRegions![0]!.id = long;
    const { items, rejected } = buildItems(
      set,
      listRefs(set),
      new Map(),
      false,
    );
    expect(rejected).toEqual([
      { ref: { kind: "skill.cdRegion", key: long }, issue: "key" },
    ]);
    expect(
      readBundle(JSON.parse(JSON.stringify(bundleOf(items)))).success,
    ).toBe(true);
  });
});

describe("reading", () => {
  it("reads a frame without a game window as no frame", () => {
    const frameOf = (frame: unknown) => {
      const bundle = JSON.parse(JSON.stringify(bundleOf([])));
      bundle.meta.frame = frame;
      const read = readBundle(bundle);
      if (!read.success) throw new Error(read.issues.join("\n"));
      return read.bundle.meta.frame;
    };
    const game = { left: 901, top: 108, width: 1600, height: 1200 };
    expect(frameOf({ width: 2560, height: 1440, game: null })).toBeNull();
    expect(frameOf({ width: 2560, height: 1440, game })).toEqual({
      width: 2560,
      height: 1440,
      game,
      panels: [],
    });
  });

  it("takes an over-long key as its item's problem, not the bundle's", () => {
    const bundle = deepCloneSettings(wholeBundle(richProfileSet()));
    const region = bundle.items.find((item) => item.kind === "skill.cdRegion")!;
    region.key = "r".repeat(65);
    expect(invalidOrigins(bundle)).toEqual([`skill.cdRegion|${region.key}`]);
  });
});
