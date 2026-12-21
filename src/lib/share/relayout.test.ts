import { describe, expect, it } from "vitest";
import { frameTransform } from "$lib/hud-layout/transform";
import { extractPanels } from "$lib/hud-layout/legacy-geometry";
import { KINDS, kindOf } from "./registry";
import { comparable, richProfileSet, wholeBundle } from "./test-fixtures";
import { unpackBundle } from "./unpack";

// A windowed 1600x900 game on 2560x1440, onto a fullscreen 1920x1080 one:
// every position moves and every size scales by 1.2.
const transform = frameTransform(
  {
    width: 2560,
    height: 1440,
    game: { left: 300, top: 200, width: 1600, height: 900 },
  },
  {
    width: 1920,
    height: 1080,
    game: { left: 0, top: 0, width: 1920, height: 1080 },
  },
)!;

describe("share relayout", () => {
  it("transforms every portable position and size exactly once", () => {
    const set = richProfileSet();
    const unpacked = unpackBundle(wholeBundle(set), transform);
    expect(unpacked.items.filter((item) => item.status !== "ok")).toEqual([]);
    const actual = extractPanels(unpacked.source);
    for (const [id, panel] of Object.entries(extractPanels(set))) {
      if (panel.position)
        expect(actual[id]?.position, id).toEqual(
          transform.point(panel.position),
        );
      if (panel.scale)
        expect(actual[id]?.scale, id).toBe(transform.scale(panel.scale));
      if (panel.iconSize)
        expect(actual[id]?.iconSize, id).toBe(transform.icon(panel.iconSize));
      if (panel.nudge) expect(actual[id]?.nudge, id).toEqual(panel.nudge);
    }
  });

  it("transforms each item the same way with and without its layout row", () => {
    const set = richProfileSet();
    const complete = unpackBundle(wholeBundle(set), transform).source;
    const bundle = wholeBundle(set);
    const items = bundle.items.filter(
      (item) => kindOf(item.kind)?.category !== "layout",
    );
    const unpacked = unpackBundle({ ...bundle, items }, transform);
    for (const item of items) {
      const kind = kindOf(item.kind)!;
      if (!kind.relayout) continue;
      expect(
        kind.extract(unpacked.source, item.key),
        `${item.kind}|${item.key}`,
      ).toEqual(kind.extract(complete, item.key));
    }
  });

  it("marks the items whose positions or sizes moved", () => {
    const unpacked = unpackBundle(wholeBundle(richProfileSet()), transform);
    expect(unpacked.moved.has("layout.skill|")).toBe(true);
    expect(unpacked.moved.has("layout.monster|")).toBe(true);
    expect(
      [...unpacked.moved].some((origin) => origin.startsWith("dbm.")),
    ).toBe(false);
  });

  it("leaves the bundle as written without a transform", () => {
    const set = richProfileSet();
    const unpacked = unpackBundle(wholeBundle(set));
    expect(unpacked.moved.size).toBe(0);
    expect(comparable(unpacked.source)).toEqual(comparable(set));
  });

  it("gives every kind that places something on screen a relayout", () => {
    const missing = KINDS.filter(
      (kind) =>
        (kind.category === "layout" ||
          (kind.placement ?? []).some((field) => field !== "index")) &&
        !kind.relayout,
    ).map((kind) => kind.id);
    expect(missing).toEqual([]);
  });
});
