import { describe, expect, it } from "vitest";
import { isDetached } from "./layout-target";

describe("isDetached", () => {
  it("is an attached panel moved off its place", () => {
    expect(isDetached({ attached: true, offset: { x: 0, y: 0 } })).toBe(false);
    expect(isDetached({ attached: true, offset: { x: -3, y: 0 } })).toBe(true);
    expect(isDetached({ attached: true, offset: { x: 0, y: 0.5 } })).toBe(true);
  });

  it("never is a panel placed freely", () => {
    expect(isDetached({})).toBe(false);
    expect(isDetached({ offset: { x: 40, y: 0 } })).toBe(false);
    expect(isDetached({ attached: true })).toBe(false);
  });
});
