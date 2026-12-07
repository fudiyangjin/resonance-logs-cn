import { describe, expect, it } from "vitest";
import type { BuffUpdateState } from "$lib/api";
import {
  indexTeammateColumns,
  projectTeammateBuffs,
  orderTeammateUuids,
} from "./monster-teammate-projection";

function buff(baseId: number, createTimeMs: number): BuffUpdateState {
  return {
    baseId,
    layer: 1,
    durationMs: 10_000,
    createTimeMs,
    sourceRemodelLevel: null,
  };
}

describe("projectTeammateBuffs", () => {
  const column = (id: number) => ({
    key: `buff:${id}`,
    label: `Buff ${id}`,
    buffIds: [id],
  });
  const index = indexTeammateColumns([
    column(2),
    {
      key: "category:food",
      label: "Food",
      categoryKey: "food",
      buffIds: [1, 2],
    },
    column(1),
    ...Array.from({ length: 100 }, (_, n) => column(100 + n)),
  ]);
  const permanent = (id: number, layer: number) => ({
    ...buff(id, 0),
    durationMs: 0,
    layer,
  });
  function project(values: BuffUpdateState[], now: number) {
    return projectTeammateBuffs({
      index,
      buffs: new Map([["live", new Map(values.map((b) => [b.baseId, b]))]]),
      dead: new Set(["dead"]),
      placement: "last",
      now,
      playerName: (id) => id,
      buffName: (id) => `Alias ${id}`,
      alerts: {},
    });
  }

  it.each([0, 1, 3])(
    "includes permanent layer %i in direct and category columns",
    (layer) => {
      const result = project([permanent(1, layer)], 30_000);
      expect(result.columns.map((c) => c.key)).toEqual([
        "category:food",
        "buff:1",
      ]);
      expect([...result.rows[0]!.cells.keys()]).toEqual([
        "category:food",
        "buff:1",
      ]);
      for (const cell of result.rows[0]!.cells.values()) {
        expect(cell).toMatchObject({
          buffId: 1,
          valueText: "∞",
          metaText: layer > 1 ? "x3" : undefined,
        });
        expect(cell.temporal).toBeUndefined();
      }
      expect(result.rows[0]!.cells.get("category:food")?.buffName).toBe(
        "Alias 1",
      );
      expect(result.rows[1]?.cells.size).toBe(0);
      expect(result.nextDeadlineMs).toBeNull();
    },
  );

  it("picks the newest active category member and falls back at its deadline", () => {
    const snapshot = [permanent(1, 0), { ...buff(2, 1_000), layer: 0 }];
    const before = project(snapshot, 10_999);
    expect(before.rows[0]!.cells.get("category:food")?.buffId).toBe(2);
    expect([...before.rows[0]!.cells.keys()]).toEqual([
      "buff:2",
      "category:food",
      "buff:1",
    ]);
    expect(before.nextDeadlineMs).toBe(11_000);
    const after = project(snapshot, 11_000);
    expect(after.rows[0]!.cells.get("category:food")?.buffId).toBe(1);
    expect(after.rows[0]!.cells.has("buff:2")).toBe(false);
    expect(after.nextDeadlineMs).toBeNull();
  });

  it("removes withdrawn buffs and keeps only dead empty rows without spare cells", () => {
    const result = project([buff(999, 0)], 100);
    expect(result.columns).toEqual([]);
    expect(
      result.rows.map((row) => [row.teammateEntityUuid, row.cells.size]),
    ).toEqual([["dead", 0]]);
    expect(result.nextDeadlineMs).toBeNull();
    expect(project([], 100)).toEqual(result);
  });

  it("matches one buff in every configured category", () => {
    const result = projectTeammateBuffs({
      index: indexTeammateColumns(
        ["food", "alchemy"].map((key) => ({
          key,
          label: key,
          buffIds: [1],
          categoryKey: key as "food" | "alchemy",
        })),
      ),
      buffs: new Map([["live", new Map([[1, buff(1, 0)]])]]),
      dead: new Set(),
      placement: "keep",
      now: 0,
      playerName: (id) => id,
      buffName: String,
      alerts: {},
    });
    expect([...result.rows[0]!.cells.keys()]).toEqual(["food", "alchemy"]);
  });
});

describe("orderTeammateUuids", () => {
  it("sorts by code unit and moves dead uuids last", () => {
    expect(
      orderTeammateUuids(["9", "10", "2"], new Set(["9"]), "last"),
    ).toEqual(["10", "2", "9"]);
  });

  it("moves dead uuids first without changing their relative order", () => {
    expect(
      orderTeammateUuids(["9", "10", "2"], new Set(["9", "2"]), "first"),
    ).toEqual(["2", "9", "10"]);
  });

  it("leaves dead uuids in the stable order when placement is keep", () => {
    expect(
      orderTeammateUuids(["9", "10", "2"], new Set(["10"]), "keep"),
    ).toEqual(["10", "2", "9"]);
  });

  it("collapses duplicate uuids", () => {
    expect(orderTeammateUuids(["b", "a", "b"], new Set(), "last")).toEqual([
      "a",
      "b",
    ]);
  });

  it("keeps a dead uuid that is not a buff-map key", () => {
    expect(
      orderTeammateUuids(
        ["living", "dead-only"],
        new Set(["dead-only"]),
        "last",
      ),
    ).toEqual(["living", "dead-only"]);
  });
});
