import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MinimapBuffFact, MinimapEntity, MinimapSnapshot } from "$lib/api";
import { nappoScene } from "./index";
import { windWarning } from "./boss";
import { BOMB_ROOM, roomPins } from "./route";
import { label } from "./shared";
import {
  activeMinimapAlertKey,
  setMinimapTimedCue,
} from "../../minimap-timed-cue.svelte.js";

const { playTimedVoiceCue } = vi.hoisted(() => ({
  playTimedVoiceCue: vi.fn(),
}));
vi.mock("../../minimap-voice.svelte.js", () => ({ playTimedVoiceCue }));

const START = 1_796_460_450_000;
const name = (e: MinimapEntity) => e.name ?? e.entityUuid;
function entity(
  uuid: string,
  monsterId: number | null,
  x = -54,
  z = -580,
  kind: MinimapEntity["kind"] = "other",
): MinimapEntity {
  return {
    entityUuid: uuid,
    kind,
    monsterId,
    entityType: "other",
    x,
    y: 86,
    z,
    name: null,
    currentHp: null,
    maxHp: null,
    facing: null,
    isDead: false,
    targetEntityUuid: null,
    topSummonerId: null,
  };
}
function buff(
  uuid: string,
  baseId: number,
  sourceConfigId: number | null = null,
): MinimapBuffFact {
  return {
    targetEntityUuid: uuid,
    baseId,
    buffUuid: baseId,
    durationMs: 30100,
    createTimeMs: START,
    sourceConfigId,
    fireUuid: null,
    effectIds: [],
    loopEffects: [],
    layer: 1,
  };
}
function snapshot(
  entities: MinimapEntity[],
  buffs: MinimapBuffFact[] = [],
): MinimapSnapshot {
  return { sceneId: 1723, localPlayerUuid: "me", entities, buffs, markers: [] };
}
const wind = () =>
  snapshot([entity("boss", 33420, -54, -580, "boss")], [buff("boss", 881950)]);

describe("Courage Ring", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    vi.stubGlobal("window", globalThis);
    playTimedVoiceCue.mockClear();
  });
  afterEach(() => {
    setMinimapTimedCue();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it("shows the countdown immediately and leaves the map unchanged throughout the buff", () => {
    const s = wind();
    const view = () => nappoScene.resolveView(s, name);
    const firstFrame = view();
    expect({ ...firstFrame, rows: [] }).toEqual(
      nappoScene.resolveView({ ...s, buffs: [] }, name),
    );
    expect(firstFrame.rows[0]).toMatchObject({
      label: label("wind"),
      createTimeMs: START,
      durationMs: 30_000,
    });
    vi.advanceTimersByTime(10_000);
    s.entities[0]!.x += 6;
    expect(view().regions).toEqual([]);
    expect(view().rows[0]).toMatchObject({
      createTimeMs: START,
      durationMs: 30_000,
    });
    vi.advanceTimersByTime(20_050);
    expect(view().rows).toHaveLength(1);
    expect(view().regions).toEqual([]);
    s.buffs = [];
    expect(view().regions).toEqual([]);
    expect(view().rows).toEqual([]);
  });
  it("highlights and speaks at three seconds without any new frame, then clears the highlight at zero", () => {
    const s = wind();
    setMinimapTimedCue(windWarning(s));
    vi.advanceTimersByTime(26_999);
    setMinimapTimedCue(windWarning(s));
    expect(activeMinimapAlertKey()).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(activeMinimapAlertKey()).toBe(
      nappoScene.resolveView(s, name).rows[0]?.alertKey,
    );
    setMinimapTimedCue(windWarning(s));
    expect(playTimedVoiceCue).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3_000);
    expect(activeMinimapAlertKey()).toBeUndefined();
    expect(playTimedVoiceCue).toHaveBeenCalledTimes(1);
  });
  it("opens mid-ring with the original deadline and never replays an expired warning", () => {
    const s = wind();
    vi.advanceTimersByTime(28_000);
    expect(windWarning(s)?.endsAtMs).toBe(Date.now() + 2000);
    setMinimapTimedCue(windWarning(s));
    expect(playTimedVoiceCue).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2100);
    setMinimapTimedCue(windWarning(s));
    expect(playTimedVoiceCue).toHaveBeenCalledTimes(1);
  });
  it.each(["buff", "boss", "scene"])(
    "cancels the pending warning on loss of %s",
    (loss) => {
      const s = wind();
      setMinimapTimedCue(windWarning(s));
      vi.advanceTimersByTime(15_000);
      if (loss === "buff") s.buffs = [];
      if (loss === "boss") s.entities = [];
      setMinimapTimedCue(loss === "scene" ? undefined : windWarning(s));
      vi.advanceTimersByTime(30_000);
      expect(playTimedVoiceCue).not.toHaveBeenCalled();
      expect(activeMinimapAlertKey()).toBeUndefined();
    },
  );
});

