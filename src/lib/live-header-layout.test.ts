import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_HEADER_CUSTOM_LAYOUT,
  clampHeaderScale,
  cloneHeaderCustomLayout,
  isHeaderSlotNoop,
  moveHeaderComponent,
  moveHeaderRow,
  normalizeHeaderLayout,
  resolveHeaderMetrics,
  stepHeaderComponent,
  type HeaderCustomLayout,
  type HeaderLayoutComponentId,
  type HeaderMetricsSource,
} from "./live-header-layout";
import {
  createDefaultLiveMeterProfileData,
  createReferenceLiveMeterProfileData,
  mergeLiveHeaderCustomization,
} from "./settings-store";

const base = createDefaultLiveMeterProfileData().headerCustomization;

describe("resolveHeaderMetrics", () => {
  it("keeps every size at 100%", () => {
    const metrics = resolveHeaderMetrics(base);
    expect(metrics.timerFontSize).toBe(base.timerFontSize);
    expect(metrics.controlButtonSize).toBe(base.controlButtonSize);
    expect(metrics.navTabPaddingX).toBe(base.navTabPaddingX);
  });

  it("scales to half pixels", () => {
    const metrics = resolveHeaderMetrics({
      ...base,
      headerScale: 125,
    } as HeaderMetricsSource);
    expect(metrics.timerFontSize).toBe(22.5); // 18 × 1.25
    expect(metrics.controlButtonPadding).toBe(10); // 8 × 1.25
    expect(metrics.navTabFontSize).toBe(14); // 11 × 1.25 = 13.75
  });

  it("clamps the scale", () => {
    expect(clampHeaderScale(10)).toBe(50);
    expect(clampHeaderScale(500)).toBe(200);
    expect(clampHeaderScale("x")).toBe(100);
  });
});

describe("mergeLiveHeaderCustomization", () => {
  it("folds the legacy per-button sizes into the shared one", () => {
    const merged = mergeLiveHeaderCustomization({
      resetButtonSize: 14,
      resetButtonPadding: 4,
      pauseButtonSize: 16,
      settingsButtonSize: 14,
    } as never);
    expect(merged.controlButtonSize).toBe(14);
    expect(merged.controlButtonPadding).toBe(4);
    expect(merged).not.toHaveProperty("resetButtonSize");
    expect(merged).not.toHaveProperty("settingsButtonSize");
  });

  it("falls back to the pause button, then the default", () => {
    expect(
      mergeLiveHeaderCustomization({ pauseButtonSize: 12 } as never)
        .controlButtonSize,
    ).toBe(12);
    expect(mergeLiveHeaderCustomization({}).controlButtonSize).toBe(
      base.controlButtonSize,
    );
  });

  it("keeps an explicit shared size", () => {
    const merged = mergeLiveHeaderCustomization({
      controlButtonSize: 22,
      resetButtonSize: 14,
    } as never);
    expect(merged.controlButtonSize).toBe(22);
  });

  it("renders the reference look and every preset like before", () => {
    const reference = createReferenceLiveMeterProfileData().headerCustomization;
    expect(
      resolveHeaderMetrics(mergeLiveHeaderCustomization(reference))
        .controlButtonSize,
    ).toBe(14);

    const dir = join(__dirname, "config", "loadout-presets");
    for (const file of readdirSync(dir).filter((name) =>
      name.endsWith(".json"),
    )) {
      const text = readFileSync(join(dir, file), "utf-8");
      const headers: Record<string, number>[] = [];
      JSON.parse(text, (key, value) => {
        if (key === "headerCustomization") headers.push(value);
        return value;
      });
      for (const header of headers) {
        const merged = mergeLiveHeaderCustomization(header as never);
        const legacySize =
          header["resetButtonSize"] ?? header["controlButtonSize"];
        const legacyPadding =
          header["resetButtonPadding"] ?? header["controlButtonPadding"];
        expect(merged.controlButtonSize, file).toBe(legacySize);
        expect(merged.controlButtonPadding, file).toBe(legacyPadding);
      }
    }
  });
});

type Ids = HeaderLayoutComponentId[];

/** A layout from `[start, end]` pairs, one per row. */
function layoutOf(...rows: [Ids, Ids][]): HeaderCustomLayout {
  return {
    rowGap: 0,
    itemGap: 11,
    rows: rows.map(([start, end], index) => ({
      id: `r${index}`,
      zones: { start, end },
    })),
  };
}

