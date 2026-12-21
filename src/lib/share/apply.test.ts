import { describe, expect, it } from "vitest";
import * as v from "valibot";
import { buildLoadoutPresets } from "$lib/config/loadout-presets";
import { MAX_MONITORED_SKILLS } from "$lib/skill-cd-layout";
import { frameTransform, roundScale } from "$lib/hud-layout/transform";
import { applyPlan, unappliedRows, writesMovedPlacement } from "./apply";
import { readBundleText } from "./bundle";
import {
  canonical,
  defaultSelectionOf,
  planImport,
  resolveSelection,
  type ImportPlan,
} from "./plan";
import { buffCompositeKind } from "./kinds/buff";
import { emptyProfileSet, profileSetFromLegacy } from "./profile-set";
import { comparable, richProfileSet, wholeBundle } from "./test-fixtures";
import type { ProfileSet, ShareBundle } from "./types";
import { unpackBundle } from "./unpack";

const noFonts = { resolveFontId: (id: string | null) => id };

function vanguard(): ProfileSet {
  const preset = buildLoadoutPresets("zh-CN").find(
    (item) => item.id === "vanguard",
  )!;
  return profileSetFromLegacy(preset.data).set;
}

function plan(
  bundle: ShareBundle,
  target: ProfileSet,
  mode: "merge" | "new" = "merge",
): ImportPlan {
  return planImport(unpackBundle(bundle), target, {
    mode,
  });
}

function importOrigins(p: ImportPlan, origins: string[]): ProfileSet {
  const { rows } = resolveSelection(p, new Set(origins));
  return applyPlan(p, rows, {
    useAuthorAudio: true,
    clipPhraseIds: null,
    ...noFonts,
  });
}

/** `set` with the paths in `except` removed, for "nothing else changed". */
function without(set: ProfileSet, except: string[]): string {
  type Node = { [key: string]: Node };
  const copy = JSON.parse(JSON.stringify(comparable(set))) as Node;
  for (const path of except) {
    const parts = path.split(".");
    let node = copy;
    for (const part of parts.slice(0, -1)) node = node[part]!;
    delete node[parts.at(-1)!];
  }
  return canonical(copy);
}

