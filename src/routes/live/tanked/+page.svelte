<script lang="ts">
  import { goto } from "$app/navigation";
  import {
    SETTINGS,
    DEFAULT_LIVE_TANKED_PLAYER_STATS,
    normalizeTankedPlayerColumnOrder,
  } from "$lib/settings-store";
  import { liveView } from "$lib/stores/live-view-source.svelte";
  import { computePlayerRows } from "$lib/live-derived";
  import { liveTankedPlayerColumns } from "$lib/column-data";
  import { collectForbiddenDamageIds } from "$lib/challenge-watch";
  import { t } from "$lib/i18n/index.svelte";
  import {
    applyLiveSort,
    maxTotal,
    orderVisibleColumns,
    revealedClassName,
    rowBarPercent,
    sortLiveRows,
  } from "$lib/live-meter-table";
  import LiveMeterTable from "../meter-table/LiveMeterTable.svelte";
  import LivePlayerIdentity from "../meter-table/LivePlayerIdentity.svelte";
  import { TANKED_CELL_SPEC, formatTakenPerSecond } from "./tanked-cells";

  const liveData = $derived(liveView.combat);
  const forbiddenIds = $derived(
    collectForbiddenDamageIds(SETTINGS.challengeWatch.state.groups),
  );
  const rows = $derived(
    liveData ? computePlayerRows(liveData, "tanked", forbiddenIds) : [],
  );
  const general = $derived(SETTINGS.live.general.state);
  const tableSettings = $derived(SETTINGS.live.tableCustomization.state);
  const sort = $derived(SETTINGS.live.sorting.tankedPlayers.state);
  const maxTaken = $derived(maxTotal(rows));

  // Compact rows always rank by total taken.
  const orderedRows = $derived(
    tableSettings.compactMode
      ? sortLiveRows(rows, { sortKey: "totalDmg", sortDesc: true })
      : sortLiveRows(rows, sort),
  );

  const columns = $derived(
    orderVisibleColumns(
      liveTankedPlayerColumns,
      (key) =>
        SETTINGS.live.tanked.players.state[key] ??
        DEFAULT_LIVE_TANKED_PLAYER_STATS[
          key as keyof typeof DEFAULT_LIVE_TANKED_PLAYER_STATS
        ] ??
        false,
      normalizeTankedPlayerColumnOrder(
        SETTINGS.live.columnOrder.tankedPlayers.state.order,
      ),
    ),
  );

  function isLocal(entityUuid: string): boolean {
    return (
      liveData?.localPlayerUuid != null &&
      entityUuid === liveData.localPlayerUuid
    );
  }
</script>

<LiveMeterTable
  rows={orderedRows}
  {columns}
  firstHeader={t("live.table.player")}
  {sort}
  onsort={(key) => applyLiveSort(sort, key)}
  compact={tableSettings.compactMode}
  cellSpec={TANKED_CELL_SPEC}
  shorten={general.shortenTps}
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
      maxTaken,
      row.dmgPct,
      general.relativeToTopTankedPlayer,
    ),
  })}
  onrowclick={(row) =>
    goto(`/live/tanked/monsters?entityUuid=${row.entityUuid}`)}
  compactSecondary={(row) => row.dps}
  compactSecondaryFormat={formatTakenPerSecond}
>
  {#snippet identity(row, compact)}
    <LivePlayerIdentity
      player={row}
      isLocalPlayer={isLocal(row.entityUuid)}
      {compact}
    />
  {/snippet}
</LiveMeterTable>
