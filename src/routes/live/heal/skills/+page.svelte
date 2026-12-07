<script lang="ts">
  import { page } from "$app/state";
  import { settings, SETTINGS } from "$lib/settings-store";
  import { liveView } from "$lib/stores/live-view-source.svelte";
  import { computePlayerRows } from "$lib/live-derived";
  import {
    groupSkillsByRecount,
    type RecountGroup,
    type SkillDisplayRow,
  } from "$lib/config/recount-table";
  import LiveGroupedSkillTable from "$lib/components/live-grouped-skill-table.svelte";
  import { visibleMeterColumns } from "$lib/meter-display-settings";
  import { applyLiveSort, revealedClassName } from "$lib/live-meter-table";
  import { formatNumber } from "$lib/i18n/index.svelte";
  import { ipcNumber } from "$lib/ipc-decimal";

  const entityUuid = $derived(page.url.searchParams.get("entityUuid") ?? "");
  const emptyGroupedSkills = {
    groups: [] as RecountGroup[],
    ungrouped: [] as SkillDisplayRow[],
  };

  let liveData = $derived(liveView.combat);
  let healPlayers = $derived(
    liveData ? computePlayerRows(liveData, "heal") : [],
  );
  let currPlayer = $derived(
    healPlayers.find((player) => player.entityUuid === entityUuid),
  );
  let currEntity = $derived(
    liveData?.entities.find((entity) => entity.entityUuid === entityUuid) ??
      null,
  );
  let elapsedSecs = $derived(ipcNumber(liveData?.elapsedMs) / 1000);

  let groupedSkills = $derived(
    currEntity
      ? groupSkillsByRecount(
          currEntity.healSkills,
          elapsedSecs,
          currEntity.healing.total,
        )
      : emptyGroupedSkills,
  );

  let SETTINGS_YOUR_NAME = $derived(settings.state.live.general.showYourName);
  let SETTINGS_OTHERS_NAME = $derived(
    settings.state.live.general.showOthersName,
  );

  let tableSettings = $derived(SETTINGS.live.tableCustomization.state);
  let abbreviatedDecimalPlaces = $derived(
    SETTINGS.live.general.state.abbreviatedDecimalPlaces ?? 1,
  );
  let abbreviationStyle = $derived(
    SETTINGS.live.general.state.abbreviationStyle,
  );
  let customThemeColors = $derived(SETTINGS.live.appearance.state.themeColors);

  let sortKey = $derived(SETTINGS.live.sorting.healSkills.state.sortKey);
  let sortDesc = $derived(SETTINGS.live.sorting.healSkills.state.sortDesc);

  function handleSort(key: string) {
    applyLiveSort(SETTINGS.live.sorting.healSkills.state, key);
  }

  const visibleSkillColumns = $derived(
    visibleMeterColumns("live", "healSkills"),
  );

  const glowClassName = $derived(
    revealedClassName(
      currPlayer?.className ?? "",
      !!currPlayer && currPlayer.entityUuid === liveData?.localPlayerUuid,
      SETTINGS_YOUR_NAME,
      SETTINGS_OTHERS_NAME,
    ),
  );

  function formatRateValue(value: number) {
    return formatNumber(value, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }
</script>

<svelte:window oncontextmenu={() => window.history.back()} />

<LiveGroupedSkillTable
  {groupedSkills}
  visibleColumns={visibleSkillColumns}
  {sortKey}
  {sortDesc}
  onSort={handleSort}
  {tableSettings}
  {customThemeColors}
  {abbreviatedDecimalPlaces}
  {abbreviationStyle}
  {glowClassName}
  classSpecName={currPlayer?.classSpecName ?? ""}
  relativeToTop={SETTINGS.live.general.state.relativeToTopHealSkill}
  shortenValues={SETTINGS.live.general.state.shortenDps}
  {formatRateValue}
  compactMode={tableSettings.compactMode && tableSettings.compactIncludeDetails}
  compactPrimaryKey="totalDmg"
  compactSecondaryKey="dps"
/>
