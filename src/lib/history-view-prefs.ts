/**
 * Remembered choices of the main-window history detail page (timeline
 * selectors, buff section, coverage summary), persisted in their own small
 * store (`SETTINGS.historyView`).
 *
 * Deliberately not part of `SETTINGS.history.general`: that store is
 * mirrored into each loadout's live-meter profile and exported with
 * loadouts, which would make these choices change with the loadout and leak
 * teammates' ids into shared loadout files.
 *
 * Choices are stored as intent ("everyone", "me + these players", "never
 * touched") and resolved against each encounter's party, so they carry over
 * to other fights. Player entity ids derive from the character id, so the
 * same teammate is recognised across encounters; the local player is a
 * separate `self` flag so it also follows a different character.
 */
import type { BuffKey, BuffOwner, BurstSource } from "$lib/bindings";
import type { TeammateCurveMode } from "$lib/components/encounter-timeline/timeline-data";
import type { BuffGrouping } from "$lib/components/encounter-timeline/timeline-types";

export type PlayerPick =
  /** Never touched: follow the page's default. */
  | { kind: "default" }
  /** "Select all": everyone present. */
  | { kind: "all" }
  /** Manual picks; cleared = `{ self: false, uuids: [] }`. */
  | { kind: "custom"; self: boolean; uuids: string[] };

export type CurvePick =
  /** "Select all": every teammate's average curve. */
  | { kind: "all" }
  | { kind: "custom"; modes: Record<string, TeammateCurveMode> };

export type HistoryViewPrefs = {
  /** Shared by the encounter overview and player details. */
  timelineCollapsed: boolean;
  showAverageCurve: boolean;
  /** Teammate cast lanes. */
  lanes: PlayerPick;
  /** Teammate DPS curves (each with its reading). */
  curves: CurvePick;
  buff: { expanded: boolean; grouping: BuffGrouping; owners: PlayerPick };
  /** Whether the coverage summary below the player table is open. */
  coverageTableOpen: boolean;
  burst: BurstViewPrefs;
};

/** Burst-review choice of one local class spec. The backend resolves the
 * source against each encounter: one this fight lacks falls back to the
 * first source. A teammate's buff is remembered by spec, so it follows
 * other parties. */
export type BurstPick = {
  source: BurstSource | null;
};

export type BurstViewPrefs = {
  /** Whether history details open on the burst review. */
  open: boolean;
  /** Visibility of the current round's buff coverage across burst reviews. */
  coverageCollapsed: boolean;
  /** Keyed by {@link burstSpecKey}: sources are class specific. */
  bySpec: Record<string, BurstPick>;
  /** Round length per fantasy skill id. Shared by every spec: the length is
   * the fantasy's own; the backend applies its default to the others. */
  fantasyMs: Record<string, number>;
};

/** The backend takes a non-zero u32. */
const MAX_FANTASY_ROUND_MS = 4_294_967_295;

export type PickCandidate = { entityUuid: string; isLocalPlayer: boolean };

export function createDefaultHistoryViewPrefs(): HistoryViewPrefs {
  return {
    timelineCollapsed: false,
    showAverageCurve: true,
    lanes: { kind: "default" },
    curves: { kind: "custom", modes: {} },
    buff: {
      expanded: false,
      grouping: "player",
      owners: { kind: "default" },
    },
    coverageTableOpen: false,
    burst: createDefaultBurstViewPrefs(),
  };
}

export function createDefaultBurstPick(): BurstPick {
  return { source: null };
}

function createDefaultBurstViewPrefs(): BurstViewPrefs {
  return { open: false, coverageCollapsed: false, bySpec: {}, fantasyMs: {} };
}

/** A valid fantasy round length in milliseconds. */
export function isFantasyRoundMs(value: unknown): value is number {
  return (
    Number.isSafeInteger(value) &&
    (value as number) > 0 &&
    (value as number) <= MAX_FANTASY_ROUND_MS
  );
}

/** The local player's class spec, or "unknown" before it was recorded. */
export function burstSpecKey(classSpec: number | null | undefined): string {
  return classSpec == null ? "unknown" : String(classSpec);
}

