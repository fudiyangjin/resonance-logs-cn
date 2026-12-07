import type { BuffUpdateState } from "$lib/api";
import type { EntityId } from "$lib/entity-id";
import type {
  BuffAlertMap,
  TeammateDeadRowPlacement,
} from "$lib/settings-store";

import { buildBuffTextRow, isBuffActive } from "../game-overlay/overlay-utils";
import type {
  MonsterTeammateBuffCell,
  MonsterTeammateBuffColumn,
  MonsterTeammateBuffRow,
} from "./monster-types";

/** Built when the monitored columns change, shared by every teammate. */
export function indexTeammateColumns(columns: MonsterTeammateBuffColumn[]) {
  const byBuffId = new Map<number, number[]>();
  for (const [rank, column] of columns.entries()) {
    for (const id of column.buffIds) {
      const ranks = byBuffId.get(id);
      if (ranks) ranks.push(rank);
      else byBuffId.set(id, [rank]);
    }
  }
  return { columns, byBuffId };
}

/** Project one snapshot at a given time. Layout and clock ticks are independent of membership. */
export function projectTeammateBuffs({
  buffs,
  dead,
  placement,
  index,
  now,
  playerName,
  buffName,
  alerts,
}: {
  buffs: ReadonlyMap<EntityId, ReadonlyMap<number, BuffUpdateState>>;
  dead: ReadonlySet<EntityId>;
  placement: TeammateDeadRowPlacement;
  index: ReturnType<typeof indexTeammateColumns>;
  now: number;
  playerName: (id: EntityId) => string;
  buffName: (id: number) => string;
  alerts: BuffAlertMap;
}) {
  const rows: MonsterTeammateBuffRow[] = [];
  const visible = new Set<number>();
  let nextDeadlineMs: number | null = null;
  const resolveAlert = (id: number) => alerts[String(id)];
  for (const uuid of orderTeammateUuids(
    [...buffs.keys(), ...dead],
    dead,
    placement,
  )) {
    const isDead = dead.has(uuid);
    const matches = new Map<number, BuffUpdateState>();
    for (const buff of buffs.get(uuid)?.values() ?? []) {
      const ranks = index.byBuffId.get(buff.baseId);
      if (!ranks || !isBuffActive(buff, now)) continue;
      for (const rank of ranks) {
        const previous = matches.get(rank);
        if (!previous || previous.createTimeMs <= buff.createTimeMs)
          matches.set(rank, buff);
      }
    }
    const cells = new Map<string, MonsterTeammateBuffCell>();
    for (const rank of Array.from(matches.keys()).sort((a, b) => a - b)) {
      const column = index.columns[rank]!;
      const buff = matches.get(rank)!;
      const name = column.categoryKey ? buffName(buff.baseId) : column.label;
      // A monitored teammate buff is visible for as long as it exists, including permanent 0/1-layer buffs.
      const row = buildBuffTextRow(
        column.key,
        name,
        buff,
        now,
        false,
        true,
        resolveAlert,
      );
      if (!row) continue;
      visible.add(rank);
      cells.set(column.key, {
        key: column.key,
        buffId: buff.baseId,
        buffName: name,
        valueText: row.valueText,
        metaText: row.metaText,
        progressPercent: row.progressPercent,
        temporal: row.temporal,
        alert: row.alert,
      });
      if (row.temporal) {
        const end = row.temporal.deadlineMs;
        nextDeadlineMs =
          nextDeadlineMs === null ? end : Math.min(nextDeadlineMs, end);
      }
    }
    if (cells.size || isDead)
      rows.push({
        teammateEntityUuid: uuid,
        teammateName: playerName(uuid),
        isDead,
        cells,
      });
  }
  return {
    columns: index.columns.filter((_, rank) => visible.has(rank)),
    rows,
    nextDeadlineMs,
  };
}

/**
 * Teammate row order: ascending `rank` when given (unranked last), then a
 * stable uuid-string order, with dead teammates moved to the end or the
 * front per `placement` ("keep" leaves them in place). Duplicate uuids
 * collapse to one row.
 */
export function orderTeammateUuids(
  uuids: Iterable<EntityId>,
  dead: ReadonlySet<EntityId>,
  placement: TeammateDeadRowPlacement,
  rank?: ReadonlyMap<EntityId, number>,
): EntityId[] {
  const ordered = Array.from(new Set(uuids)).sort();
  if (rank) {
    const rankOf = (uuid: EntityId) =>
      rank.get(uuid) ?? Number.MAX_SAFE_INTEGER;
    ordered.sort((left, right) => rankOf(left) - rankOf(right));
  }
  if (placement === "keep" || dead.size === 0) return ordered;
  const living = ordered.filter((uuid) => !dead.has(uuid));
  const fallen = ordered.filter((uuid) => dead.has(uuid));
  return placement === "last" ? [...living, ...fallen] : [...fallen, ...living];
}
