import type {
  MinimapEntity,
  MinimapSnapshot,
  MinimapSkillCast,
} from "$lib/api";
import type { MinimapTimedCue, SceneView } from "../../scene-types";
import { buffInstanceKey } from "../../voice-cue-utils";
import { isParty, label, type NappoKey } from "./shared";

export const WIND_CUE = "s4-nappo.windExplosion";
const WIND_MS = 30_000;
const BOSS_ID = 33420;
const PLAYER_EFFECTS = new Map<number, [NappoKey, number]>([
  [881921, ["bomb", 5]],
  [881915, ["vulnerable", 3]],
  [881919, ["arrow", 0]],
  [881951, ["cloneArrow", 2]],
  [510571, ["wound", 6]],
  [881954, ["silver", 4]],
  [881955, ["pink", 6]],
]);

function windRing(snapshot: MinimapSnapshot) {
  const boss = snapshot.entities.find(
    (e) => e.monsterId === BOSS_ID && !e.isDead,
  );
  const buff =
    boss &&
    snapshot.buffs.find(
      (b) => b.baseId === 881950 && b.targetEntityUuid === boss.entityUuid,
    );
  return buff && { buff, key: buffInstanceKey(buff) };
}

export function windWarning(
  snapshot: MinimapSnapshot,
): MinimapTimedCue | undefined {
  const ring = windRing(snapshot);
  if (!ring) return;
  const endsAtMs = ring.buff.createTimeMs + WIND_MS;
  return {
    cueId: WIND_CUE,
    instanceKey: ring.key,
    startsAtMs: endsAtMs - 3000,
    endsAtMs,
  };
}

export function bossMechanics(
  snapshot: MinimapSnapshot,
  displayName: (e: MinimapEntity) => string,
  casts: MinimapSkillCast[],
  now: number,
): Pick<SceneView, "rows" | "entityColorSlots"> {
  const rows: SceneView["rows"] = [];
  const entityColorSlots = new Map<string, number>();
  const group = label("boss");
  const ring = windRing(snapshot);
  if (ring) {
    rows.push({
      key: ring.key,
      group,
      label: label("wind"),
      colorSlot: 4,
      createTimeMs: ring.buff.createTimeMs,
      durationMs: WIND_MS,
      targets: [],
      alertKey: ring.key,
    });
  }
  const party = new Map(
    snapshot.entities.filter(isParty).map((e) => [e.entityUuid, e]),
  );
  for (const b of snapshot.buffs) {
    const effect = PLAYER_EFFECTS.get(b.baseId);
    const player = party.get(b.targetEntityUuid);
    if (
      !effect ||
      !player ||
      (b.baseId === 510571 && b.sourceConfigId !== 3340183)
    )
      continue;
    const [name, colorSlot] = effect;
    const hasTimer =
      b.baseId !== 881954 && b.baseId !== 881955 && b.durationMs > 0;
    rows.push({
      key: `${player.entityUuid}:${b.buffUuid}`,
      group,
      label: label(name),
      colorSlot,
      createTimeMs: b.createTimeMs,
      durationMs: b.durationMs,
      hideTimer: !hasTimer,
      targets: [
        {
          uuid: player.entityUuid,
          name: displayName(player),
          isLocal: player.entityUuid === snapshot.localPlayerUuid,
        },
      ],
    });
    if (b.baseId === 881921 || b.baseId === 881919 || b.baseId === 881951)
      entityColorSlots.set(player.entityUuid, colorSlot);
  }
  const boss = snapshot.entities.find(
    (e) => e.monsterId === BOSS_ID && !e.isDead,
  );
  const slash =
    boss &&
    casts.findLast(
      (c) =>
        c.skillId === 3340120 &&
        c.entityUuid === boss.entityUuid &&
        c.timeMs <= now &&
        now < c.timeMs + 2800,
    );
  if (slash)
    rows.push({
      key: `slash:${slash.timeMs}`,
      group,
      label: label("slash"),
      colorSlot: 5,
      createTimeMs: slash.timeMs,
      durationMs: 2800,
      targets: [],
    });
  return { rows, entityColorSlots };
}
