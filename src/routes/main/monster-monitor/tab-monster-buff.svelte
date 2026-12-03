<!--
  Target buffs: the buffs watched on the boss (the ones the player applied,
  or anyone's), which show first, and the panel's look. A buff's name,
  alert and voice are set in the buff settings (⚙ opens them here).
-->
<script lang="ts">
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import BuffChip from "$lib/components/buff-settings/BuffChip.svelte";
  import BuffSettingsDialog from "$lib/components/buff-settings/BuffSettingsDialog.svelte";
  import PriorityList from "$lib/components/buff-settings/PriorityList.svelte";
  import MonitorAllSwitch from "$lib/components/monitor/MonitorAllSwitch.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import {
    buffDefinitionMap,
    buffIconSrc,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import { monsterBuffSettings } from "$lib/buff-settings.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { toggle, unique } from "$lib/list-ops";
  import {
    monsterBuffListOf,
    toggleMonsterBuff,
    type MonsterBuffList,
  } from "$lib/monster-buff-lists";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import { SETTINGS } from "$lib/settings-store";
  import MonsterPanelStyle from "./monster-panel-style.svelte";

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const pins = $derived(unique(monster.buffPriorityIds ?? []));

  let keywords = $state<Record<MonsterBuffList, string>>({
    self: "",
    global: "",
  });
  let settingsBuffId = $state<number | null>(null);

  function toggleIn(list: MonsterBuffList, buffId: number) {
    updateMonsterMonitor((state) => toggleMonsterBuff(state, buffId, list));
  }

  function statusLabel(list: MonsterBuffList, buffId: number): string | null {
    const current = monsterBuffListOf(monster, buffId);
    if (current === null) return null;
    if (current === list) {
      return list === "self"
        ? t("monsterMonitor.buffSearch.status.addedSelf")
        : t("monsterMonitor.buffSearch.status.addedGlobal");
    }
    return current === "self"
      ? t("monsterMonitor.buffSearch.status.currentSelf")
      : t("monsterMonitor.buffSearch.status.currentGlobal");
  }
</script>

{#snippet picker(list: MonsterBuffList, ids: readonly number[])}
  {@const keyword = keywords[list]}
  <input
    type="text"
    value={keyword}
    oninput={(event) =>
      (keywords = { ...keywords, [list]: event.currentTarget.value })}
    placeholder={list === "self"
      ? t("monsterMonitor.buffSearch.placeholderSelf")
      : t("monsterMonitor.buffSearch.placeholderGlobal")}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
  />
  {#if keyword.trim().length > 0}
    <BuffSearchResultGrid
      items={searchBuffs(keyword)}
      availableBuffMap={buffDefinitionMap()}
      onSelect={(buffId) => toggleIn(list, buffId)}
      isSelected={(buffId) => ids.includes(buffId)}
      getStatusLabel={(buffId) => statusLabel(list, buffId)}
      getIconSrc={buffIconSrc}
      emptyMessage={t("monsterMonitor.buffSearch.empty")}
      minColumnWidth={180}
    />
  {/if}
  {#if ids.length > 0}
    <div class="flex flex-wrap gap-2">
      {#each ids as buffId (buffId)}
        <BuffChip
          {buffId}
          pinned={pins.includes(buffId)}
          onpin={() =>
            updateMonsterMonitor((state) => ({
              buffPriorityIds: toggle(
                unique(state.buffPriorityIds ?? []),
                buffId,
              ),
            }))}
          onsettings={() => (settingsBuffId = buffId)}
          onremove={() => toggleIn(list, buffId)}
        />
      {/each}
    </div>
  {:else}
    <p class="text-muted-foreground text-xs">
      {t("monsterMonitor.buffGroups.empty")}
    </p>
  {/if}
{/snippet}

<div class="grid gap-6 xl:grid-cols-2">
  <SettingsCard
    title={t("monsterMonitor.buffGroups.self.title")}
    description={t("monsterMonitor.buffGroups.self.description")}
  >
    <MonitorAllSwitch
      checked={monster.selfAppliedMonitorAll}
      onchange={(selfAppliedMonitorAll) =>
        updateMonsterMonitor(() => ({ selfAppliedMonitorAll }))}
      label={t("monsterMonitor.buffGroups.self.monitorAll")}
      description={t("monsterMonitor.buffGroups.self.monitorAllDesc")}
    >
      <div class="space-y-3">
        {@render picker("self", monster.selfAppliedBuffIds)}
      </div>
    </MonitorAllSwitch>
  </SettingsCard>

  <SettingsCard
    title={t("monsterMonitor.buffGroups.global.title")}
    description={t("monsterMonitor.buffGroups.global.description")}
  >
    {@render picker("global", monster.monitoredBuffIds)}
  </SettingsCard>
</div>

<PriorityList
  ids={pins}
  onchange={(buffPriorityIds) =>
    updateMonsterMonitor(() => ({ buffPriorityIds }))}
/>

<MonsterPanelStyle panel="monsterBuff" />

<BuffSettingsDialog bind:buffId={settingsBuffId} page={monsterBuffSettings} />
