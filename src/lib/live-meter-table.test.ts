import { describe, expect, it } from "vitest";
import {
  applyLiveSort,
  maxTotal,
  nextLiveSort,
  orderVisibleColumns,
  revealedClassName,
  rowBarPercent,
  sortLiveRows,
} from "./live-meter-table";

describe("sortLiveRows", () => {
  const rows = [
    { id: "a", dps: 10 },
    { id: "b", dps: 30 },
    { id: "c", dps: 20 },
  ];

  it("sorts by the key in either direction without mutating", () => {
    expect(
      sortLiveRows(rows, { sortKey: "dps", sortDesc: true }).map((r) => r.id),
    ).toEqual(["b", "c", "a"]);
    expect(
      sortLiveRows(rows, { sortKey: "dps", sortDesc: false }).map((r) => r.id),
    ).toEqual(["a", "c", "b"]);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps the order for non-numeric keys", () => {
    expect(
      sortLiveRows(rows, { sortKey: "id", sortDesc: true }).map((r) => r.id),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("nextLiveSort", () => {
  it("flips the same column and starts a new one descending", () => {
    expect(nextLiveSort({ sortKey: "dps", sortDesc: true }, "dps")).toEqual({
      sortKey: "dps",
      sortDesc: false,
    });
    expect(nextLiveSort({ sortKey: "dps", sortDesc: false }, "dmgPct")).toEqual(
      { sortKey: "dmgPct", sortDesc: true },
    );
  });
});

describe("applyLiveSort", () => {
  it("writes only the changed fields", () => {
    const writes: string[] = [];
    const state = { sortKey: "dps", sortDesc: true };
    const tracked = new Proxy(state, {
      set(target, key, value) {
        writes.push(String(key));
        return Reflect.set(target, key, value);
      },
    });
    applyLiveSort(tracked, "dps");
    expect(state).toEqual({ sortKey: "dps", sortDesc: false });
    expect(writes).toEqual(["sortDesc"]);
  });
});

describe("orderVisibleColumns", () => {
  it("filters, then orders by the saved order", () => {
    const columns = [{ key: "a" }, { key: "b" }, { key: "c" }];
    const shown = orderVisibleColumns(columns, (key) => key !== "b", [
      "c",
      "a",
    ]);
    expect(shown.map((c) => c.key)).toEqual(["c", "a"]);
  });
});

describe("rowBarPercent", () => {
  it("is the share unless scaled to the top row", () => {
    expect(rowBarPercent(50, 200, 12, false)).toBe(12);
    expect(rowBarPercent(50, 200, 12, true)).toBe(25);
    expect(rowBarPercent(50, 0, 12, true)).toBe(0);
  });

  it("finds the largest total", () => {
    expect(maxTotal([{ totalDmg: 3 }, { totalDmg: 9 }, { totalDmg: 1 }])).toBe(
      9,
    );
    expect(maxTotal([])).toBe(0);
  });
});

describe("revealedClassName", () => {
  it("hides the class together with the name", () => {
    expect(
      revealedClassName(
        "Stormblade",
        true,
        "Show Your Name",
        "Show Others' Name",
      ),
    ).toBe("Stormblade");
    expect(
      revealedClassName(
        "Stormblade",
        true,
        "Hide Your Name",
        "Show Others' Name",
      ),
    ).toBe("");
    expect(
      revealedClassName(
        "Stormblade",
        false,
        "Hide Your Name",
        "Hide Others' Name",
      ),
    ).toBe("");
    expect(
      revealedClassName(
        "Stormblade",
        false,
        "Hide Your Name",
        "Show Others' Name",
      ),
    ).toBe("Stormblade");
  });
});