describe("Nappo room markers and boss targets", () => {
  it("shares a 90° clockwise rotation across players, doors and party markers", () => {
    const s = snapshot([
      entity("me", null, -46, -403, "local"),
      entity("door", 5022, -50, -380),
    ]);
    s.markers = [{ marker: 1, x: -50, z: -380 }];
    const view = nappoScene.resolveView(s, name);
    expect(view.rotationQuarters).toBe(3);
    expect(view.entities[0]).toMatchObject({ x: 4, z: -3 });
    expect(view.icons?.[0]).toMatchObject({ x: 0, z: 20 });
    expect(view.markers[0]).toMatchObject({ x: 0, z: 20 });
  });
  it.each([
    [-296.89, -219.02],
    [-262.15, -234.79],
  ])("reveals the observed bomb at %s, %s and dims lit prints", (x, z) => {
    const s = snapshot(
      [
        entity("bomb", 1960, x, z),
        entity("print", 5040, -279, -220),
        entity("hallPrint", 5011, -276, -224),
      ],
      [buff("bomb", 833018), buff("bomb", 833019), buff("print", 833009)],
    );
    expect(roomPins(s)).toHaveLength(2);
    expect(nappoScene.resolveView(s, name).icons?.[0]).toMatchObject({
      x: x - BOMB_ROOM.x,
      z: z - BOMB_ROOM.z,
      caption: label("hidden"),
    });
    expect(roomPins(s)[1]?.opacity).toBe(1);
    s.buffs = [buff("bomb", 833018), buff("print", 833020)];
    expect(roomPins(s)[0]?.caption).toBe(label("revealed"));
    expect(roomPins(s)[1]?.opacity).toBeLessThan(1);
    s.entities = [];
    expect(roomPins(s)).toEqual([]);
  });
  it("marks only a direction until a door syncs, preferring the shiny guide over footprints", () => {
    const s = snapshot([
      entity("npc", 140150, -50, -397),
      entity("print", 5011, -50, -385),
    ]);
    expect(roomPins(s)).toHaveLength(1);
    expect(roomPins(s)[0]).toMatchObject({
      x: -50,
      z: -380,
      caption: label("candidate"),
    });
    s.entities.unshift(entity("shiny", 140159, -50, -397));
    expect(roomPins(s)[0]?.caption).toBe(label("shiny"));
    s.entities.push(
      entity("door", 5022, -50, -380),
      entity("other", 5037, -70, -400),
    );
    expect(roomPins(s).map((p) => p.caption)).toEqual([
      label("cloud"),
      label("monster"),
    ]);
  });
  it("keeps gift pickups distinct from holders and the two arrow targets distinct from each other", () => {
    const s = snapshot(
      [
        entity("me", null, -54, -580, "local"),
        entity("ally", null, -52, -579, "teammate"),
        entity("orb", 3405, -38, -580),
        entity("pink", 3406, -69, -574),
        entity("boss", 33420),
      ],
      [
        buff("me", 881919),
        buff("ally", 881951),
        buff("me", 881954),
        buff("boss", 881954),
        buff("orb", 881961),
        buff("pink", 881962),
        buff("ally", 510571, 3340163),
        buff("me", 510571, 3340183),
        buff("ally", 881915),
        buff("me", 881921),
      ],
    );
    const view = nappoScene.resolveView(s, name);
    expect(view.icons?.map((i) => i.caption)).toEqual([
      label("silver"),
      label("pink"),
    ]);
    const targets = (key: Parameters<typeof label>[0]) =>
      view.rows
        .filter((r) => r.label === label(key))
        .flatMap((r) => r.targets.map((t) => t.uuid));
    expect(targets("silver")).toEqual(["me"]);
    expect(targets("arrow")).toEqual(["me"]);
    expect(targets("cloneArrow")).toEqual(["ally"]);
    expect(targets("wound")).toEqual(["me"]);
    expect(targets("vulnerable")).toEqual(["ally"]);
    expect(targets("bomb")).toEqual(["me"]);
    const slash = {
      entityUuid: "boss",
      skillId: 3340120,
      timeMs: Date.now(),
      x: null,
      z: null,
      facing: null,
    };
    expect(nappoScene.resolveView(s, name, [slash]).rows.at(-1)).toMatchObject({
      label: label("slash"),
      targets: [],
    });
  });
});
