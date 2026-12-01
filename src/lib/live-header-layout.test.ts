import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  clampHeaderScale,
  resolveHeaderMetrics,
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
