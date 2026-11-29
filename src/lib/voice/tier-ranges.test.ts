import { describe, expect, it } from "vitest";
import type { VoiceTierRange } from "$lib/settings-store";
import {
  nextTierRange,
  normalizeTierRanges,
  tierSpanOf,
  uncoveredTiers,
} from "./tier-ranges";

function range(fromTier: number, toTier: number, text = "x"): VoiceTierRange {
  return { fromTier, toTier, phrase: { source: "custom", text } };
}

describe("normalizeTierRanges", () => {
  it("orders bounds, clamps them to 0-5 and sorts rows by their first tier", () => {
    expect(
      normalizeTierRanges([range(5, 3, "b"), range(-2, 1.4, "a")]).map(
        (row) => [row.fromTier, row.toTier, row.phrase],
      ),
    ).toEqual([
      [0, 1, { source: "custom", text: "a" }],
      [3, 5, { source: "custom", text: "b" }],
    ]);
    expect(normalizeTierRanges([range(4, 9)])[0]).toMatchObject({
      fromTier: 4,
      toTier: 5,
    });
  });

  it("drops a row that overlaps an earlier one", () => {
    expect(
      normalizeTierRanges([
        range(0, 4, "a"),
        range(4, 5, "b"),
        range(5, 5, "c"),
      ]),
    ).toEqual([range(0, 4, "a"), range(5, 5, "c")]);
  });

  it("treats missing rows as none", () => {
    expect(normalizeTierRanges(undefined)).toEqual([]);
  });
});

describe("row editing helpers", () => {
  const rows = normalizeTierRanges([range(1, 2), range(4, 4)]);

  it("lists the tiers no row covers", () => {
    expect(uncoveredTiers(rows)).toEqual([0, 3, 5]);
  });

  it("adds a row at the highest free tier, none once every tier is taken", () => {
    expect(nextTierRange([])).toEqual({ fromTier: 5, toTier: 5 });
    expect(nextTierRange(rows)).toEqual({ fromTier: 5, toTier: 5 });
    expect(nextTierRange([range(0, 5)])).toBeNull();
  });

  it("lets a row extend up to its neighbours only", () => {
    expect(tierSpanOf(rows, 0)).toEqual({ min: 0, max: 3 });
    expect(tierSpanOf(rows, 1)).toEqual({ min: 3, max: 5 });
  });
});