export function resolveBurstPick(
  prefs: BurstViewPrefs,
  specKey: string,
): BurstPick {
  return prefs.bySpec[specKey] ?? createDefaultBurstPick();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCurveMode(value: unknown): value is TeammateCurveMode {
  return value === "average" || value === "instant";
}

export function parsePlayerPick(value: unknown): PlayerPick {
  if (!isRecord(value)) return { kind: "default" };
  if (value["kind"] === "all") return { kind: "all" };
  if (value["kind"] === "custom") {
    return {
      kind: "custom",
      self: value["self"] === true,
      uuids: Array.isArray(value["uuids"])
        ? value["uuids"].filter(
            (uuid): uuid is string => typeof uuid === "string",
          )
        : [],
    };
  }
  return { kind: "default" };
}

export function parseCurvePick(value: unknown): CurvePick {
  if (isRecord(value) && value["kind"] === "all") return { kind: "all" };
  const modes: Record<string, TeammateCurveMode> = {};
  if (isRecord(value) && isRecord(value["modes"])) {
    for (const [uuid, mode] of Object.entries(value["modes"])) {
      if (isCurveMode(mode)) modes[uuid] = mode;
    }
  }
  return { kind: "custom", modes };
}

/** Normalizes whatever the store holds (hand-edited or older files) field by
 * field, falling back to defaults instead of throwing. */
export function parseHistoryViewPrefs(value: unknown): HistoryViewPrefs {
  const defaults = createDefaultHistoryViewPrefs();
  if (!isRecord(value)) return defaults;
  const buff: Record<string, unknown> = isRecord(value["buff"])
    ? value["buff"]
    : {};
  return {
    timelineCollapsed: value["timelineCollapsed"] === true,
    showAverageCurve:
      typeof value["showAverageCurve"] === "boolean"
        ? value["showAverageCurve"]
        : defaults.showAverageCurve,
    lanes: parsePlayerPick(value["lanes"]),
    curves: parseCurvePick(value["curves"]),
    buff: {
      expanded: buff["expanded"] === true,
      grouping: buff["grouping"] === "buff" ? "buff" : "player",
      owners: parsePlayerPick(buff["owners"]),
    },
    coverageTableOpen: value["coverageTableOpen"] === true,
    burst: parseBurstViewPrefs(value["burst"]),
  };
}

function parseBuffOwner(value: unknown): BuffOwner | null {
  if (value === "local") return "local";
  if (isRecord(value) && Number.isSafeInteger(value["spec"])) {
    return { spec: value["spec"] as number };
  }
  return null;
}

function parseBuffKey(value: unknown): BuffKey | null {
  if (!isRecord(value) || !Number.isSafeInteger(value["id"])) return null;
  const owner = parseBuffOwner(value["owner"]);
  return owner === null ? null : { owner, id: value["id"] as number };
}

function parseBurstSource(value: unknown): BurstSource | null {
  if (!isRecord(value)) return null;
  if (Number.isSafeInteger(value["cast"])) {
    return { cast: value["cast"] as number };
  }
  if (Number.isSafeInteger(value["fantasy"])) {
    return { fantasy: value["fantasy"] as number };
  }
  const buff = parseBuffKey(value["buff"]);
  return buff === null ? null : { buff };
}

function parseBurstPick(value: unknown): BurstPick {
  if (!isRecord(value)) return createDefaultBurstPick();
  return { source: parseBurstSource(value["source"]) };
}

function parseBurstViewPrefs(value: unknown): BurstViewPrefs {
  if (!isRecord(value)) return createDefaultBurstViewPrefs();
  const bySpec: Record<string, BurstPick> = {};
  if (isRecord(value["bySpec"])) {
    for (const [key, pick] of Object.entries(value["bySpec"])) {
      bySpec[key] = parseBurstPick(pick);
    }
  }
  const fantasyMs: Record<string, number> = {};
  if (isRecord(value["fantasyMs"])) {
    for (const [id, ms] of Object.entries(value["fantasyMs"])) {
      if (/^-?\d+$/.test(id) && isFantasyRoundMs(ms)) fantasyMs[id] = ms;
    }
  }
  return {
    open: value["open"] === true,
    coverageCollapsed: value["coverageCollapsed"] === true,
    bySpec,
    fantasyMs,
  };
}

/** The players a pick selects in this encounter, in `candidates` order.
 * Remembered picks of which nobody is present fall back to the default (a
 * different party should still get the useful default rows); an explicit
 * "clear" stays empty. */
export function resolvePlayerPick(
  pick: PlayerPick,
  candidates: readonly PickCandidate[],
  defaults: readonly string[],
): string[] {
  switch (pick.kind) {
    case "default":
      return [...defaults];
    case "all":
      return candidates.map((candidate) => candidate.entityUuid);
    case "custom": {
      const wanted = new Set(pick.uuids);
      const selected = candidates
        .filter((candidate) =>
          candidate.isLocalPlayer
            ? pick.self
            : wanted.has(candidate.entityUuid),
        )
        .map((candidate) => candidate.entityUuid);
      const remembersSomeone = pick.self || pick.uuids.length > 0;
      return selected.length === 0 && remembersSomeone
        ? [...defaults]
        : selected;
    }
  }
}

/** Records a manual selection. Only players present now are kept, so the
 * remembered set stays small and means "who I picked last time". */
export function encodePlayerPick(
  selected: readonly string[],
  candidates: readonly PickCandidate[],
): PlayerPick {
  const chosen = new Set(selected);
  return {
    kind: "custom",
    self: candidates.some(
      (candidate) =>
        candidate.isLocalPlayer && chosen.has(candidate.entityUuid),
    ),
    uuids: candidates
      .filter(
        (candidate) =>
          !candidate.isLocalPlayer && chosen.has(candidate.entityUuid),
      )
      .map((candidate) => candidate.entityUuid),
  };
}

/** Curve reading per teammate present in this encounter, in `candidates`
 * order. */
export function resolveCurvePick(
  pick: CurvePick,
  candidates: readonly { entityUuid: string }[],
): Map<string, TeammateCurveMode> {
  const modes = new Map<string, TeammateCurveMode>();
  for (const { entityUuid } of candidates) {
    const mode = pick.kind === "all" ? "average" : pick.modes[entityUuid];
    if (mode) modes.set(entityUuid, mode);
  }
  return modes;
}

/** Off → average → instant → off. */
export function nextCurveMode(
  mode: TeammateCurveMode | undefined,
): TeammateCurveMode | undefined {
  if (mode === undefined) return "average";
  return mode === "average" ? "instant" : undefined;
}

export function encodeCurvePick(
  modes: ReadonlyMap<string, TeammateCurveMode>,
): CurvePick {
  return { kind: "custom", modes: Object.fromEntries(modes) };
}
