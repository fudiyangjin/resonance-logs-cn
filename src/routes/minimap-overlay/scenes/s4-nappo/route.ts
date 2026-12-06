import type { MinimapSnapshot } from "$lib/api";
import type { MapIcon } from "../../scene-types";
import { pin, type NappoKey, type Point } from "./shared";

export const HALL = { x: -50, z: -400 };
export const BOMB_ROOM = { x: -280, z: -224 };
const DOORS = new Map<number, NappoKey>([
  [5020, "empty"],
  [5021, "reward"],
  [5022, "cloud"],
  [5023, "katana"],
  [5024, "bow"],
  [5025, "guitar"],
  [5026, "bombDoor"],
  [5027, "block"],
  [5028, "final"],
  [5029, "back"],
  [5037, "monster"],
  [5038, "monster"],
  [5039, "monster"],
]);

function doorPoint(at: Point): Point | undefined {
  const dx = at.x - HALL.x;
  const dz = at.z - HALL.z;
  if (Math.max(Math.abs(dx), Math.abs(dz)) > 25 || (!dx && !dz)) return;
  return Math.abs(dx) > Math.abs(dz)
    ? { x: HALL.x + Math.sign(dx) * 20, z: HALL.z }
    : { x: HALL.x, z: HALL.z + Math.sign(dz) * 20 };
}

export function roomPins(snapshot: MinimapSnapshot): MapIcon[] {
  const pins: MapIcon[] = [];
  const candidates = new Map<string, MapIcon>();
  let doorsSynced = false;
  const states = new Map<string, Set<number>>();
  for (const buff of snapshot.buffs) {
    const ids = states.get(buff.targetEntityUuid);
    if (ids) ids.add(buff.baseId);
    else states.set(buff.targetEntityUuid, new Set([buff.baseId]));
  }
  for (const e of snapshot.entities) {
    const id = e.monsterId ?? 0;
    const buffs = states.get(e.entityUuid);
    const door = DOORS.get(id);
    if (door) {
      if (id !== 5029) doorsSynced = true;
      pins.push(pin(e, "▯", id === 5020 ? "#94a3b8" : "#7dd3fc", door));
    } else if (id === 5011 || (id >= 140150 && id <= 140153) || id === 140159) {
      const at = doorPoint(e);
      if (!at) continue;
      const key = `${at.x},${at.z}`;
      if (id === 140159 || !candidates.has(key)) {
        candidates.set(
          key,
          id === 140159
            ? pin(at, "✦", "#facc15", "shiny")
            : pin(at, "?", "#94a3b8", "candidate"),
        );
      }
    } else if (id === 5040 && (buffs?.has(833009) || buffs?.has(833020))) {
      pins.push({
        ...pin(e, "", "#67e8f9"),
        src: "/images/minimap/nappo-footprints.svg",
        sizePx: 15,
        opacity: buffs.has(833020) ? 0.35 : 1,
      });
    } else if (id === 1960 && (buffs?.has(833019) || buffs?.has(833018))) {
      const hidden = buffs.has(833019);
      pins.push(
        pin(
          e,
          "!",
          hidden ? "#fb923c" : "#4ade80",
          hidden ? "hidden" : "revealed",
        ),
      );
    } else if (id === 3405 && buffs?.has(881961)) {
      pins.push(pin(e, "◆", "#cbd5e1", "silver"));
    } else if (id === 3406 && buffs?.has(881962)) {
      pins.push(pin(e, "◆", "#f9a8d4", "pink"));
    }
  }
  if (!doorsSynced) pins.push(...candidates.values());
  return pins;
}
