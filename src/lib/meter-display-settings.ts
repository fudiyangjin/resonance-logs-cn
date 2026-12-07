import { resolveColumnLabel } from "./column-labels";
import {
  SETTINGS,
  DEFAULT_STATS,
  DEFAULT_HISTORY_STATS,
  DEFAULT_LIVE_TANKED_PLAYER_STATS,
  DEFAULT_LIVE_TANKED_SKILL_STATS,
  DEFAULT_HISTORY_TANKED_STATS,
  DEFAULT_HISTORY_TANKED_SKILL_STATS,
  DEFAULT_HISTORY_HEAL_STATS,
  DEFAULT_DEATH_REPLAY_COLUMNS,
} from "./settings-store";
import * as cols from "./column-data";
import type { MessageKey } from "./i18n/index.svelte";

export type MeterWindow = "live" | "history";
export const meterTables = [
  "dpsPlayers",
  "dpsSkills",
  "healPlayers",
  "healSkills",
  "tankedPlayers",
  "tankedSkills",
] as const;
export type MeterTableKind = (typeof meterTables)[number];
export function meterGeneral(window: MeterWindow) {
  return SETTINGS[window].general.state;
}

type ColumnSpec = {
  key: string;
  readonly header: string;
  readonly label: string;
  readonly description: string;
  format: (v: number) => string;
};
type ColumnControls = {
  columns: readonly ColumnSpec[];
  defaults: Readonly<Partial<Record<string, boolean>>>;
  flags: Partial<Record<string, boolean>>;
  order?: { order: string[] };
  labels?: { first: string; columns: Partial<Record<string, string>> };
  title: MessageKey;
  firstTitle?: MessageKey;
};
export function meterColumns(
  window: MeterWindow,
  table: MeterTableKind | "deathReplay",
): ColumnControls {
  if (table === "deathReplay")
    return {
      defaults: DEFAULT_DEATH_REPLAY_COLUMNS,
      columns: cols.deathReplayColumns,
      flags: SETTINGS.live.deathReplay.state,
      order: SETTINGS.live.columnOrder.deathReplay.state,
      title: "settings.common.columns.deathReplay",
    };
  const sets = SETTINGS[window];
  const order =
    window === "live" ? SETTINGS.live.columnOrder[table].state : undefined;
  const title = ("settings.common.columns." + table) as MessageKey;
  const defaults =
    table === "tankedPlayers"
      ? window === "live"
        ? DEFAULT_LIVE_TANKED_PLAYER_STATS
        : DEFAULT_HISTORY_TANKED_STATS
      : table === "tankedSkills"
        ? window === "live"
          ? DEFAULT_LIVE_TANKED_SKILL_STATS
          : DEFAULT_HISTORY_TANKED_SKILL_STATS
        : window === "live"
          ? DEFAULT_STATS
          : table === "healPlayers"
            ? DEFAULT_HISTORY_HEAL_STATS
            : DEFAULT_HISTORY_STATS;
  const common = { title, defaults, ...(order ? { order } : {}) };
  switch (table) {
    case "dpsPlayers":
      return {
        ...common,
        columns:
          window === "live"
            ? cols.liveDpsPlayerColumns
            : cols.historyDpsPlayerColumns,
        flags: sets.dps.players.state,
        labels: SETTINGS.live.columnLabels.state[window].players,
        firstTitle:
          window === "live"
            ? "live.table.player"
            : "history.detail.table.player",
      };
    case "dpsSkills":
      return {
        ...common,
        columns:
          window === "live"
            ? cols.liveDpsSkillColumns
            : cols.historyDpsSkillColumns,
        flags: sets.dps.skillBreakdown.state,
        labels: SETTINGS.live.columnLabels.state[window].skills,
        firstTitle:
          window === "live" ? "live.table.skill" : "history.detail.table.skill",
      };
    case "healPlayers":
      return {
        ...common,
        columns:
          window === "live"
            ? cols.liveHealPlayerColumns
            : cols.historyHealPlayerColumns,
        flags: sets.heal.players.state,
      };
    case "healSkills":
      return {
        ...common,
        columns:
          window === "live"
            ? cols.liveHealSkillColumns
            : cols.historyHealSkillColumns,
        flags: sets.heal.skillBreakdown.state,
      };
    case "tankedPlayers":
      return {
        ...common,
        columns:
          window === "live"
            ? cols.liveTankedPlayerColumns
            : cols.historyTankedPlayerColumns,
        flags: sets.tanked.players.state,
      };
    case "tankedSkills":
      return {
        ...common,
        columns:
          window === "live"
            ? cols.liveTankedSkillColumns
            : cols.historyTankedSkillColumns,
        flags:
          window === "live"
            ? SETTINGS.live.tanked.skills.state
            : SETTINGS.history.tanked.skillBreakdown.state,
      };
  }
}

export function orderedMeterColumns({ columns, order }: ColumnControls) {
  if (!order) return columns;
  const byKey = new Map(columns.map((c) => [c.key, c]));
  return [...new Set([...order.order, ...byKey.keys()])].flatMap(
    (k) => byKey.get(k) ?? [],
  );
}
export function moveMeterColumn(
  settings: ColumnControls,
  key: string,
  delta: 1 | -1,
) {
  if (!settings.order) return;
  const next = orderedMeterColumns(settings).map((c) => c.key);
  const i = next.indexOf(key);
  if (i < 0 || i + delta < 0 || i + delta >= next.length) return;
  next.splice(i, 1);
  next.splice(i + delta, 0, key);
  settings.order.order = next;
}

export function columnEnabled(controls: ColumnControls, key: string) {
  return controls.flags[key] ?? controls.defaults[key] ?? true;
}
export function visibleMeterColumns(
  window: MeterWindow,
  table: MeterTableKind,
) {
  const controls = meterColumns(window, table);
  return orderedMeterColumns(controls)
    .filter((c) => columnEnabled(controls, c.key))
    .map((c) => ({
      ...c,
      header: resolveColumnLabel(controls.labels?.columns[c.key], c.header),
    }));
}
