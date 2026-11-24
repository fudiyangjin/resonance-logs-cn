import type {
  BuffKey,
  BuffOwner,
  BurstBuffCoverage,
  BurstRequest,
  BurstRound,
  BurstSource,
  BurstWindowData,
} from "$lib/bindings";
import type { BurstPick } from "$lib/history-view-prefs";
import {
  buildHistoryPlayerRows,
  historyEntityDamageOn,
  historyEntityToRaw,
  type HistoryEntity,
  type HistoryPlayerRow,
} from "$lib/history-derived";

export type CoverageGroup = {
  owner: BuffOwner;
  /** {@link buffOwnerId} of `owner`. */
  key: string;
  rows: BurstBuffCoverage[];
};

/** The round's buffs by owner: the local player first, then teammates by
 * spec; within an owner the longest present first (ties keep the backend's
 * order). */
export function groupCoverage(
  entries: readonly BurstBuffCoverage[],
): CoverageGroup[] {
  const groups = new Map<string, CoverageGroup>();
  for (const entry of entries) {
    const key = buffOwnerId(entry.key.owner);
    const group = groups.get(key);
    if (group) group.rows.push(entry);
    else groups.set(key, { owner: entry.key.owner, key, rows: [entry] });
  }
  const ownerRank = (owner: BuffOwner) =>
    owner === "local" ? Number.MIN_SAFE_INTEGER : owner.spec;
  return [...groups.values()]
    .toSorted((a, b) => ownerRank(a.owner) - ownerRank(b.owner))
    .map((group) => ({
      ...group,
      rows: group.rows.toSorted((a, b) => b.roundMs - a.roundMs),
    }));
}

export function burstWindowEntity(
  window: BurstWindowData,
  entityId: string,
  target: string | null,
): HistoryEntity | null {
  const entity = window.entities.find(
    (entity) => entity.entityId === entityId && entity.monsterId === null,
  );
  if (!entity) return null;
  const raw = historyEntityToRaw(entity);
  return target === null ? raw : historyEntityDamageOn(raw, target);
}

export function burstWindowRows(
  window: BurstWindowData | null,
  local: string | null,
  target: string | null,
): HistoryPlayerRow[] {
  if (!window) return [];
  const entities = window.entities
    .filter((entity) => entity.monsterId === null)
    .map((entity) => burstWindowEntity(window, entity.entityId, target))
    .filter((entity) => entity !== null);
  return buildHistoryPlayerRows(
    entities,
    window.elapsedMs,
    null,
    local,
  ).toSorted(
    (a, b) =>
      b.totalDmg - a.totalDmg || a.entityUuid.localeCompare(b.entityUuid),
  );
}

export function buffOwnerId(owner: BuffOwner): string {
  return owner === "local" ? "local" : `spec:${owner.spec}`;
}

/** A stable string for a buff key (list keys, chip identity, equality). */
export function buffKeyId(key: BuffKey): string {
  return `${buffOwnerId(key.owner)}/${key.id}`;
}

export function sourceKey(source: BurstSource | null): string {
  if (!source) return "";
  if ("cast" in source) return `cast:${source.cast}`;
  if ("fantasy" in source) return `fantasy:${source.fantasy}`;
  return `buff:${buffKeyId(source.buff)}`;
}

export function sourceKind(source: BurstSource): "cast" | "buff" | "fantasy" {
  return "cast" in source ? "cast" : "buff" in source ? "buff" : "fantasy";
}

export function buildBurstRequest(
  pick: BurstPick,
  fantasyMs: Readonly<Record<string, number>>,
  roundIndex: number,
  target: string | null,
): BurstRequest {
  return {
    source: pick.source,
    roundIndex,
    target,
    fantasyRoundMs: { ...fantasyMs },
  };
}

/** The round's length; 0 without an end. */
export function roundLengthMs(
  round: Pick<BurstRound, "startMs" | "endMs"> | undefined,
): number {
  return round?.endMs == null ? 0 : Math.max(0, round.endMs - round.startMs);
}

/** The round's length in seconds with one decimal ("12.3"), for the round
 * picker; null without an end. */
export function roundSeconds(
  round: Pick<BurstRound, "startMs" | "endMs">,
): string | null {
  return round.endMs == null ? null : (roundLengthMs(round) / 1000).toFixed(1);
}

/** How long a buff was present as a share of the whole round, to a tenth
 * of a percent ("52.4%", "100%"); "—" without a round length. */
export function timeShare(
  ms: number,
  round: Pick<BurstRound, "startMs" | "endMs"> | undefined,
): string {
  const length = roundLengthMs(round);
  if (length <= 0) return "—";
  const tenths = Math.round((Math.min(ms, length) * 1000) / length);
  const rest = tenths % 10;
  return `${Math.floor(tenths / 10)}${rest ? "." + String(rest) : ""}%`;
}

export function changeRound(
  source: BurstSource | null,
  index: number,
  next: BurstSource | null,
) {
  return sourceKey(source) === sourceKey(next) ? index : 0;
}

export function roundNotice(round: BurstRound | undefined) {
  if (!round) return "burst.noSource";
  if (round.endMs == null) return "burst.noEnd";
  return null;
}

export type RunOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type LatestRunner<Req> = {
  run(request: Req): void;
  dispose(): void;
};

/**
 * Keeps at most one request in flight. A request made meanwhile replaces any
 * queued one and starts when the current one settles; only the newest
 * request's outcome is reported, so stale answers never overwrite newer
 * ones and the backend never works on requests nobody waits for.
 */
export function createLatestRunner<Req, Res>(
  load: (request: Req) => Promise<Res>,
  handlers: {
    settled: (outcome: RunOutcome<Res>) => void;
    pending?: (pending: boolean) => void;
  },
): LatestRunner<Req> {
  let running = false;
  let queued: { request: Req } | null = null;
  let disposed = false;

  async function drain(first: Req) {
    running = true;
    handlers.pending?.(true);
    let request = first;
    for (;;) {
      queued = null;
      let outcome: RunOutcome<Res>;
      try {
        outcome = { ok: true, data: await load(request) };
      } catch (error) {
        outcome = {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        };
      }
      if (disposed) return;
      // `run` may have queued a newer request while this one was awaited.
      const next = queued as { request: Req } | null;
      if (next) {
        request = next.request;
        continue;
      }
      running = false;
      handlers.settled(outcome);
      // `settled` may have started the next request already.
      if (!running) handlers.pending?.(false);
      return;
    }
  }

  return {
    run(request) {
      if (disposed) return;
      if (running) queued = { request };
      else void drain(request);
    },
    dispose() {
      disposed = true;
      queued = null;
    },
  };
}
