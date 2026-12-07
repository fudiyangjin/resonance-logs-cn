import { describe, expect, it } from "vitest";
import { buildLoadoutPresets } from "$lib/config/loadout-presets";
import { applyPlan } from "./apply";
import {
  buildImportRecord,
  groupShareImports,
  unconfirmedDependencies,
  localEdits,
  pinnedKeys,
  updateSelection,
  upsertRecord,
  MAX_IMPORT_RECORDS,
  type ShareImportRecord,
} from "./imports";
import { planImport, resolveSelection, type ImportPlan } from "./plan";
import { profileSetFromLegacy } from "./profile-set";
import { richProfileSet, wholeBundle } from "./test-fixtures";
import { refId, type ProfileSet, type ShareBundle } from "./types";
import { unpackBundle } from "./unpack";
import { CLIP_PREFIX, mapPhraseBindings } from "./voice";

const A = "dbm.skill|3310021";
const B = "dbm.skill|3310022";
const LISTING = {
  listingId: "k3j9",
  code: "AB12CD34",
  title: "S4",
  author: "玩家#7QK2M0",
  rev: 1,
};

function vanguard(): ProfileSet {
  const preset = buildLoadoutPresets("zh-CN").find(
    (item) => item.id === "vanguard",
  )!;
  return profileSetFromLegacy(preset.data).set;
}

/** The author's loadout with two boss timers. */
function author(aliases: Record<string, string>): ShareBundle {
  const set = richProfileSet();
  set.monster.dbmAliases = aliases;
  set.monster.dbmVoiceConfigs = {};
  return wholeBundle(set);
}

function plan(bundle: ShareBundle, target: ProfileSet): ImportPlan {
  return planImport(unpackBundle(bundle), target, {
    mode: "merge",
  });
}

/** Imports `origins` and records it, like the import wizard does. */
function importAndRecord(
  bundle: ShareBundle,
  target: ProfileSet,
  origins: string[],
  previous: ShareImportRecord | null = null,
): { after: ProfileSet; record: ShareImportRecord } {
  const p = plan(bundle, target);
  const { rows } = resolveSelection(p, new Set(origins));
  const after = applyPlan(p, rows, {
    useAuthorAudio: true,
    clipPhraseIds: null,
    resolveFontId: (id) => id,
  });
  const record = buildImportRecord({
    previous,
    listing: LISTING,
    loadoutId: "L1",
    bundle,
    rows,
    selected: new Set(origins),
    target: after,
    now: 1,
  });
  return { after, record };
}

