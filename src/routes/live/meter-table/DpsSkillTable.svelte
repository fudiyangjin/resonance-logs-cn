<script lang="ts">
  import { groupSkillsByRecount } from "$lib/config/recount-table";
  import type { HistoryEntity } from "$lib/history-derived";
  import LiveGroupedSkillTable from "$lib/components/live-grouped-skill-table.svelte";
  import { visibleMeterColumns } from "$lib/meter-display-settings";
  import { meterAppearance, meterTableStyle } from "$lib/meter-drafts.svelte";
  import { applyLiveSort, revealedClassName } from "$lib/live-meter-table";
  import { resolveColumnLabel } from "$lib/column-labels";
  import { SETTINGS } from "$lib/settings-store";
  import { formatNumber, t } from "$lib/i18n/index.svelte";
  type Entity = Pick<
    HistoryEntity,
    "className" | "classSpecName" | "damage" | "dmgSkills"
  >;
  let {
    entity,
    elapsedSecs,
    local,
    preview = false,
  }: {
    entity: Entity | undefined;
    elapsedSecs: number;
    local: boolean;
    preview?: boolean;
  } = $props();
  const general = $derived(SETTINGS.live.general.state);
  const tableSettings = meterTableStyle();
  const appearance = meterAppearance();
  let sampleSort = $state({ sortKey: "totalDmg", sortDesc: true });
  const sort = $derived(
    preview ? sampleSort : SETTINGS.live.sorting.dpsSkills.state,
  );
  const groups = $derived(
    entity
      ? groupSkillsByRecount(entity.dmgSkills, elapsedSecs, entity.damage.total)
      : { groups: [], ungrouped: [] },
  );
</script>

<LiveGroupedSkillTable
  groupedSkills={groups}
  visibleColumns={visibleMeterColumns("live", "dpsSkills")}
  firstColumnHeader={resolveColumnLabel(
    SETTINGS.live.columnLabels.state.live.skills.first,
    t("live.table.skill"),
  )}
  sortKey={sort.sortKey}
  sortDesc={sort.sortDesc}
  onSort={(key) => applyLiveSort(sort, key)}
  {tableSettings}
  customThemeColors={appearance().themeColors}
  abbreviatedDecimalPlaces={general.abbreviatedDecimalPlaces}
  abbreviationStyle={general.abbreviationStyle}
  glowClassName={revealedClassName(
    entity?.className ?? "",
    local,
    general.showYourName,
    general.showOthersName,
  )}
  classSpecName={entity?.classSpecName ?? ""}
  relativeToTop={general.relativeToTopDPSSkill}
  shortenValues={general.shortenDps}
  formatRateValue={(value) => formatNumber(Math.round(value))}
  compactMode={tableSettings.compactMode && tableSettings.compactIncludeDetails}
/>
