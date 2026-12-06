import { describe, expect, it, vi } from "vitest";
import type { HudFrame, MinimapSnapshot } from "$lib/bindings";

vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => null }));
vi.mock("./minimap-voice.svelte.js", () => ({
  handleMinimapVoiceCues: vi.fn(),
  resetMinimapVoiceCues: vi.fn(),
  playTimedVoiceCue: vi.fn(),
}));

const { handleHudMinimapFrame } = await import("./minimap-frame");
const { minimapRuntime, minimapSnapshot } = await import(
  "./minimap-runtime.svelte.js"
);

function frame(snapshot: MinimapSnapshot | null): HudFrame {
  return {
    active: true,
    epoch: 1,
    status: null,
    buffs: null,
    monster: null,
    fantasy: null,
    team: null,
    skillDamage: null,
    monsterRoster: null,
    snapshot: { revision: 1, snapshot },
    skillCasts: [],
    skillCastCursor: 0,
    castsReset: false,
  };
}

describe("handleHudMinimapFrame", () => {
  it("cancels a Nappo warning on a supported-to-supported scene change", async () => {
    const { playTimedVoiceCue } = await import("./minimap-voice.svelte.js");
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    try {
      const snapshot: MinimapSnapshot = {
        sceneId: 1723,
        localPlayerUuid: "",
        markers: [],
        entities: [
          {
            entityUuid: "boss",
            monsterId: 33420,
            kind: "boss",
            entityType: "monster",
            x: -54,
            y: 86,
            z: -580,
            isDead: false,
            currentHp: null,
            maxHp: null,
            name: null,
            facing: null,
            topSummonerId: null,
            targetEntityUuid: null,
          },
        ],
        buffs: [
          {
            targetEntityUuid: "boss",
            buffUuid: 12,
            baseId: 881950,
            layer: 1,
            createTimeMs: Date.now(),
            durationMs: 30100,
            fireUuid: "boss",
            sourceConfigId: 3340121,
            effectIds: [],
            loopEffects: [],
          },
        ],
      };
      handleHudMinimapFrame(frame(snapshot), { epochChanged: false });
      expect(vi.getTimerCount()).toBe(1);
      handleHudMinimapFrame(
        frame({ ...snapshot, sceneId: 13032, entities: [], buffs: [] }),
        { epochChanged: false },
      );
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(30_000);
      expect(playTimedVoiceCue).not.toHaveBeenCalled();
    } finally {
      handleHudMinimapFrame(frame(null), { epochChanged: false });
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("clears the minimap when the scene leaves the supported set", () => {
    handleHudMinimapFrame(
      frame({
        sceneId: 13032,
        localPlayerUuid: "local",
        entities: [],
        buffs: [],
        markers: [],
      }),
      { epochChanged: false },
    );
    expect(minimapSnapshot()?.sceneId).toBe(13032);

    handleHudMinimapFrame(frame(null), { epochChanged: false });
    expect(minimapSnapshot()).toBeNull();
    expect(minimapRuntime.lastSceneId).toBeNull();
  });
});