describe("import records", () => {
  it("preselect only what the author changed or added", () => {
    const v1 = author({ "3310021": "撞球", "3310022": "分散" });
    const { after, record } = importAndRecord(v1, vanguard(), [A, B]);
    expect(Object.keys(record.items).sort()).toEqual([A, B]);

    const v2 = author({
      "3310021": "撞球！",
      "3310022": "分散",
      "3310099": "新机制",
    });
    const selection = updateSelection(plan(v2, after), v2, record);
    expect(selection.has(A)).toBe(true);
    expect(selection.has(B)).toBe(false);
    expect(selection.has("dbm.skill|3310099")).toBe(true);
    // Items the player skipped last time stay unselected even when they differ.
    expect(selection.has("buff.monitor|2110054")).toBe(false);
  });

  it("flag items the player edited since importing", () => {
    const v1 = author({ "3310021": "撞球", "3310022": "分散" });
    const { after, record } = importAndRecord(v1, vanguard(), [A, B]);
    after.monster.dbmAliases = {
      ...after.monster.dbmAliases,
      "3310022": "我改的",
    };

    const v2 = author({ "3310021": "撞球！", "3310022": "分散" });
    const p = plan(v2, after);
    expect(localEdits(p, record)).toEqual(new Set([B]));
    // B was edited but not changed by the author: not preselected, nothing overwritten.
    expect(updateSelection(p, v2, record).has(B)).toBe(false);

    after.monster.dbmAliases = {
      ...after.monster.dbmAliases,
      "3310021": "我也改了",
    };
    const both = plan(v2, after);
    const edits = localEdits(both, record);
    const selected = updateSelection(both, v2, record);
    expect([...selected].filter((origin) => edits.has(origin))).toEqual([]);
  });

  it("preselect an item whose recording the author replaced", () => {
    const withClip = (sha: string): ShareBundle => {
      const set = richProfileSet();
      set.monster.dbmAliases = { "3310021": "撞球", "3310022": "分散" };
      set.monster.dbmVoiceConfigs = {
        "3310021": { onCast: { enabled: true, phrase: { source: "auto" } } },
      };
      const bundle = wholeBundle(set);
      const item = bundle.items.find((entry) => refId(entry) === A)!;
      item.data = mapPhraseBindings(item.data, () => ({
        source: "phrase",
        phraseId: `${CLIP_PREFIX}c1`,
      }));
      bundle.assets = [
        {
          id: "c1",
          type: "audio/wav",
          sha256: sha.repeat(64),
          bytes: 1,
          durationMs: 400,
          fileName: "c1.wav",
          name: "",
          text: "",
          language: "zhCn",
          data: "",
        },
      ];
      return bundle;
    };
    const v1 = withClip("a");
    const { after, record } = importAndRecord(v1, vanguard(), [A, B]);
    expect(updateSelection(plan(v1, after), v1, record).has(A)).toBe(false);
    const v2 = withClip("b");
    const selection = updateSelection(plan(v2, after), v2, record);
    expect(selection.has(A)).toBe(true);
    expect(selection.has(B)).toBe(false);
  });

  it("skip a version by moving only the record on", () => {
    const v1 = author({ "3310021": "撞球", "3310022": "分散" });
    const { after, record } = importAndRecord(v1, vanguard(), [A]);
    // v2 changes only B, which was skipped; it also adds a timer.
    const v2 = author({
      "3310021": "撞球",
      "3310022": "分散！",
      "3310099": "新机制",
    });
    const skipped = buildImportRecord({
      previous: record,
      listing: { ...LISTING, rev: 2 },
      loadoutId: "L1",
      bundle: v2,
      rows: [],
      target: after,
      now: 2,
    });
    expect(skipped.rev).toBe(2);
    expect(skipped.items).toEqual(record.items);
    // What v2 offered counts as seen: v3 preselects only what changes again.
    expect(skipped.seen).toContain("dbm.skill|3310099");
    expect(updateSelection(plan(v2, after), v2, skipped).size).toBe(0);
  });

  it("flag items the player removed since importing", () => {
    const v1 = author({ "3310021": "撞球", "3310022": "分散" });
    const { after, record } = importAndRecord(v1, vanguard(), [A, B]);
    delete after.monster.dbmAliases["3310022"];
    const v2 = author({ "3310021": "撞球", "3310022": "分散！" });
    const p = plan(v2, after);
    // Restoring a locally deleted item requires an explicit choice.
    expect(updateSelection(p, v2, record).has(B)).toBe(false);
    expect(localEdits(p, record)).toEqual(new Set([B]));
  });

  it("keep earlier items when importing more of the same share", () => {
    const v1 = author({ "3310021": "撞球", "3310022": "分散" });
    const first = importAndRecord(v1, vanguard(), [A]);
    const second = importAndRecord(v1, first.after, [B], first.record);
    expect(Object.keys(second.record.items).sort()).toEqual([A, B]);
    expect(second.record.seen).toEqual(first.record.seen);
    expect(second.record.roots).toEqual([A, B]);
  });

  it("keep one record per share and loadout, newest first", () => {
    const base: ShareImportRecord = {
      ...LISTING,
      importedAt: 1,
      loadoutId: "L1",
      items: {},
      seen: [],
    };
    let records = upsertRecord([], base);
    records = upsertRecord(records, { ...base, loadoutId: "L2" });
    records = upsertRecord(records, { ...base, rev: 2 });
    expect(
      groupShareImports(records).map(([id, rows]) => [id, rows.length]),
    ).toEqual([
      ["L1", 1],
      ["L2", 1],
    ]);
    expect(records.map((r) => [r.loadoutId, r.rev])).toEqual([
      ["L1", 2],
      ["L2", 1],
    ]);
    for (let i = 0; i < MAX_IMPORT_RECORDS + 5; i += 1) {
      records = upsertRecord(records, { ...base, listingId: `x${i}` });
    }
    expect(records).toHaveLength(MAX_IMPORT_RECORDS);
  });
});

