import { describe, expect, it } from "vitest";

import { intersectRects, type Rect } from "../hud-geometry";
import { arrangeInRows, type ArrangeItem } from "./hud-arrange";

const area: Rect = { left: 0, top: 0, width: 800, height: 600 };

describe("arrangeInRows", () => {
  it("places items left to right from the start corner", () => {
    const positions = arrangeInRows(
      [
        { id: "a", width: 100, height: 50 },
        { id: "b", width: 200, height: 80 },
      ],
      area,
    );
    expect(positions.get("a")).toEqual({ x: 40, y: 40 });
    expect(positions.get("b")).toEqual({ x: 156, y: 40 });
  });

  it("wraps below the tallest item of the row", () => {
    const positions = arrangeInRows(
      [
        { id: "a", width: 400, height: 50 },
        { id: "b", width: 200, height: 120 },
        { id: "c", width: 300, height: 40 },
      ],
      area,
    );
    expect(positions.get("c")).toEqual({ x: 40, y: 40 + 120 + 16 });
  });

  it("never overlaps", () => {
    const items: ArrangeItem[] = Array.from({ length: 12 }, (_, i) => ({
      id: String(i),
      width: 90 + ((i * 37) % 160),
      height: 30 + ((i * 53) % 90),
    }));
    const positions = arrangeInRows(items, area);
    const rects = items.map((item) => {
      const point = positions.get(item.id)!;
      return {
        left: point.x,
        top: point.y,
        width: item.width,
        height: item.height,
      };
    });
    rects.forEach((a, i) => {
      for (const b of rects.slice(i + 1)) {
        expect(intersectRects(a, b)).toBeNull();
      }
    });
  });

  it("keeps an item wider than the area on its own row", () => {
    const positions = arrangeInRows(
      [
        { id: "wide", width: 2000, height: 50 },
        { id: "next", width: 100, height: 50 },
      ],
      area,
    );
    expect(positions.get("wide")).toEqual({ x: 40, y: 40 });
    expect(positions.get("next")).toEqual({ x: 40, y: 106 });
  });
});
