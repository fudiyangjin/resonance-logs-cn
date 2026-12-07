import { describe, expect, it } from "vitest";
import {
  createMonsterBuffPanel,
  setMonsterBuffEntry,
} from "$lib/monster-buff-panels";
import { applyPlan, unappliedRows } from "./apply";
import { buildItems, readBundleText } from "./bundle";
import { buildImportRecord, localEdits, updateSelection } from "./imports";
import { monsterPanelConflicts, planImport, resolveSelection } from "./plan";
import { emptyProfileSet } from "./profile-set";
import { richProfileSet, wholeBundle } from "./test-fixtures";
import { refId, type ItemRef, type ProfileSet } from "./types";
import { planItems } from "./tree";
import { unpackBundle } from "./unpack";

const panel: ItemRef = { kind: "monster.buffPanel", key: "burst" };
const buff: ItemRef = { kind: "monster.buff", key: "502" };
const look: ItemRef = { kind: "monster.buffPanelStyle", key: "burst" };
const geometry: ItemRef = { kind: "layout.monsterBuffPanel", key: "burst" };
const options = {
  useAuthorAudio: false,
  clipPhraseIds: null,
  resolveFontId: () => null,
};
function bundleOf(source: ProfileSet, refs: ItemRef[]) {
  const { items, rejected } = buildItems(source, refs, new Map(), false);
  expect(rejected).toEqual([]);
  const bundle = { ...wholeBundle(source), items };
  const read = readBundleText(JSON.stringify(bundle));
  if (!read.success) throw new Error(read.issues.join(","));
  return read.bundle;
}
function prepare(
  source: ProfileSet,
  target: ProfileSet,
  refs: ItemRef[],
  mode: "merge" | "new" = "merge",
) {
  const bundle = bundleOf(source, refs);
  const plan = planImport(unpackBundle(bundle), target, { mode });
  const { rows } = resolveSelection(plan, new Set(refs.map(refId)));
  return { plan, rows, bundle };
}
describe("monster panel sharing", () => {
  it("shares one buff with its source and voice, without pulling its panel", () => {
    const source = richProfileSet(),
      target = emptyProfileSet();
    const { plan, rows, bundle } = prepare(source, target, [buff]);
    expect(bundle.items.map(refId)).toEqual([refId(buff)]);
    const after = applyPlan(plan, rows, options);
    expect(after.monster.monsterBuffPanels).toHaveLength(1);
    expect(after.monster.monsterBuffPanels[0]!.entries).toEqual([
      { buffId: 502, scope: "self" },
    ]);
    expect(after.monster.monsterBuffVoiceConfigs?.["502"]).toEqual(
      source.monster.monsterBuffVoiceConfigs?.["502"],
    );
  });
  it("keeps the local group for a single buff and previews a move to the default panel", () => {
    const source = richProfileSet();
    const target = richProfileSet();
    const id = 502;
    source.monster.monsterBuffPanels = setMonsterBuffEntry(
      source.monster.monsterBuffPanels,
      id,
      "default",
      "global",
    );
    const single = prepare(source, target, [buff]);
    const kept = applyPlan(single.plan, single.rows, options);
    expect(kept.monster.monsterBuffPanels[1]!.entries).toContainEqual({
      buffId: id,
      scope: "global",
    });
    expect(
      kept.monster.monsterBuffPanels[0]!.entries.some(
        (entry) => entry.buffId === id,
      ),
    ).toBe(false);
    const grouped = prepare(source, target, [{ ...panel, key: "default" }]);
    const conflicts = monsterPanelConflicts(grouped.plan, grouped.rows);
    expect(conflicts.map((c) => c.buffId)).toEqual([id]);
    const adopted = applyPlan(grouped.plan, grouped.rows, {
      ...options,
      adoptedMonsterBuffs: new Set(conflicts.map((c) => c.key)),
    });
    expect(
      adopted.monster.monsterBuffPanels[0]!.entries.some(
        (entry) => entry.buffId === id,
      ),
    ).toBe(true);
    expect(
      adopted.monster.monsterBuffPanels[1]!.entries.some(
        (entry) => entry.buffId === id,
      ),
    ).toBe(false);
  });
  it("takes missing members even when the target already has a pin", () => {
    const target = emptyProfileSet();
    target.monster.buffPriorityIds = [501];
    const { plan, rows } = prepare(richProfileSet(), target, [panel]);
    expect(
      applyPlan(plan, rows, options).monster.monsterBuffPanels[1]!.entries.map(
        (e) => e.buffId,
      ),
    ).toEqual([501, 502]);
  });
  it("previews conflicts against existing membership and keeps unrelated local entries", () => {
    const source = richProfileSet(),
      target = emptyProfileSet();
    const mine = createMonsterBuffPanel(
      target.monster.panelStyle,
      1,
      "local",
      "Burst",
    );
    mine.entries = [
      { buffId: 502, scope: "self" },
      { buffId: 503, scope: "global" },
    ];
    target.monster.monsterBuffPanels.push(mine);
    const { plan, rows, bundle } = prepare(source, target, [panel]);
    expect(new Set(bundle.items.map(refId))).toEqual(
      new Set([
        refId(panel),
        refId(buff),
        "monster.buff|501",
        refId(look),
        refId(geometry),
      ]),
    );
    const conflicts = monsterPanelConflicts(plan, rows);
    expect(conflicts.map((c) => c.buffId)).toEqual([502]);
    expect(
      planItems(plan.rows).find((item) => item.id === refId(buff))?.subtitle,
    ).toContain("Burst");
    const kept = applyPlan(plan, rows, options);
    expect(kept.monster.monsterBuffPanels[1]!.entries).toEqual(mine.entries);
    const moved = applyPlan(plan, rows, {
      ...options,
      adoptedMonsterBuffs: new Set([conflicts[0]!.key]),
    });
    expect(moved.monster.monsterBuffPanels[1]!.entries).toEqual([
      mine.entries[1],
    ]);
    expect(moved.monster.monsterBuffPanels[2]).toMatchObject({
      id: "burst",
      position: { x: 440, y: 220 },
      scale: 1.25,
      entries: source.monster.monsterBuffPanels[1]!.entries,
    });
    const again = prepare(source, moved, [panel]);
    expect(applyPlan(again.plan, again.rows, options)).toEqual(moved);
  });
  it("imports presentation independently and preserves existing placement and style on content merge", () => {
    const source = richProfileSet(),
      target = richProfileSet();
    const mine = target.monster.monsterBuffPanels[1]!;
    mine.position = { x: 12, y: 27 };
    mine.style.fontSize = 27;
    const content = prepare(source, target, [panel]);
    const kept = applyPlan(content.plan, content.rows, options).monster
      .monsterBuffPanels[1]!;
    expect(kept.position).toEqual(mine.position);
    expect(kept.style.fontSize).toBe(27);
    for (const ref of [geometry, look]) {
      const { plan, rows } = prepare(source, target, [ref]);
      const item = applyPlan(plan, rows, options).monster.monsterBuffPanels[1]!;
      expect(item.position).toEqual(
        ref === geometry
          ? source.monster.monsterBuffPanels[1]!.position
          : mine.position,
      );
      expect(item.style.fontSize).toBe(
        ref === look ? source.monster.monsterBuffPanels[1]!.style.fontSize : 27,
      );
      const missing = prepare(source, emptyProfileSet(), [ref]);
      const draft = applyPlan(missing.plan, missing.rows, options);
      expect(draft.monster.monsterBuffPanels).toHaveLength(1);
      expect(unappliedRows(missing.plan, missing.rows, draft)).toHaveLength(1);
    }
  });
  it("shares discovery with the default panel and retains pin-only entries as pins", () => {
    const source = richProfileSet();
    source.monster.selfAppliedMonitorAll = true;
    source.monster.buffPriorityIds.push(42);
    const selected = prepare(
      source,
      emptyProfileSet(),
      [{ ...panel, key: "default" }],
      "new",
    );
    const imported = applyPlan(selected.plan, selected.rows, options);
    expect(imported.monster.selfAppliedMonitorAll).toBe(true);
    expect(imported.monster.buffPriorityIds).toContain(42);
    expect(
      imported.monster.monsterBuffPanels[0]!.entries.map((e) => e.buffId),
    ).not.toContain(42);
    const other = prepare(source, emptyProfileSet(), [panel]);
    expect(
      applyPlan(other.plan, other.rows, options).monster.selfAppliedMonitorAll,
    ).toBe(false);
  });
  it("tracks local regrouping separately from moving the HUD when updating a share code", () => {
    const source = richProfileSet();
    const first = prepare(source, emptyProfileSet(), [panel]);
    const target = applyPlan(first.plan, first.rows, options);
    const record = buildImportRecord({
      previous: null,
      listing: {
        listingId: "share",
        code: "RL-1234-5678",
        title: "Team",
        author: "A",
        rev: 1,
      },
      loadoutId: "L",
      bundle: first.bundle,
      rows: first.rows,
      target,
      now: 10,
    });
    target.monster.monsterBuffPanels[1]!.position = { x: 22, y: 11 };
    source.monster.monsterBuffPanels[1]!.name = "Renamed";
    source.monster.monsterBuffPanels[1]!.style.fontSize = 30;
    source.monster.monsterBuffPanels[1]!.position.x += 20;
    let next = prepare(source, target, [panel]);
    expect(localEdits(next.plan, record).size).toBe(0);
    target.monster.monsterBuffPanels = setMonsterBuffEntry(
      target.monster.monsterBuffPanels,
      502,
      "default",
      "self",
    );
    next = prepare(source, target, [panel]);
    expect(localEdits(next.plan, record)).toEqual(new Set([refId(panel)]));
    expect(updateSelection(next.plan, next.bundle, record)).toEqual(
      new Set([refId(panel)]),
    );
    const updated = applyPlan(next.plan, next.rows, options);
    expect(updated.monster.monsterBuffPanels).toHaveLength(2);
    expect(updated.monster.monsterBuffPanels[1]).toMatchObject({
      name: "Renamed",
      position: { x: 22, y: 11 },
      entries: [{ buffId: 501, scope: "global" }],
    });
  });
});