describe("updates in place", () => {
  const PANEL = "panel.custom|panel_a";
  const COUNTER = "counter.user|10001";
  const COMPOSITE = "buff.composite|-101";

  /** The author's loadout with its counter, panel and composite renamed. */
  function authored(names: {
    counter?: string;
    panel?: string;
    composite?: string;
  }): ShareBundle {
    const set = richProfileSet();
    const rename = <T extends { name: string }>(item: T, name?: string): T =>
      name ? { ...item, name } : item;
    set.skill.userCounterRules = set.skill.userCounterRules!.map((rule) =>
      rename(rule, names.counter),
    );
    set.skill.customPanelGroups = set.skill.customPanelGroups!.map((group) =>
      rename(group, names.panel),
    );
    set.globals.composites = set.globals.composites.map((composite) =>
      rename(composite, names.composite),
    );
    return wholeBundle(set);
  }

  /** An update the way the wizard runs it: pinned to the record, with the
   * rows it preselects. */
  function update(
    bundle: ShareBundle,
    target: ProfileSet,
    record: ShareImportRecord,
  ): { plan: ImportPlan; after: ProfileSet } {
    const p = planImport(unpackBundle(bundle), target, {
      mode: "merge",
      pinned: pinnedKeys(record),
    });
    const { rows } = resolveSelection(p, updateSelection(p, bundle, record));
    const after = applyPlan(p, rows, {
      useAuthorAudio: true,
      clipPhraseIds: null,
      resolveFontId: (id) => id,
    });
    return { plan: p, after };
  }

  function counterSource(set: ProfileSet): number | undefined {
    const panel = set.skill.customPanelGroups!.find(
      (group) => group.id === "panel_a",
    )!;
    return panel.entries.find((entry) => entry.sourceType === "counter")
      ?.sourceId;
  }

  it("keep a counter that got a fresh id under that id", () => {
    const target = vanguard();
    target.skill.userCounterRules = [
      { ...richProfileSet().skill.userCounterRules![0]!, name: "别的" },
    ];
    const first = importAndRecord(authored({}), target, [PANEL]);
    const moved = first.after.skill.userCounterRules!.find(
      (rule) => rule.name === "计数",
    )!.ruleId;
    expect(moved).not.toBe(10001);

    // v2 changes only the panel: the counter is the same one, not a new copy.
    const v2 = authored({ panel: "新面板" });
    const { plan: p, after } = update(v2, first.after, first.record);
    expect(p.byOrigin.get(COUNTER)?.ref.key).toBe(String(moved));
    expect(p.byOrigin.get(COUNTER)?.state).toBe("same");
    expect(
      after.skill.userCounterRules!.map((rule) => rule.name).sort(),
    ).toEqual(["别的", "计数"].sort());
    expect(counterSource(after)).toBe(moved);
  });

  it("flag a counter edited locally after it got a fresh id", () => {
    const target = vanguard();
    target.skill.userCounterRules = [
      { ...richProfileSet().skill.userCounterRules![0]!, name: "别的" },
    ];
    const first = importAndRecord(authored({}), target, [PANEL]);
    first.after.skill.userCounterRules =
      first.after.skill.userCounterRules!.map((rule) =>
        rule.name === "计数" ? { ...rule, name: "我改的" } : rule,
      );
    const { plan: p } = update(
      authored({ counter: "计数2" }),
      first.after,
      first.record,
    );
    expect(localEdits(p, first.record).has(COUNTER)).toBe(true);
  });

  it("requires confirmation to restore a deleted dependency of a selected panel", () => {
    const target = vanguard();
    target.skill.userCounterRules = [];
    const first = importAndRecord(authored({}), target, [PANEL]);
    expect(first.record.roots).toEqual([PANEL]);
    first.after.skill.userCounterRules = [];
    const next = authored({ panel: "新版面板" });
    const p = planImport(unpackBundle(next), first.after, {
      mode: "merge",
      pinned: pinnedKeys(first.record),
    });
    expect(updateSelection(p, next, first.record).has(COUNTER)).toBe(false);
    expect(
      unconfirmedDependencies(p, new Set([PANEL]), first.record).map(
        (row) => row.origin,
      ),
    ).toContain(COUNTER);
    expect(
      unconfirmedDependencies(p, new Set([PANEL, COUNTER]), first.record),
    ).toEqual([]);
  });

  it("replace a counter and a composite the author changed", () => {
    const target = vanguard();
    target.skill.userCounterRules = [];
    target.globals.composites = [];
    const first = importAndRecord(authored({}), target, [PANEL]);
    const v2 = authored({ counter: "计数2", composite: "组合2" });
    const { plan: p, after } = update(v2, first.after, first.record);
    expect(p.byOrigin.get(COUNTER)?.state).toBe("differs");
    expect(p.byOrigin.get(COMPOSITE)?.state).toBe("differs");
    expect(after.skill.userCounterRules!.map((rule) => rule.name)).toEqual([
      "计数2",
    ]);
    expect(
      after.globals.composites.map((item) => [item.id, item.name]),
    ).toEqual([[-101, "组合2"]]);
    expect(counterSource(after)).toBe(10001);
  });

  it("leave placement out of what counts as an edit", () => {
    const first = importAndRecord(authored({}), vanguard(), [PANEL]);
    const panel = first.after.skill.customPanelGroups!.find(
      (group) => group.id === "panel_a",
    )!;
    panel.position = { x: panel.position.x + 300, y: panel.position.y + 40 };
    const { plan: p } = update(authored({}), first.after, first.record);
    expect(p.byOrigin.get(PANEL)?.state).toBe("same");
    expect(localEdits(p, first.record).has(PANEL)).toBe(false);
  });
});
