import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { frameOn, rememberLayoutFrame } from "$lib/hud-layout/local-frame";
import {
  SETTINGS,
  createDefaultTeammateCdPanelStyle,
} from "$lib/settings-store";
import { liveTeamStore } from "$lib/stores/live-topics.svelte";
import { hudViewport } from "../hud-overlay/hud-viewport.svelte";
import {
  hudBuildPlacement,
  registerTeamPanelDetail,
} from "./team-panel-detail.svelte";

const base = { left: 1280, top: 240, width: 1920, height: 1080 };
const screen = { id: "base", canvas: base, physical: base };
const monitor = {
  key: "base",
  x: 0,
  y: 0,
  width: 1920,
  height: 1080,
  scale: 1,
};
const config = SETTINGS.monsterMonitor.state;
const originalStyle = config.teammateCdPanelStyle;

beforeEach(() => {
  hudViewport.layout = {
    baseScreen: screen,
    screens: [{ ...screen, id: "left" }, screen],
    bounds: { left: 0, top: 0, width: 3200, height: 1320 },
    scale: 1,
    zoom: 1,
    monitor,
  };
  config.teammateCdPanelStyle = createDefaultTeammateCdPanelStyle();
});

afterEach(() => {
  config.teammateCdPanelStyle = originalStyle;
  hudViewport.layout = null;
  rememberLayoutFrame(null);
  liveTeamStore.data = null;
});

it("uses the current slot grid lazily and releases it when the panel unmounts", () => {
  const actual = { left: 214, top: 120, scale: 0.75 };
  const measure = vi.fn(() => actual);
  const detach = registerTeamPanelDetail(measure);
  expect(measure).not.toHaveBeenCalled();
  expect(hudBuildPlacement()).toBe(actual);
  detach();
  expect(hudBuildPlacement()).not.toBe(actual);
  expect(measure).toHaveBeenCalledOnce();
});

it("uses the preview grid, fine-tune and detail size even when team CDs are off", () => {
  rememberLayoutFrame(frameOn(monitor, { ...base, left: 0, top: 0 }));
  const slots = config.teammateCdPanelStyle.slots;
  slots.previewKind = "twenty";
  slots.twenty.nudge.x = -40;
  slots.detailScalePercent = 125;
  const preview = hudBuildPlacement()!;
  expect(preview.scale).toBe(1.25);
  expect(preview.left).toBeCloseTo(base.left + 1487.93 - 40 - 12 - 740 * 1.25);

  // Use a roster that is already available without starting a subscription.
  liveTeamStore.data = {
    revision: 1,
    linkOnline: true,
    layout: { kind: "five", resetRevision: 0, slots: [] },
    teammates: [],
  };
  expect(hudBuildPlacement()?.left).toBeCloseTo(
    base.left + 1692 - 12 - 740 * 1.25,
  );
});

it("centers on the base monitor if the team panel is missing or off screen", () => {
  config.teammateCdPanelStyle.slots.detailScalePercent = 150;
  const centered = {
    left: base.left + (base.width - 740 * 1.5) / 2,
    top: base.top + (base.height - 600 * 1.5) / 2,
    scale: 1.5,
  };
  expect(hudBuildPlacement()).toEqual(centered);
  rememberLayoutFrame(frameOn(monitor, { ...base, left: 850, top: 0 }));
  expect(hudBuildPlacement()).toEqual(centered);
  hudViewport.layout = null;
  expect(hudBuildPlacement()).toBeNull();
});
