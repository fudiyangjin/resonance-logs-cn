<script lang="ts">
  import { goto } from "$app/navigation";
  import { SETTINGS, DEFAULT_STATS } from "$lib/settings-store";
  import { liveView } from "$lib/stores/live-view-source.svelte";
  import { computePlayerRows } from "$lib/live-derived";
  import { historyDpsPlayerColumns } from "$lib/column-data";
  import { collectForbiddenDamageIds } from "$lib/challenge-watch";
  import { formatNumber, t } from "$lib/i18n/index.svelte";
  import { resolveColumnLabel } from "$lib/column-labels";
  import {
    applyLiveSort,
    maxTotal,
    orderVisibleColumns,
    revealedClassName,
    rowBarPercent,
    sortLiveRows,
  } from "$lib/live-meter-table";
  import HistoryTargetStrip from "../history-target-strip.svelte";
  import LiveMeterTable from "../meter-table/LiveMeterTable.svelte";
  import LivePlayerIdentity from "../meter-table/LivePlayerIdentity.svelte";
  import { BASE_RATE_KEYS, type LiveCellSpec } from "../meter-table/cell-spec";

  const plain = (value: number) => formatNumber(value);
  const rounded = (value: number) => formatNumber(Math.round(value));
  const CELL_SPEC: LiveCellSpec = {
    amounts: {
      totalDmg: plain,
      bossDmg: plain,
      bossDps: rounded,
      dps: rounded,
      tdps: rounded,
    },
    rates: BASE_RATE_KEYS,
  };

  const liveData = $derived(liveView.combat);
  const forbiddenIds = $derived(
    collectForbiddenDamageIds(SETTINGS.challengeWatch.state.groups),
  );
  const rows = $derived(
    liveData ? computePlayerRows(liveData, "dps", forbiddenIds) : [],
  );
  const general = $derived(SETTINGS.live.general.state);
  const tableSettings = $derived(SETTINGS.live.tableCustomization.state);
  const sort = $derived(SETTINGS.live.sorting.dpsPlayers.state);
  const maxDamage = $derived(maxTotal(rows));

  // Compact rows always rank by total damage.
  const orderedRows = $derived(
    tableSettings.compactMode
      ? sortLiveRows(rows, { sortKey: "totalDmg", sortDesc: true })
      : sortLiveRows(rows, sort),
  );

  const columns = $derived.by(() => {
    const labels = SETTINGS.live.columnLabels.state.live.players.columns;
    return orderVisibleColumns(
      historyDpsPlayerColumns,
      (key) =>
        SETTINGS.live.dps.players.state[
          key as keyof typeof SETTINGS.live.dps.players.state
        ] ??
        DEFAULT_STATS[key as keyof typeof DEFAULT_STATS] ??
        true,
      SETTINGS.live.columnOrder.dpsPlayers.state.order,
    ).map((col) => ({
      ...col,
      header: resolveColumnLabel(labels[col.key], col.header),
    }));
  });

  function isLocal(entityUuid: string): boolean {
    return (
      liveData?.localPlayerUuid != null &&
      entityUuid === liveData.localPlayerUuid
    );
  }
</script>

<HistoryTargetStrip />

<LiveMeterTable
  rows={orderedRows}
  {columns}
  firstHeader={resolveColumnLabel(
    SETTINGS.live.columnLabels.state.live.players.first,
    t("live.table.player"),
  )}
  {sort}
  onsort={(key) => applyLiveSort(sort, key)}
  compact={tableSettings.compactMode}
  cellSpec={CELL_SPEC}
  shorten={general.shortenDps}
  bar={(row) => ({
    className: revealedClassName(
      row.className,
      isLocal(row.entityUuid),
      general.showYourName,
      general.showOthersName,
    ),
    classSpecName: row.classSpecName,
    percentage: rowBarPercent(
      row.totalDmg,
      maxDamage,
      row.dmgPct,
      general.relativeToTopDPSPlayer,
    ),
  })}
  onrowclick={(row) => goto(`/live/dps/skills?entityUuid=${row.entityUuid}`)}
  compactSecondary={(row) =>
    tableSettings.compactDpsKey === "tdps" ? row.tdps : row.dps}
  compactSecondaryFormat={rounded}
>
  {#snippet identity(row, compact)}
    <LivePlayerIdentity
      player={row}
      isLocalPlayer={isLocal(row.entityUuid)}
      {compact}
    />
  {/snippet}
</LiveMeterTable>
