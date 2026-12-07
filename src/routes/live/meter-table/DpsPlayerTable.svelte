<script lang="ts">
  import type { PlayerRow } from "$lib/api";
  import { visibleMeterColumns } from "$lib/meter-display-settings";
  import { meterTableStyle } from "$lib/meter-drafts.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import { formatNumber, t } from "$lib/i18n/index.svelte";
  import { resolveColumnLabel } from "$lib/column-labels";
  import {
    applyLiveSort,
    maxTotal,
    revealedClassName,
    rowBarPercent,
    sortLiveRows,
  } from "$lib/live-meter-table";
  import LiveMeterTable from "./LiveMeterTable.svelte";
  import LivePlayerIdentity from "./LivePlayerIdentity.svelte";
  import { BASE_RATE_KEYS, type LiveCellSpec } from "./cell-spec";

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

  let {
    rows,
    localPlayerUuid,
    onrowclick,
    preview = false,
  }: {
    rows: PlayerRow[];
    localPlayerUuid?: string | null | undefined;
    onrowclick?: (row: PlayerRow) => void;
    preview?: boolean;
  } = $props();
  let sampleSort = $state({ sortKey: "totalDmg", sortDesc: true });
  const general = $derived(SETTINGS.live.general.state);
  const tableSettings = meterTableStyle();
  const sort = $derived(
    preview ? sampleSort : SETTINGS.live.sorting.dpsPlayers.state,
  );
  const maxDamage = $derived(maxTotal(rows));

  // Compact rows always rank by total damage.
  const orderedRows = $derived(
    tableSettings.compactMode
      ? sortLiveRows(rows, { sortKey: "totalDmg", sortDesc: true })
      : sortLiveRows(rows, sort),
  );

  const columns = $derived(visibleMeterColumns("live", "dpsPlayers"));

  function isLocal(entityUuid: string): boolean {
    return localPlayerUuid != null && entityUuid === localPlayerUuid;
  }
</script>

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
  {onrowclick}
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
