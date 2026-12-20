import type { MinimapSnapshot } from "$lib/api";
import { emptySceneView, type SceneDefinition } from "../../scene-types";
import { bossMechanics, WIND_CUE, windWarning } from "./boss";
import { BOMB_ROOM, HALL, roomPins } from "./route";
import { isParty, type Point } from "./shared";

const BOSS_ARENA = { x: -54, z: -580 };
const HALF = 32;
const inView = (p: Point, center: Point) =>
  Math.abs(p.x - center.x) <= HALF && Math.abs(p.z - center.z) <= HALF;

function viewCenter(snapshot: MinimapSnapshot): Point {
  const focus =
    snapshot.entities.find((e) => e.entityUuid === snapshot.localPlayerUuid) ??
    snapshot.entities.find(
      (e) => e.monsterId === 33420 || e.monsterId === 1960,
    ) ??
    snapshot.entities[0] ??
    HALL;
  return [HALL, BOMB_ROOM, BOSS_ARENA].find((c) => inView(focus, c)) ?? focus;
}

export const nappoScene: SceneDefinition = {
  id: "s4-nappo",
  season: 4,
  sceneIds: [1723],
  voiceCues: [
    {
      id: WIND_CUE,
      labelKey: "minimap.nappo.cue",
      autoTextKey: "voice.cue.nappo.cue",
    },
  ],
  resolveTimedCue: windWarning,
  resolveView(snapshot, displayName, casts = []) {
    const center = viewCenter(snapshot);
    const local = <T extends Point>(p: T): T => ({
      ...p,
      x: p.x - center.x,
      z: p.z - center.z,
    });
    const { rows, entityColorSlots } = bossMechanics(
      snapshot,
      displayName,
      casts,
      Date.now(),
    );
    return {
      ...emptySceneView(),
      worldHalfX: HALF,
      worldHalfZ: HALF,
      // The canvas projects (-z, -x), so 3 quarter turns give 90° clockwise on screen.
      rotationQuarters: 3,
      rows,
      entityColorSlots,
      icons: roomPins(snapshot)
        .filter((p) => inView(p, center))
        .map(local),
      entities: snapshot.entities
        .filter(
          (e) => (isParty(e) || e.monsterId === 33420) && inView(e, center),
        )
        .map(local),
      markers: snapshot.markers.map((m) => ({
        ...m,
        x: m.x === null ? null : m.x - center.x,
        z: m.z === null ? null : m.z - center.z,
      })),
    };
  },
};
