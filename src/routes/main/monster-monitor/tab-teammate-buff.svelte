<script lang="ts">
  import SettingsIcon from "virtual:icons/lucide/settings-2";
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import BuffSettingsDialog from "$lib/components/buff-settings/BuffSettingsDialog.svelte";
  import { monsterBuffSettings } from "$lib/buff-settings.svelte";
  import ColorField from "$lib/components/ColorField.svelte";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import {
    buffDefinitionMap,
    buffDisplayName,
    buffIconSrc,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import {
    getBuffCategoryDefinitions,
    getBuffCategoryLabel,
    type BuffCategoryKey,
  } from "$lib/config/buff-name-table";
  import { t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import { moveItem } from "$lib/list-ops";
  import { resolveMonsterPanelStyle } from "$lib/monster-panel-styles";
  import {
    SETTINGS,
    isTeammateDeadRowPlacement,
    type TeammateBuffColumnKey,
    type TeammateBuffColumnStyle,
  } from "$lib/settings-store";
  import {
    orderedTeammateColumns,
    patchTeammateColumns,
    resolveTeammateColumnColors,
    syncTeammateColumnOrder,
    withTeammateBuffColumnStyle,
  } from "$lib/teammate-buff-columns";
  import MonsterPanelStyle from "./monster-panel-style.svelte";
  import TeammateColumnColors from "./teammate-column-colors.svelte";

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const buffIds = $derived(monster.teammateBuffIds ?? []);
  const categories = $derived(monster.teammateBuffCategories ?? []);
  const columns = $derived(orderedTeammateColumns(monster));
  const panelColors = $derived.by(() => {
    const style = resolveMonsterPanelStyle(monster, "teammate");
    return { progressColor: style.progressColor, valueColor: style.valueColor };
  });
  const categoryDefinitions = getBuffCategoryDefinitions();

  let keyword = $state("");
  let settingsBuffId = $state<number | null>(null);
  const results = $derived(searchBuffs(keyword));

  function toggleBuff(buffId: number) {
    updateMonsterMonitor((state) => {
      const current = state.teammateBuffIds ?? [];
      return patchTeammateColumns(state, {
        teammateBuffIds: current.includes(buffId)
          ? current.filter((id) => id !== buffId)
          : [...current, buffId],
      });
    });
  }

  function toggleCategory(categoryKey: BuffCategoryKey) {
    updateMonsterMonitor((state) => {
      const current = state.teammateBuffCategories ?? [];
      return patchTeammateColumns(state, {
        teammateBuffCategories: current.includes(categoryKey)
          ? current.filter((key) => key !== categoryKey)
          : [...current, categoryKey],
      });
    });
  }

  function moveColumn(key: TeammateBuffColumnKey, to: number) {
    updateMonsterMonitor((state) => ({
      teammateBuffColumnOrder: moveItem(syncTeammateColumnOrder(state), key, to),
    }));
  }

  /** `null` resets the column to the panel colors. */
  function setColumnStyle(
    key: TeammateBuffColumnKey,
    patch: TeammateBuffColumnStyle | null,
  ) {
    updateMonsterMonitor((state) => ({
      teammateBuffColumnStyles: withTeammateBuffColumnStyle(
        state.teammateBuffColumnStyles,
        key,
        patch,
      ),
    }));
  }
</script>

<SettingsCard title={t("monsterMonitor.teammate.title")}>
  <div class="flex flex-wrap gap-2">
    {#each categoryDefinitions as category (category.key)}
      {@const selected = categories.includes(category.key)}
      <button
        type="button"
        class="cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition-colors {selected
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
        aria-pressed={selected}
        onclick={() => toggleCategory(category.key)}
      >
        {category.label} ({category.count})
      </button>
    {/each}
  </div>
  <input
    type="text"
    bind:value={keyword}
    placeholder={t("monsterMonitor.teammate.placeholder")}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
  />
  {#if keyword.trim().length > 0}
    <BuffSearchResultGrid
      items={results}
      availableBuffMap={buffDefinitionMap()}
      onSelect={toggleBuff}
      isSelected={(buffId) => buffIds.includes(buffId)}
      getStatusLabel={(buffId) =>
        buffIds.includes(buffId)
          ? t("monsterMonitor.buffSearch.status.addedTeammate")
          : null}
      getIconSrc={buffIconSrc}
      emptyMessage={t("monsterMonitor.teammate.emptySearch")}
    />
  {/if}

  <h3 class="text-foreground text-sm font-medium">
    {t("monsterMonitor.teammate.groupTitle")}
  </h3>
  <EntryList
    items={columns}
    key={(column) => column.key}
    empty={t("monsterMonitor.buffGroups.empty")}
    onreorder={(column, to) => moveColumn(column.key, to)}
  >
    {#snippet row(column)}
      <EntryRow
        onremove={() =>
          column.kind === "buff"
            ? toggleBuff(column.buffId)
            : toggleCategory(column.categoryKey)}
      >
        {#if column.kind === "buff"}
          {@const iconSrc = buffIconSrc(column.buffId)}
          {#if iconSrc}
            <img
              src={iconSrc}
              alt=""
              class="bg-muted/20 h-8 w-8 shrink-0 rounded object-contain"
            />
          {/if}
        {/if}
        <span class="text-foreground min-w-0 flex-1 truncate text-sm">
          {column.kind === "buff"
            ? buffDisplayName(column.buffId)
            : getBuffCategoryLabel(column.categoryKey)}
        </span>
        {#if column.kind === "buff"}
          <button
            type="button"
            class="border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border transition-colors"
            aria-label={t("buffSettings.settings")}
            title={t("buffSettings.settings")}
            onclick={() => (settingsBuffId = column.buffId)}
          >
            <SettingsIcon class="h-4 w-4" aria-hidden="true" />
          </button>
        {/if}
        <TeammateColumnColors
          colors={resolveTeammateColumnColors(
            monster.teammateBuffColumnStyles,
            column.key,
            panelColors,
          )}
          customized={monster.teammateBuffColumnStyles?.[column.key] !==
            undefined}
          onChange={(patch) => setColumnStyle(column.key, patch)}
          onReset={() => setColumnStyle(column.key, null)}
        />
      </EntryRow>
    {/snippet}
  </EntryList>
</SettingsCard>

<BuffSettingsDialog bind:buffId={settingsBuffId} page={monsterBuffSettings} />

<MonsterPanelStyle panel="teammate">
  {#snippet extraFields(style, setStyle)}
    <label class="flex flex-col gap-1.5 text-xs">
      <span class="text-muted-foreground"
        >{t("monsterMonitor.teammate.layout")}</span
      >
      <select
        class="border-border/60 bg-background/60 text-foreground focus:border-primary rounded-md border px-2 py-1.5 text-sm outline-none"
        value={style.layoutMode}
        onchange={(e) =>
          setStyle({
            layoutMode:
              e.currentTarget.value === "compact" ? "compact" : "matrix",
          })}
      >
        <option value="matrix"
          >{t("monsterMonitor.teammate.layout.matrix")}</option
        >
        <option value="compact"
          >{t("monsterMonitor.teammate.layout.compact")}</option
        >
      </select>
    </label>
    <RangeField
      label={t("monsterMonitor.style.rowHeight")}
      value={style.rowHeight}
      min={16}
      max={48}
      onchange={(rowHeight) => setStyle({ rowHeight })}
    />
    <RangeField
      label={t("monsterMonitor.style.nameColumnWidth")}
      value={style.nameColumnWidth}
      min={32}
      max={240}
      onchange={(nameColumnWidth) => setStyle({ nameColumnWidth })}
    />
    {#if style.layoutMode === "matrix"}
      <RangeField
        label={t("monsterMonitor.style.buffColumnWidth")}
        value={style.buffColumnWidth}
        min={36}
        max={140}
        onchange={(buffColumnWidth) => setStyle({ buffColumnWidth })}
      />
    {/if}
    <label class="flex flex-col gap-1.5 text-xs">
      <span class="text-muted-foreground">
        {t("monsterMonitor.style.deadRowPlacement")}
      </span>
      <select
        class="border-border/60 bg-background/60 text-foreground focus:border-primary rounded-md border px-2 py-1.5 text-sm outline-none"
        value={style.deadRowPlacement}
        onchange={(event) => {
          const placement = event.currentTarget.value;
          if (isTeammateDeadRowPlacement(placement)) {
            setStyle({ deadRowPlacement: placement });
          }
        }}
      >
        <option value="last">
          {t("monsterMonitor.style.deadRowPlacement.last")}
        </option>
        <option value="first">
          {t("monsterMonitor.style.deadRowPlacement.first")}
        </option>
        <option value="keep">
          {t("monsterMonitor.style.deadRowPlacement.keep")}
        </option>
      </select>
    </label>
  {/snippet}
  {#snippet extraColors(style, setStyle)}
    <ColorField
      label={t("monsterMonitor.style.deadNameColor")}
      value={style.deadNameColor}
      onchange={(deadNameColor) => setStyle({ deadNameColor })}
    />
  {/snippet}
  {#snippet footer(style, setStyle)}
    <label
      class="border-border/60 bg-muted/20 flex cursor-pointer items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
    >
      <span class="space-y-0.5">
        <span class="text-muted-foreground block">
          {t("monsterMonitor.style.preciseTimer")}
        </span>
        <span class="text-muted-foreground/70 block">
          {t("monsterMonitor.style.preciseTimerHint")}
        </span>
      </span>
      <input
        type="checkbox"
        class="accent-primary"
        checked={style.preciseTimer}
        onchange={(event) =>
          setStyle({ preciseTimer: event.currentTarget.checked })}
      />
    </label>
  {/snippet}
</MonsterPanelStyle>
