import { describe, expect, it } from "vitest";
import { applyPlan } from "./apply";
import {
  blockingImports,
  ImportWrites,
  planUndo,
  receiptData,
  referencedAdditions,
  type Part,
  type ImportReceipt,
} from "./import-history";
import { differences, reverseChange } from "./undo-diff";
import { planImport, resolveSelection } from "./plan";
import { emptyProfileSet, normalizeProfileSet } from "./profile-set";
import { richProfileSet, wholeBundle } from "./test-fixtures";
import { KINDS, kindOf } from "./registry";
import { itemHash } from "./market";
import { unpackBundle } from "./unpack";
import type { ProfileSet } from "./types";
import type { Loadout } from "$lib/settings-store";

const target: Loadout = {
  id: "L",
  name: "Test",
  skillProfileId: "s",
  monsterProfileId: "m",
  liveProfileId: "l",
  damageProfileId: "d",
  linkedTalentStageCfgId: null,
  starterPlaceholder: false,
};
const available = new Set<Part>([
  "globals",
  "monster",
  "skill",
  "damage",
  "live",
]);
const empty = () => normalizeProfileSet(emptyProfileSet());

function install(
  before: ProfileSet,
  selected: string[],
  source = richProfileSet(),
) {
  const plan = planImport(unpackBundle(wholeBundle(source)), before, {
    mode: "merge",
  });
  const { rows } = resolveSelection(plan, new Set(selected));
  const trace = new ImportWrites();
  const after = applyPlan(plan, rows, {
    trace,
    useAuthorAudio: false,
    clipPhraseIds: null,
    resolveFontId: () => null,
  });
  const receipt: ImportReceipt = {
    id: "r",
    time: 1,
    title: selected.join(", "),
    target,
    created: false,
    previous: null,
    fonts: [],
    ...receiptData(before, after, rows, trace),
  };
  return { after, receipt };
}
function undo(r: ImportReceipt, current: ProfileSet, removeMoved = false) {
  const receipt = JSON.parse(JSON.stringify(r)) as ImportReceipt;
  const first = planUndo(receipt, current, available, new Set(), removeMoved);
  const keep = referencedAdditions(
    receipt,
    [{ loadout: target, set: current }],
    KINDS,
    first.draft,
  );
  return planUndo(receipt, current, available, keep, removeMoved);
}
describe("undoing imports", () => {
  it("round trips all supported items through a serialized receipt", () => {
    const source = richProfileSet();
    const original = empty();
    const selected = wholeBundle(source).items.map((r) => r.kind + "|" + r.key);
    const { after, receipt } = install(original, selected, source);
    expect(undo(receipt, after).draft).toEqual(original);
  });
  it("undoes six independent additions in any order and preserves local edits and deletions", () => {
    const source = richProfileSet();
    source.monster.dbmAliases = Object.fromEntries(
      Array.from({ length: 6 }, (_, i) => [3310021 + i, String(i)]),
    );
    const receipts: ImportReceipt[] = [];
    let state = empty();
    for (let i = 0; i < 6; i++) {
      const result = install(state, ["dbm.skill|" + (3310021 + i)], source);
      state = result.after;
      receipts.push(result.receipt);
    }
    state.monster.dbmAliases["3310022"] = "edited";
    delete state.monster.dbmAliases["3310023"];
    expect(blockingImports(receipts[0]!, receipts.slice(1))).toEqual([]);
    const restored = undo(receipts[0]!, state);
    expect(restored.draft.monster.dbmAliases).toEqual({
      "3310022": "edited",
      "3310024": "3",
      "3310025": "4",
      "3310026": "5",
    });
    expect(undo(receipts[1]!, restored.draft).kept).toHaveLength(1);
    expect(undo(receipts[2]!, restored.draft).draft.monster.dbmAliases).toEqual(
      restored.draft.monster.dbmAliases,
    );
  });
  it("undoes a supplementary CD and its new empty region without removing v1", () => {
    const one = install(empty(), ["dbm.skill|3310021"]);
    const two = install(one.after, ["skill.cd|1002"]);
    expect(two.after.skill.monitoredSkillIds).toContain(1002);
    expect(undo(two.receipt, two.after).draft).toEqual(one.after);
  });
  it("blocks an older write when a later import changes its target", () => {
    const one = install(empty(), ["dbm.skill|3310021"]);
    const source = richProfileSet();
    source.monster.dbmAliases["3310021"] = "v2";
    const two = install(one.after, ["dbm.skill|3310021"], source);
    expect(blockingImports(one.receipt, [two.receipt])).toEqual([
      {
        id: two.receipt.id,
        title: two.receipt.title,
        rev: undefined,
        time: two.receipt.time,
      },
    ]);
    expect(undo(two.receipt, two.after).draft).toEqual(one.after);
  });
  it("scopes placement conflicts to the loadout while content remains shared", () => {
    const source = richProfileSet();
    source.skill.overlayPositions.textBuffPanel = { x: 240, y: 618 };
    const one = install(richProfileSet(), ["layout.skill|"], source);
    source.skill.overlayPositions.textBuffPanel.x += 25;
    const two = install(one.after, ["layout.skill|"], source);
    expect(blockingImports(one.receipt, [two.receipt])).toHaveLength(1);
    const other = { ...target, id: "other" };
    expect(
      blockingImports(one.receipt, [{ ...two.receipt, target: other }]),
    ).toEqual([]);
    const rebound = { ...target, skillProfileId: "replacement" };
    expect(
      blockingImports(one.receipt, [{ ...two.receipt, target: rebound }]),
    ).toHaveLength(1);
    const detached = planUndo(
      one.receipt,
      one.after,
      available,
      new Set(),
      false,
      null,
    );
    expect(detached.draft.skill.overlayPositions.textBuffPanel).toEqual({
      x: 240,
      y: 618,
    });
    const content = install(empty(), ["dbm.skill|3310021"]);
    source.monster.dbmAliases["3310021"] = "v2";
    const newer = install(content.after, ["dbm.skill|3310021"], source);
    expect(
      blockingImports(content.receipt, [{ ...newer.receipt, target: other }]),
    ).toHaveLength(1);
  });
  it("splits legacy first resource overrides before undoing untouched fields", () => {
    const before = richProfileSet();
    const key = "bar:14011:14017";
    const position = { x: 30, y: 50 };
    const source = richProfileSet();
    source.skill.resourceSectionLayouts = { [key]: { position, scale: 1.6 } };
    const { after, receipt } = install(before, ["layout.skill|"], source);
    delete receipt.fingerprintVersion;
    receipt.writes = [
      {
        path: ["skill", "resourceSectionLayouts", key],
        after: { position, scale: 1.6 },
        owners: ["layout.skill|"],
      },
    ];
    after.skill.resourceSectionLayouts![key] = {
      position: { x: 32, y: 50 },
      scale: 1.6,
      visible: false,
    };
    const restored = undo(receipt, after);
    expect(restored.draft.skill.resourceSectionLayouts![key]).toEqual({
      position: { x: 32, y: 50 },
      visible: false,
    });
    expect(restored.keptChanges).toBe(1);
  });
  it("keeps a moved new panel with its dependencies unless removal is selected", () => {
    const original = empty();
    const { receipt, after } = install(original, [
      "panel.custom|panel_a",
      "dbm.skill|3310021",
    ]);
    const panel = after.skill.customPanelGroups!.find(
      (p) => p.id === "panel_a",
    )!;
    panel.position = { x: 123, y: 456 };
    panel.scale = 1.8;
    const retained = undo(receipt, after);
    expect(retained.moved).toHaveLength(1);
    expect(retained.draft.skill.customPanelGroups).toContainEqual(panel);
    expect(retained.draft.skill.userCounterRules).toEqual(
      after.skill.userCounterRules,
    );
    expect(retained.draft.globals.composites).toEqual(after.globals.composites);
    expect(retained.draft.monster.dbmAliases).toEqual(
      original.monster.dbmAliases,
    );
    expect(undo(receipt, after, true).draft).toEqual(original);
  });
  it("keeps a composite buff and its monitor when the imported icon was resized", () => {
    const { receipt, after } = install(empty(), ["buff.monitor|-101"]);
    after.skill.overlaySizes.iconBuffSizes[-101] = 56;
    const retained = undo(receipt, after);
    expect(retained.moved).toHaveLength(1);
    expect(retained.draft.skill.monitoredBuffIds).toContain(-101);
    expect(retained.draft.globals.composites).toEqual(after.globals.composites);
  });
  it("undoes pre-split receipts where the panel width was hashed as content", () => {
    const original = empty();
    const source = richProfileSet();
    source.monster.monsterBuffPanels.find(
      (p) => p.id === "burst",
    )!.style.rowWidth = 388;
    const { receipt, after } = install(
      original,
      ["panel.custom|panel_a", "monster.buffPanel|burst"],
      source,
    );
    // Reproduce the stored content and placement hashes of an old install.
    delete receipt.fingerprintVersion;
    for (const entry of receipt.entries) {
      const { kind, key } = entry.ref;
      if (kind !== "panel.custom" && kind !== "monster.buffPanel") continue;
      const data = kindOf(kind)!.extract(after, key);
      const content = { ...data };
      delete content.index;
      if (kind === "panel.custom") {
        delete content.position;
        delete content.scale;
        expect(content.style.rowWidth).toBe(320);
        entry.content = itemHash(content);
        entry.placement = itemHash([data.position, data.scale]);
      } else {
        const style = kindOf("monster.buffPanelStyle")!.extract(after, key);
        expect(style.rowWidth).toBe(388);
        entry.content = itemHash([content, style]);
        entry.placement = itemHash([
          kindOf("layout.monsterBuffPanel")!.extract(after, key),
        ]);
      }
    }
    expect(undo(receipt, after).draft).toEqual(original);
    const custom = after.skill.customPanelGroups!.find(
      (p) => p.id === "panel_a",
    )!;
    custom.position = { x: 120, y: 245 };
    expect(undo(receipt, after).moved).toHaveLength(1);
    expect(undo(receipt, after, true).draft).toEqual(original);
    custom.name = "locally renamed";
    expect(
      undo(receipt, after, true).draft.skill.customPanelGroups,
    ).toContainEqual(custom);
  });
  it("preserves an existing panel's edited position while restoring its scale", () => {
    const before = richProfileSet();
    const source = richProfileSet();
    const panel = source.skill.customPanelGroups![0]!;
    panel.position = { x: 900, y: 300 };
    panel.scale = 2;
    const { after, receipt } = install(before, ["layout.skill|"], source);
    after.skill.customPanelGroups![0]!.position = { x: 940, y: 300 };
    const restored = undo(receipt, after).draft.skill.customPanelGroups![0]!;
    expect(restored.position).toEqual({ x: 940, y: 300 });
    expect(restored.scale).toBe(before.skill.customPanelGroups![0]!.scale);
  });
  it("round trips changes to ordered lists across serialization", () => {
    const before = { ids: [1, 2, 3, 4, 5] },
      after = { ids: [4, 6, 2] };
    const changes = JSON.parse(JSON.stringify(differences(before, after)));
    for (const change of changes.reverse())
      expect(reverseChange(after, change)).toBe(true);
    expect(after).toEqual(before);
  });
});
