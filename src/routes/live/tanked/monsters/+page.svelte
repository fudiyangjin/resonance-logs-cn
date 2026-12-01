<script lang="ts">
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import type { PlayerRow } from "$lib/api";
  import {
    SETTINGS,
    DEFAULT_LIVE_TANKED_PLAYER_STATS,
    normalizeTankedPlayerColumnOrder,
  } from "$lib/settings-store";
  import { liveView } from "$lib/stores/live-view-source.svelte";
  import {
    computePlayerRows,
    computePlayerRowsFromEntities,
  } from "$lib/live-derived";
  import { buildSourceEntities } from "$lib/tanked-source-derived";
  import { liveTankedPlayerColumns } from "$lib/column-data";
  import { t } from "$lib/i18n/index.svelte";
  import {
    applyLiveSort,
    maxTotal,
    orderVisibleColumns,
    revealedClassName,
    rowBarPercent,
    sortLiveRows,
  } from "$lib/live-meter-table";
  import LiveMeterTable from "../../meter-table/LiveMeterTable.svelte";
  import { TANKED_CELL_SPEC, formatTakenPerSecond } from "../tanked-cells";

  const entityUuid = page.url.searchParams.get("entityUuid") ?? "";

  const liveData = $derived(liveView.combat);
  const currEntity = $derived(
    liveData?.entities.find((entity) => entity.entityUuid === entityUuid) ??
      null,
  );

  // The player's overall taken row drives the leading "total" entry.
  const totalRow = $derived(
    liveData
      ? (computePlayerRows(liveData, "tanked").find(
          (p) => p.entityUuid === entityUuid,
        ) ?? null)
      : null,
  );

  // One synthetic row per attacking monster template, reusing the tanked metric.
  const monsterRows = $derived.by(() => {
    if (!liveData || !currEntity) return [];
    const entities = buildSourceEntities(currEntity, currEntity.takenPerSource);
    return computePlayerRowsFromEntities(
      {
        entities,
        elapsedMs: liveData.elapsedMs,
        damageElapsedMs: liveData.damageElapsedMs,
        activeCombatTimeMs: liveData.activeCombatTimeMs,
        totalDmg: 0,
        totalHeal: 0,
        totalDmgBossOnly: 0,
      },
      "tanked",
    );
  });

  // Reuses the overview's sorting and column configuration.
  const general = $derived(SETTINGS.live.general.state);
  const tableSettings = $derived(SETTINGS.live.tableCustomization.state);
  const sort = $derived(SETTINGS.live.sorting.tankedPlayers.state);
  const compact = $derived(
    tableSettings.compactMode && tableSettings.compactIncludeDetails,
  );
  const maxTaken = $derived(maxTotal(monsterRows));
  const rows = $derived.by((): PlayerRow[] => {
    const ordered = compact
      ? sortLiveRows(monsterRows, { sortKey: "totalDmg", sortDesc: true })
      : sortLiveRows(monsterRows, sort);
    return totalRow ? [totalRow, ...ordered] : ordered;
  });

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

  // Every row uses the viewed player's class color, like the overview.
  const glowClassName = $derived(
    totalRow
      ? revealedClassName(
          totalRow.className,
          liveData?.localPlayerUuid != null &&
            totalRow.entityUuid === liveData.localPlayerUuid,
          general.showYourName,
          general.showOthersName,
        )
      : "",
  );

  function openSkills(monsterKey: string) {
    goto(
      `/live/tanked/skills?entityUuid=${entityUuid}&monsterId=${monsterKey}`,
    );
  }
</script>

<svelte:window oncontextmenu={() => window.history.back()} />

<LiveMeterTable
  {rows}
  {columns}
  firstHeader={t("live.tanked.monsters.title")}
  {sort}
  onsort={(key) => applyLiveSort(sort, key)}
  {compact}
  cellSpec={TANKED_CELL_SPEC}
  shorten={general.shortenTps}
  bar={(row) => ({
    className: glowClassName,
    classSpecName: totalRow?.classSpecName ?? "",
    percentage:
      row === totalRow
        ? 100
        : rowBarPercent(
            row.totalDmg,
            maxTaken,
            row.dmgPct,
            general.relativeToTopTankedPlayer,
          ),
  })}
  onrowclick={(row) => openSkills(row === totalRow ? "total" : row.entityUuid)}
  compactSecondary={(row) => row.dps}
  compactSecondaryFormat={formatTakenPerSecond}
  compactTotalOnly={(row) => row === totalRow}
  rowKey={(row) => (row === totalRow ? "total" : row.entityUuid)}
>
  {#snippet identity(row, isCompact)}
    <span
      class="truncate font-medium {isCompact ? 'min-w-0 flex-1' : ''}"
      style="color: {SETTINGS.live.appearance.state.themeColors.tableTextColor};"
      >{row === totalRow ? t("history.detail.target.total") : row.name}</span
    >
  {/snippet}
</LiveMeterTable>