describe("import plan", () => {
  it("imports one DBM entry and nothing else", () => {
    const target = vanguard();
    const p = plan(wholeBundle(richProfileSet()), target);
    const result = importOrigins(p, ["dbm.skill|3310021"]);
    expect(result.monster.dbmAliases).toEqual({ "3310021": "撞球" });
    expect(result.monster.dbmVoiceConfigs?.["3310021"]?.onCast?.phrase).toEqual(
      {
        source: "custom",
        text: "撞球",
      },
    );
    const touched = ["monster.dbmAliases", "monster.dbmVoiceConfigs"];
    expect(without(result, touched)).toBe(without(target, touched));
  });

  it("imports a fantasy shared before schema nine under its skill id", () => {
    const bundle = wholeBundle(richProfileSet());
    const item = bundle.items.find(
      (entry) => entry.kind === "fantasy.monster",
    )!;
    // Such packages keyed the fantasy by its summon's monster id (3944's).
    item.key = "3000038";
    const result = importOrigins(plan(bundle, vanguard()), [
      "fantasy.monster|3000038",
    ]);
    expect(result.monster.fantasyWhitelistSkillIds).toContain(3944);
    expect(result.monster.fantasyWhitelistSkillIds).not.toContain(3000038);
    expect(result.monster.fantasyAliases).toEqual({ "3944": "幻" });
  });

  it("is idempotent", () => {
    const bundle = wholeBundle(richProfileSet());
    const once = importOrigins(plan(bundle, vanguard()), [
      "buff.monitor|2110054",
      "teammate.buff|buff:600",
    ]);
    const twice = importOrigins(plan(bundle, once), [
      "buff.monitor|2110054",
      "teammate.buff|buff:600",
    ]);
    expect(canonical(comparable(twice))).toBe(canonical(comparable(once)));
  });

  it("brings missing dependencies along", () => {
    const p = plan(wholeBundle(richProfileSet()), vanguard());
    const { rows, auto } = resolveSelection(p, new Set(["buff.monitor|-101"]));
    expect(auto).toEqual(new Set(["buff.composite|-101", "buff.group|grp_b"]));
    expect(rows.map((row) => row.kind)).toEqual([
      "buff.composite",
      "buff.group",
      "buff.monitor",
    ]);
  });

  it("gives a colliding composite a new id", () => {
    const target = vanguard();
    target.globals.composites = [{ id: -101, name: "别的", memberIds: [1, 2] }];
    const p = plan(wholeBundle(richProfileSet()), target);
    const result = importOrigins(p, ["buff.monitor|-101"]);
    const imported = result.globals.composites.find(
      (item) => item.name === "组合",
    )!;
    expect(imported.id).not.toBe(-101);
    expect(
      result.globals.composites.find((item) => item.id === -101)?.name,
    ).toBe("别的");
    expect(result.skill.monitoredBuffIds).toContain(imported.id);
    expect(result.skill.monitoredBuffIds).not.toContain(-101);
  });

  it("places the icon under the remapped composite id when importing a layout", () => {
    const target = vanguard();
    target.skill.overlayPositions.iconBuffPositions[-101] = { x: 18, y: 23 };
    target.skill.overlaySizes.iconBuffSizes[-101] = 48;
    target.globals.composites = [
      { id: -101, name: "Local", memberIds: [1, 2] },
    ];
    const source = richProfileSet();
    source.skill.overlayPositions.iconBuffPositions[-101] = { x: 233, y: 678 };
    source.skill.overlaySizes.iconBuffSizes[-101] = 32;
    const p = plan(wholeBundle(source), target);
    const result = importOrigins(p, ["buff.monitor|-101", "layout.skill|"]);
    const id = Number(p.byOrigin.get("buff.monitor|-101")!.ref.key);
    expect(id).not.toBe(-101);
    expect(result.skill.overlayPositions.iconBuffPositions[id]).toEqual({
      x: 233,
      y: 678,
    });
    expect(result.skill.overlaySizes.iconBuffSizes[id]).toBe(32);
    expect(result.skill.overlayPositions.iconBuffPositions[-101]).toEqual({
      x: 18,
      y: 23,
    });
    expect(result.skill.overlaySizes.iconBuffSizes[-101]).toBe(48);
  });

  it("rewrites a colliding counter id while keeping its ring panel", () => {
    const target = vanguard();
    const rich = richProfileSet();
    const source = rich.skill.customPanelGroups![0]!;
    source.entries = source.entries.filter(
      (entry) => entry.sourceType === "counter",
    );
    source.appearance = "ring";
    target.skill.userCounterRules = [
      { ...rich.skill.userCounterRules![0]!, name: "别的" },
    ];
    const p = plan(wholeBundle(rich), target);
    const result = importOrigins(p, ["panel.custom|panel_a"]);
    const rules = result.skill.userCounterRules ?? [];
    const imported = rules.find((rule) => rule.name === "计数")!;
    expect(imported.ruleId).not.toBe(10001);
    expect(rules.find((rule) => rule.ruleId === 10001)?.name).toBe("别的");
    const panel = result.skill.customPanelGroups!.find(
      (group) => group.id === "panel_a",
    )!;
    expect(panel.appearance).toBe("ring");
    expect(panel.entries).toEqual([
      { ...source.entries[0], sourceId: imported.ruleId },
    ]);
  });

  it("keeps where the player put containers they already have", () => {
    const rich = richProfileSet();
    const group = rich.damage.groups[0]!;
    const panel = rich.skill.customPanelGroups![0]!;
    const target = vanguard();
    target.damage.groups = [
      { ...clone(group), name: "我的", layout: { x: 900, y: 500, scale: 1.5 } },
    ];
    target.skill.customPanelGroups = [
      {
        ...clone(panel),
        name: "我的",
        position: { x: 700, y: 300 },
        scale: 1.5,
      },
    ];
    const p = plan(wholeBundle(rich), target);
    // Moving a container is not a difference; renaming it is.
    expect(p.byOrigin.get(`damage.group|${group.id}`)?.changes).toEqual([
      "name",
    ]);
    expect(p.byOrigin.get("panel.custom|panel_a")?.changes).toEqual(["name"]);
    // Merging takes the content by default, not the layout.
    const selected = defaultSelectionOf(p);
    expect(selected.has("layout.damage|")).toBe(false);
    expect(selected.has("layout.skill|")).toBe(false);
    const result = importOrigins(p, [...selected]);
    const merged = result.damage.groups.find((item) => item.id === group.id)!;
    expect([merged.name, merged.layout]).toEqual([
      group.name,
      { x: 900, y: 500, scale: 1.5 },
    ]);
    const mergedPanel = result.skill.customPanelGroups!.find(
      (item) => item.id === "panel_a",
    )!;
    expect([mergedPanel.name, mergedPanel.position, mergedPanel.scale]).toEqual(
      [panel.name, { x: 700, y: 300 }, 1.5],
    );
  });

  it("moves the player's containers by a layout shared alone", () => {
    const rich = richProfileSet();
    rich.damage.groups[0]!.layout = { x: 11, y: 22, scale: 1.25 };
    const group = rich.damage.groups[0]!;
    const target = vanguard();
    target.damage.groups = [
      { ...clone(group), layout: { x: 900, y: 500, scale: 1.5 } },
    ];
    // Only the positions: the bundle carries no damage groups.
    const bundle = wholeBundle(rich);
    bundle.items = bundle.items.filter((item) => item.kind === "layout.damage");
    const p = plan(bundle, target);
    expect(p.byOrigin.get("layout.damage|")?.state).toBe("differs");
    const result = importOrigins(p, ["layout.damage|"]);
    expect(
      result.damage.groups.find((item) => item.id === group.id)?.layout,
    ).toEqual({ x: 11, y: 22, scale: 1.25 });
  });

  it("puts new containers where the author had them", () => {
    const rich = richProfileSet();
    rich.damage.groups[0]!.layout = { x: 11, y: 22, scale: 1.25 };
    rich.skill.customPanelGroups![0]!.position = { x: 321, y: 123 };
    const group = rich.damage.groups[0]!;
    const p = plan(wholeBundle(rich), vanguard());
    const result = importOrigins(p, [
      "panel.custom|panel_a",
      `damage.group|${group.id}`,
    ]);
    expect(
      result.damage.groups.find((item) => item.id === group.id)?.layout,
    ).toEqual({ x: 11, y: 22, scale: 1.25 });
    expect(
      result.skill.customPanelGroups!.find((item) => item.id === "panel_a")
        ?.position,
    ).toEqual({ x: 321, y: 123 });
  });

  it("puts new containers on this machine's game window, not the author's", () => {
    const rich = richProfileSet();
    const panel = rich.skill.customPanelGroups![0]!;
    // Near the right edge of the author's 2560x1440 screen.
    panel.position = { x: 2200, y: 40 };
    const transform = frameTransform(
      {
        width: 2560,
        height: 1440,
        game: { left: 0, top: 0, width: 2560, height: 1440 },
      },
      {
        width: 1920,
        height: 1080,
        game: { left: 0, top: 0, width: 1920, height: 1080 },
      },
    )!;
    const unpacked = unpackBundle(wholeBundle(rich), transform);
    const picked = new Set(["panel.custom|panel_a"]);

    const fresh = planImport(unpacked, vanguard(), { mode: "merge" });
    const freshRows = resolveSelection(fresh, picked).rows;
    expect(writesMovedPlacement(fresh, unpacked.moved, freshRows)).toBe(true);
    const added = applyPlan(fresh, freshRows, {
      useAuthorAudio: true,
      clipPhraseIds: null,
      ...noFonts,
    }).skill.customPanelGroups!.find((item) => item.id === "panel_a")!;
    expect([added.position, added.scale]).toEqual([
      { x: 1650, y: 30 },
      roundScale(panel.scale * 0.75),
    ]);

    // A panel the player has keeps their place: nothing moved is written.
    const target = vanguard();
    target.skill.customPanelGroups = [
      { ...clone(panel), position: { x: 700, y: 300 } },
    ];
    const merge = planImport(unpacked, target, { mode: "merge" });
    const mergeRows = resolveSelection(merge, picked).rows;
    expect(writesMovedPlacement(merge, unpacked.moved, mergeRows)).toBe(false);
  });

  it("swaps two skills' cells the author swapped", () => {
    const withCells = (a: number, b: number): ProfileSet => {
      const set = richProfileSet();
      const [main, second] = set.skill.skillCdRegions!;
      main!.positions = {
        1001: { row: 0, column: a },
        1002: { row: 0, column: b },
      };
      second!.positions = {};
      return set;
    };
    const p = plan(wholeBundle(withCells(1, 0)), withCells(0, 1));
    const result = importOrigins(p, ["skill.cd|1001", "skill.cd|1002"]);
    expect(result.skill.skillCdRegions![0]!.positions).toEqual({
      1001: { row: 0, column: 1 },
      1002: { row: 0, column: 0 },
    });
  });

  it("reports the skills a full grid has no room for", () => {
    const bundle = wholeBundle(richProfileSet());
    const full = vanguard();
    full.skill.monitoredSkillIds = Array.from(
      { length: MAX_MONITORED_SKILLS },
      (_, i) => 900_001 + i,
    );
    // The player's own announcement of that skill.
    const mine = {
      cast: { enabled: true, phrase: { source: "auto" as const } },
    };
    full.skill.skillVoiceConfigs = { "1001": mine };
    for (const [target, expected] of [
      [full, ["skill.cd|1001"]],
      [vanguard(), []],
    ] as const) {
      const p = plan(bundle, target);
      const { rows } = resolveSelection(p, new Set(["skill.cd|1001"]));
      const result = importOrigins(p, ["skill.cd|1001"]);
      expect(unappliedRows(p, rows, result).map((row) => row.origin)).toEqual(
        expected,
      );
    }
    // What is not imported leaves the player's voice alone too.
    const p = plan(bundle, full);
    const result = importOrigins(p, ["skill.cd|1001"]);
    expect(result.skill.skillVoiceConfigs?.["1001"]).toEqual(mine);
  });

  it("keeps the phrases of an old loadout file restored on its machine", () => {
    const preset = buildLoadoutPresets("zh-CN")[0]!;
    const data = structuredClone(preset.data);
    data.monsterProfile.dbmAliases = { "3310021": "撞球" };
    data.monsterProfile.dbmVoiceConfigs = {
      "3310021": {
        onCast: { enabled: true, phrase: { source: "phrase", phraseId: "p1" } },
      },
    };
    const read = readBundleText(JSON.stringify(data));
    if (!read.success) throw new Error(read.error);
    const p = planImport(unpackBundle(read.bundle), emptyProfileSet(), {
      mode: "new",
    });
    const { rows } = resolveSelection(p, defaultSelectionOf(p));
    const phraseOf = (localPhrases: Set<string>) =>
      applyPlan(p, rows, {
        ...noFonts,
        useAuthorAudio: false,
        clipPhraseIds: null,
        localPhrases,
      }).monster.dbmVoiceConfigs?.["3310021"]?.onCast?.phrase;
    expect(phraseOf(new Set(["p1"]))).toEqual({
      source: "phrase",
      phraseId: "p1",
    });
    // Another machine has no such phrase: the name is read.
    expect(phraseOf(new Set())).toEqual({ source: "auto" });
  });

  it("keeps the player's own buff alias", () => {
    const target = vanguard();
    target.globals.buffAliases = { "2110054": "我的" };
    const result = importOrigins(plan(wholeBundle(richProfileSet()), target), [
      "buff.monitor|2110054",
    ]);
    expect(result.globals.buffAliases["2110054"]).toBe("我的");
  });

  it("marks rows new, same, differs, unsupported and invalid", () => {
    const rich = richProfileSet();
    const bundle = wholeBundle(rich);
    bundle.items.push(
      { kind: "future.kind", v: 1, key: "1", data: {} },
      { kind: "dbm.skill", v: 1, key: "1", data: { alias: "" } },
    );
    const target = clone(rich);
    target.monster.dbmAliases = { "3310021": "别名" };
    const p = plan(bundle, target);
    const state = (origin: string) => p.byOrigin.get(origin)?.state;
    expect(state("skill.cd|1001")).toBe("same");
    expect(state("dbm.skill|3310021")).toBe("differs");
    expect(p.byOrigin.get("dbm.skill|3310021")?.changes).toEqual(["alias"]);
    expect(state("future.kind|1")).toBe("unsupported");
    expect(state("dbm.skill|1")).toBe("invalid");
    const vanguardPlan = plan(bundle, vanguard());
    expect(vanguardPlan.byOrigin.get("dbm.skill|3310021")?.state).toBe("new");
  });

  it("defaults to content only when merging, everything when new", () => {
    const bundle = wholeBundle(richProfileSet());
    const merge = defaultSelectionOf(plan(bundle, vanguard()));
    expect(merge.has("dbm.skill|3310021")).toBe(true);
    expect(merge.has("monster.style|")).toBe(false);
    expect(merge.has("layout.skill|")).toBe(false);
    const fresh = plan(bundle, emptyProfileSet(), "new");
    const all = defaultSelectionOf(fresh);
    expect(all.has("layout.skill|")).toBe(true);
    // A new loadout takes items equal to its defaults too (an update follows them).
    const same = fresh.rows.filter((row) => row.state === "same");
    expect(same.length).toBeGreaterThan(0);
    expect(same.every((row) => all.has(row.origin))).toBe(true);
    const result = importOrigins(fresh, [...all]);
    expect(comparable(result)).toEqual(comparable(fresh.source));
  });
});

describe("composite member names", () => {
  it("come along with the composite, the player's own names winning", () => {
    const target = vanguard();
    delete target.globals.buffAliases["2110054"];
    const named = importOrigins(plan(wholeBundle(richProfileSet()), target), [
      "buff.composite|-101",
    ]);
    expect(named.globals.buffAliases["2110054"]).toBe("别名");
    expect(
      named.globals.composites.some((item) => "memberAliases" in item),
    ).toBe(false);

    target.globals.buffAliases["2110054"] = "我的";
    const kept = importOrigins(plan(wholeBundle(richProfileSet()), target), [
      "buff.composite|-101",
    ]);
    expect(kept.globals.buffAliases["2110054"]).toBe("我的");
  });

  it("are optional and limited to the members", () => {
    const definition = { name: "组合", memberIds: [1, 2] };
    expect(v.parse(buffCompositeKind.schema, definition)).not.toHaveProperty(
      "memberAliases",
    );
    expect(
      v.parse(buffCompositeKind.schema, {
        ...definition,
        memberAliases: { "1": "甲", "3": "外人" },
      }).memberAliases,
    ).toEqual({ "1": "甲" });
  });
});

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
