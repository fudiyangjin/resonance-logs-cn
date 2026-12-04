import { describe, expect, it } from "vitest";
import type { BuffUpdateState } from "./bindings";
import { readStackRing, stackRingState } from "./stack-ring";

const SICKLE = { stackBuffId: 2200602, threshold: 21, chargeBuffId: 2200601 };

function buff(baseId: number, layer = 1): BuffUpdateState {
  return {
    baseId,
    layer,
    durationMs: 0,
    createTimeMs: 0,
    sourceRemodelLevel: null,
  };
}

function buffs(...entries: BuffUpdateState[]) {
  return new Map(entries.map((entry) => [entry.baseId, entry]));
}

describe("readStackRing", () => {
  it("hides while neither buff is present", () => {
    expect(readStackRing(buffs(), SICKLE)).toBeNull();
    expect(readStackRing(buffs(buff(43101)), SICKLE)).toBeNull();
  });

  it("draws the stack layers over the threshold", () => {
    expect(readStackRing(buffs(buff(2200602, 12)), SICKLE)).toEqual({
      layer: 12,
      progress: 12 / 21,
      full: false,
      charged: false,
    });
  });

  it("fills the disc while the charge is held, whatever the stack does", () => {
    expect(readStackRing(buffs(buff(2200601)), SICKLE)).toEqual({
      layer: 0,
      progress: 0,
      full: false,
      charged: true,
    });
    expect(
      readStackRing(buffs(buff(2200601), buff(2200602, 9)), SICKLE),
    ).toMatchObject({ layer: 9, charged: true, full: false });
  });

  it("closes the ring at the threshold and keeps the real layer count", () => {
    expect(
      readStackRing(buffs(buff(2200601), buff(2200602, 21)), SICKLE),
    ).toMatchObject({ layer: 21, progress: 1, full: true, charged: true });
    expect(readStackRing(buffs(buff(2200602, 24)), SICKLE)).toMatchObject({
      layer: 24,
      progress: 1,
      full: true,
    });
  });

  it("never shows a charge without a charge buff configured", () => {
    expect(
      readStackRing(buffs(buff(2200601)), {
        stackBuffId: 2200602,
        threshold: 21,
      }),
    ).toBeNull();
  });
});

describe("stackRingState", () => {
  it("is empty at zero layers", () => {
    expect(stackRingState(0, false, 21)).toEqual({
      layer: 0,
      progress: 0,
      full: false,
      charged: false,
    });
  });
});
