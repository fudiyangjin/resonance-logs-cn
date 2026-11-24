import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import presets from "$lib/config/tracked_casts.json";
import {
  HISTORY_BUILTIN_BUFFS,
  MAX_HISTORY_BUFFS,
  ensureHistoryRecording,
  ensureRecordedBuffIds,
  ensureTrackedCasts,
} from "./history-recording";

function backendJson(name: string): unknown {
  return JSON.parse(
    readFileSync(resolve("src-tauri/meter-data", name), "utf8"),
  );
}

describe("tracked casts", () => {
  it("ships the same presets to the backend", () => {
    expect(backendJson("TrackedCasts.json")).toEqual(presets);
  });

  it("normalizes the way the backend does", () => {
    expect(ensureTrackedCasts([1520, 0, 1241, 1520, 1.5, null])).toEqual([
      1241, 1520,
    ]);
  });

  it("keeps the skills of rules stored by development builds", () => {
    expect(
      ensureTrackedCasts([
        { skillId: 1520, damageIds: [9] },
        { skillId: 2_147_483_648 },
        1241,
      ]),
    ).toEqual([1241, 1520]);
  });

  it("falls back to the presets only when the list is missing", () => {
    expect(ensureTrackedCasts(undefined)).toEqual(presets);
    expect(ensureTrackedCasts([])).toEqual([]);
  });
});

describe("recorded buffs", () => {
  it("keeps non-zero i32 ids, unique and sorted", () => {
    expect(
      ensureRecordedBuffIds([7, -2, 3, 7, 0, 1.5, "4", 2_147_483_648, -1]),
    ).toEqual([-2, -1, 3, 7]);
    expect(ensureRecordedBuffIds(undefined)).toEqual([]);
  });

  it("caps the list like the backend", () => {
    const many = Array.from({ length: MAX_HISTORY_BUFFS + 5 }, (_, i) => i + 1);
    expect(ensureRecordedBuffIds(many)).toHaveLength(MAX_HISTORY_BUFFS);
  });

  it("normalizes the whole store field by field", () => {
    expect(ensureHistoryRecording(null)).toEqual({
      casts: presets,
      buffIds: [],
    });
    expect(ensureHistoryRecording({ casts: [], buffIds: [5, 5] })).toEqual({
      casts: [],
      buffIds: [5],
    });
  });
});

describe("built-in buffs", () => {
  it("ships the same list to the backend", () => {
    expect(backendJson("HistoryBuiltinBuffs.json")).toEqual(
      HISTORY_BUILTIN_BUFFS,
    );
  });

  it("includes the concerto tiers as plain buffs", () => {
    expect(HISTORY_BUILTIN_BUFFS).toContain(2207261);
    expect(HISTORY_BUILTIN_BUFFS).toContain(2207651);
  });
});