/** Rows as `[start, end]` pairs, ids left out. */
function shape(layout: HeaderCustomLayout): [Ids, Ids][] {
  return layout.rows.map((row) => [row.zones.start, row.zones.end]);
}

// Every component placed, so normalizing adds nothing.
const sample = layoutOf(
  [["timer", "sceneName", "trainingDummyStatus"], ["controlButtons"]],
  [["totalDamage", "totalDps"], ["navigationTabs"]],
  [["bossHealth"], []],
);

describe("moveHeaderComponent", () => {
  it("reorders inside a zone, counting the moved component's place", () => {
    const next = moveHeaderComponent(sample, "timer", {
      kind: "insert",
      row: 0,
      zone: "start",
      index: 2,
    });
    expect(shape(next)[0]![0]).toEqual([
      "sceneName",
      "timer",
      "trainingDummyStatus",
    ]);
    const first = moveHeaderComponent(sample, "trainingDummyStatus", {
      kind: "insert",
      row: 0,
      zone: "start",
      index: 0,
    });
    expect(shape(first)[0]![0]).toEqual([
      "trainingDummyStatus",
      "timer",
      "sceneName",
    ]);
  });

  it("moves across zones and rows", () => {
    const next = moveHeaderComponent(sample, "totalDps", {
      kind: "insert",
      row: 0,
      zone: "end",
      index: 0,
    });
    expect(shape(next)).toEqual([
      [
        ["timer", "sceneName", "trainingDummyStatus"],
        ["totalDps", "controlButtons"],
      ],
      [["totalDamage"], ["navigationTabs"]],
      [["bossHealth"], []],
    ]);
  });

  it("drops a row left empty, with the slot still pointing at the old rows", () => {
    const next = moveHeaderComponent(sample, "bossHealth", {
      kind: "insert",
      row: 0,
      zone: "end",
      index: 1,
    });
    expect(shape(next)).toEqual([
      [
        ["timer", "sceneName", "trainingDummyStatus"],
        ["controlButtons", "bossHealth"],
      ],
      [["totalDamage", "totalDps"], ["navigationTabs"]],
    ]);
  });

  it("opens a new row above, between and below the rows", () => {
    const top = moveHeaderComponent(sample, "timer", {
      kind: "newRow",
      row: 0,
      zone: "end",
    });
    expect(shape(top)[0]).toEqual([[], ["timer"]]);
    expect(top.rows).toHaveLength(4);

    const middle = moveHeaderComponent(sample, "bossHealth", {
      kind: "newRow",
      row: 1,
      zone: "start",
    });
    expect(shape(middle).map(([start]) => start[0])).toEqual([
      "timer",
      "bossHealth",
      "totalDamage",
    ]);

    const bottom = moveHeaderComponent(sample, "navigationTabs", {
      kind: "newRow",
      row: 3,
      zone: "end",
    });
    expect(shape(bottom)[3]).toEqual([[], ["navigationTabs"]]);
    expect(new Set(bottom.rows.map((row) => row.id)).size).toBe(4);
  });
});

describe("isHeaderSlotNoop", () => {
  it("is true for the component's own place and the place after it", () => {
    for (const index of [1, 2]) {
      expect(
        isHeaderSlotNoop(sample, "sceneName", {
          kind: "insert",
          row: 0,
          zone: "start",
          index,
        }),
      ).toBe(true);
    }
    expect(
      isHeaderSlotNoop(sample, "sceneName", {
        kind: "insert",
        row: 0,
        zone: "start",
        index: 0,
      }),
    ).toBe(false);
  });

  it("is true for a lone component's new row right beside its own", () => {
    for (const row of [2, 3]) {
      expect(
        isHeaderSlotNoop(sample, "bossHealth", {
          kind: "newRow",
          row,
          zone: "start",
        }),
      ).toBe(true);
    }
    expect(
      isHeaderSlotNoop(sample, "bossHealth", {
        kind: "newRow",
        row: 2,
        zone: "end",
      }),
    ).toBe(false);
    expect(
      isHeaderSlotNoop(sample, "timer", {
        kind: "newRow",
        row: 0,
        zone: "start",
      }),
    ).toBe(false);
  });
});

