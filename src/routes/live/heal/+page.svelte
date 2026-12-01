<script lang="ts">
  import { goto } from "$app/navigation";
  import { SETTINGS } from "$lib/settings-store";
  import { liveView } from "$lib/stores/live-view-source.svelte";
  import { computePlayerRows } from "$lib/live-derived";
  import { liveHealPlayerColumns } from "$lib/column-data";
  import { collectForbiddenDamageIds } from "$lib/challenge-watch";
  import { formatNumber, t } from "$lib/i18n/index.svelte";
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
  import { BASE_RATE_KEYS, type LiveCellSpec } from "../meter-table/cell-spec";

  const CELL_SPEC: LiveCellSpec = {
    amounts: { totalDmg: null, effectiveTotal: null, dps: null, effectiveDps: null },
    rates: BASE_RATE_KEYS,
  };

  const liveData = $derived(liveView.combat);
  const forbiddenIds = $derived(
    collectForbiddenDamageIds(SETTINGS.challengeWatch.state.groups),
  );
  const rows = $derived(
    liveData ? computePlayerRows(liveData, "heal", forbiddenIds) : [],
  );
  const general = $derived(SETTINGS.live.general.state);
  const tableSettings = $derived(SETTINGS.live.tableCustomization.state);
  const sort = $derived(SETTINGS.live.sorting.healPlayers.state);
  const maxHeal = $derived(maxTotal(rows));

  // Compact rows always rank by total healing.
  const orderedRows = $derived(
    tableSettings.compactMode
      ? sortLiveRows(rows, { sortKey: "totalDmg", sortDesc: true })
      : sortLiveRows(rows, sort),
  );

  const columns = $derived(
    orderVisibleColumns(
      liveHealPlayerColumns,
      (key) => SETTINGS.live.heal.players.state[key],
      SETTINGS.live.columnOrder.healPlayers.state.order,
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
      maxHeal,
      row.dmgPct,
      general.relativeToTopHealPlayer,
    ),
  })}
  onrowclick={(row) => goto(`/live/heal/skills?entityUuid=${row.entityUuid}`)}
  compactSecondary={(row) => row.dps}
  compactSecondaryFormat={(value) => formatNumber(Math.round(value))}
>
  {#snippet identity(row, compact)}
    <LivePlayerIdentity
      player={row}
      isLocalPlayer={isLocal(row.entityUuid)}
      {compact}
    />
  {/snippet}
</LiveMeterTable>
