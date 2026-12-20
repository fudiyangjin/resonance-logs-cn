import { afterEach, describe, expect, it, vi } from "vitest";
import { LIVE_BUILD_STATE_EVENT } from "$lib/hud-overlay";
import { liveBuild } from "$lib/stores/live-build.svelte";
import { hudBuild } from "./hud-build.svelte";

const bus = vi.hoisted(() => {
  type Handler = (event: { payload: unknown }) => void;
  const listeners = new Map<string, Set<Handler>>();
  return {
    listeners,
    listen: async (name: string, handler: Handler) => {
      const set = listeners.get(name) ?? new Set<Handler>();
      listeners.set(name, set);
      set.add(handler);
      return () => set.delete(handler);
    },
    emitTo: vi.fn(async (label: string, name: string, payload: unknown) => {
      const expected = name === "live-build-state" ? "live" : "hud-overlay";
      if (label !== expected) throw new Error(`Wrong destination: ${label}`);
      for (const handler of listeners.get(name) ?? []) {
        handler({ payload: structuredClone(payload) });
      }
    }),
    getEncounterPlayerBuild: vi.fn(),
  };
});
vi.mock("@tauri-apps/api/event", () => bus);
vi.mock("$lib/bindings", () => ({ commands: bus }));

const a = { encounterId: 15, uid: 123, hideName: false };
const b = { ...a, uid: 456, hideName: true };
const ok = (id: number) => ({ status: "ok", data: { snapshot: { id } } });
const failure = vi.fn();
const cleanup: (() => void)[] = [];

async function start(liveFirst = false) {
  const live = () => liveBuild.connect(failure);
  const hud = () => hudBuild.connect();
  hudBuild.setAvailable(true);
  cleanup.push(liveFirst ? live() : hud());
  await Promise.resolve();
  expect(liveBuild.available).toBe(false);
  cleanup.push(liveFirst ? hud() : live());
  await Promise.resolve();
  expect(liveBuild.available).toBe(true);
}

afterEach(async () => {
  for (const stop of cleanup.splice(0)) stop();
  await Promise.resolve();
  for (const handlers of bus.listeners.values()) expect(handlers.size).toBe(0);
  vi.clearAllMocks();
});

describe("Live history and HUD", () => {
  it("does not probe after leaving during registration or stack listeners on re-entry", async () => {
    const leave = liveBuild.connect(failure);
    leave();
    await Promise.resolve();
    expect(bus.emitTo).not.toHaveBeenCalled();
    await start();
    expect(bus.listeners.get(LIVE_BUILD_STATE_EVENT)?.size).toBe(1);
    bus.getEncounterPlayerBuild.mockResolvedValueOnce(ok(1));
    liveBuild.toggle(a);
    await Promise.resolve();
    expect(bus.getEncounterPlayerBuild).toHaveBeenCalledOnce();
  });

  it.each([true, false])(
    "discovers availability without fetching builds (Live first: %s)",
    async (liveFirst) => {
      await start(liveFirst);
      const count = bus.emitTo.mock.calls.length;
      hudBuild.setAvailable(true);
      expect(bus.emitTo).toHaveBeenCalledTimes(count);
      expect(bus.getEncounterPlayerBuild).not.toHaveBeenCalled();
      expect(liveBuild.selected).toBeNull();
    },
  );

  it("keeps only one snapshot and clears it on a second click or leaving history", async () => {
    await start();
    bus.getEncounterPlayerBuild
      .mockResolvedValueOnce(ok(1))
      .mockResolvedValueOnce(ok(2));
    liveBuild.toggle(a);
    expect(hudBuild.target).toEqual(a);
    await Promise.resolve();
    expect(hudBuild.snapshot).toEqual({ id: 1 });
    liveBuild.toggle(b);
    expect(hudBuild.snapshot).toBeNull();
    expect(hudBuild.target?.hideName).toBe(true);
    await Promise.resolve();
    expect(hudBuild.snapshot).toEqual({ id: 2 });
    expect(bus.getEncounterPlayerBuild.mock.calls).toEqual([
      [15, 123],
      [15, 456],
    ]);
    liveBuild.toggle(b);
    expect(hudBuild.target).toBeNull();
    expect(hudBuild.snapshot).toBeNull();
    expect(liveBuild.selected).toBeNull();
    expect(bus.getEncounterPlayerBuild).toHaveBeenCalledTimes(2);
    bus.getEncounterPlayerBuild.mockResolvedValueOnce(ok(3));
    liveBuild.toggle(a);
    cleanup.pop()!();
    await Promise.resolve();
    expect(hudBuild.target).toBeNull();
    expect(hudBuild.snapshot).toBeNull();
    expect(liveBuild.available).toBe(false);
  });

  it("ignores stale replies and errors after A → B → A, including a repeat UID", async () => {
    await start();
    const first = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<unknown>();
    bus.getEncounterPlayerBuild
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce(ok(3));
    liveBuild.toggle(a);
    liveBuild.toggle(b);
    liveBuild.toggle(a);
    await Promise.resolve();
    first.resolve(ok(1));
    second.reject(new Error("late"));
    await Promise.resolve();
    await bus.emitTo("live", LIVE_BUILD_STATE_EVENT, { failed: b });
    expect(hudBuild.snapshot).toEqual({ id: 3 });
    expect(liveBuild.selected).toEqual(a);
    expect(failure).not.toHaveBeenCalled();
  });

  it("cancels in-flight loads on close or HUD deactivation and never reopens automatically", async () => {
    await start();
    for (const stop of [
      () => liveBuild.close(),
      () => hudBuild.setAvailable(false),
    ]) {
      const pending = Promise.withResolvers<unknown>();
      bus.getEncounterPlayerBuild.mockReturnValueOnce(pending.promise);
      liveBuild.toggle(a);
      stop();
      pending.resolve(ok(1));
      await Promise.resolve();
      expect(hudBuild.snapshot).toBeNull();
      expect(hudBuild.target).toBeNull();
      expect(liveBuild.selected).toBeNull();
    }
    expect(liveBuild.available).toBe(false);
    liveBuild.toggle(a);
    hudBuild.setAvailable(true);
    expect(liveBuild.available).toBe(true);
    expect(hudBuild.target).toBeNull();
    expect(bus.getEncounterPlayerBuild).toHaveBeenCalledTimes(2);
  });

  it("releases the real-time inspector and tells Live when a snapshot is missing or fails", async () => {
    await start();
    for (const result of [
      { status: "ok", data: null },
      { status: "error", error: "failed" },
    ]) {
      bus.getEncounterPlayerBuild.mockResolvedValueOnce(result);
      liveBuild.toggle(a);
      await Promise.resolve();
      expect(hudBuild.target).toBeNull();
      expect(liveBuild.selected).toBeNull();
      expect(liveBuild.available).toBe(true);
    }
    expect(failure).toHaveBeenCalledTimes(2);
  });
});