describe("moveHeaderRow", () => {
  it("moves a row into a gap", () => {
    const ids = (layout: HeaderCustomLayout) =>
      layout.rows.map((row) => row.id);
    expect(ids(moveHeaderRow(sample, 2, 0))).toEqual(["r2", "r0", "r1"]);
    expect(ids(moveHeaderRow(sample, 0, 3))).toEqual(["r1", "r2", "r0"]);
    expect(ids(moveHeaderRow(sample, 0, 2))).toEqual(["r1", "r0", "r2"]);
    expect(ids(moveHeaderRow(sample, 1, 1))).toEqual(["r0", "r1", "r2"]);
  });
});

describe("stepHeaderComponent", () => {
  const step = (
    id: HeaderLayoutComponentId,
    direction: "left" | "right" | "up" | "down",
  ) => {
    const slot = stepHeaderComponent(sample, id, direction);
    return slot && shape(moveHeaderComponent(sample, id, slot));
  };

  it("walks the start zone, then the end zone", () => {
    expect(step("timer", "right")?.[0]![0]).toEqual([
      "sceneName",
      "timer",
      "trainingDummyStatus",
    ]);
    expect(step("trainingDummyStatus", "right")?.[0]).toEqual([
      ["timer", "sceneName"],
      ["trainingDummyStatus", "controlButtons"],
    ]);
    expect(step("controlButtons", "left")?.[0]).toEqual([
      ["timer", "sceneName", "trainingDummyStatus", "controlButtons"],
      [],
    ]);
    expect(stepHeaderComponent(sample, "timer", "left")).toBeNull();
    expect(stepHeaderComponent(sample, "controlButtons", "right")).toBeNull();
  });

  it("goes to the next row's same zone, keeping its place when it can", () => {
    expect(step("sceneName", "down")?.[1]![0]).toEqual([
      "totalDamage",
      "sceneName",
      "totalDps",
    ]);
    expect(step("navigationTabs", "down")?.[2]).toEqual([
      ["bossHealth"],
      ["navigationTabs"],
    ]);
  });

  it("opens a new row past the ends, unless it is alone in its row", () => {
    expect(step("timer", "up")?.[0]).toEqual([["timer"], []]);
    expect(step("totalDps", "up")?.[0]![0]).toEqual([
      "timer",
      "totalDps",
      "sceneName",
      "trainingDummyStatus",
    ]);
    expect(stepHeaderComponent(sample, "bossHealth", "down")).toBeNull();
  });
});

describe("normalizeHeaderLayout", () => {
  it("renames missing and repeated row ids", () => {
    const layout = normalizeHeaderLayout({
      rowGap: 0,
      itemGap: 11,
      rows: [
        { id: "a", zones: { start: ["timer"], end: [] } },
        { id: "a", zones: { start: ["sceneName"], end: [] } },
        { id: "", zones: { start: ["totalDps"], end: [] } },
      ],
    });
    const ids = layout.rows.map((row) => row.id);
    expect(ids[0]).toBe("a");
    expect(new Set(ids).size).toBe(3);
    // Stable: normalizing again keeps the ids.
    expect(normalizeHeaderLayout(layout).rows.map((row) => row.id)).toEqual(
      ids,
    );
  });
});

describe("classic header migration", () => {
  it("turns the classic header into the default rows and drops the mode", () => {
    const merged = mergeLiveHeaderCustomization({
      headerLayoutMode: "classic",
      headerCustomLayout: sample,
    } as never);
    expect(merged.headerCustomLayout).toEqual(
      cloneHeaderCustomLayout(DEFAULT_HEADER_CUSTOM_LAYOUT),
    );
    expect(merged).not.toHaveProperty("headerLayoutMode");
  });

  it("keeps a row layout as it was", () => {
    const merged = mergeLiveHeaderCustomization({
      headerLayoutMode: "custom",
      headerCustomLayout: sample,
    } as never);
    expect(merged.headerCustomLayout).toEqual(sample);
    expect(merged).not.toHaveProperty("headerLayoutMode");
  });

  it("gives the reference look the default rows", () => {
    expect(
      createReferenceLiveMeterProfileData().headerCustomization
        .headerCustomLayout,
    ).toEqual(cloneHeaderCustomLayout());
  });
});
