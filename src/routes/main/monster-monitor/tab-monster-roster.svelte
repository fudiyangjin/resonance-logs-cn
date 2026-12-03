<script lang="ts">
  import { onMount } from "svelte";
  import XIcon from "virtual:icons/lucide/x";
  import IdSearchResultGrid, {
    type IdSearchResultItem,
  } from "$lib/components/IdSearchResultGrid.svelte";
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import {
    commands,
    type RecentRosterMonster,
    type RosterMonsterKind,
  } from "$lib/bindings";
  import {
    resolveMonsterName,
    resolveMonsterType,
    resolveSceneName,
  } from "$lib/config/game-names";
  import { searchMonsters } from "$lib/config/monster-search";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import {
    blockRosterMonster,
    ensureRosterBlockedMonsterIds,
    isRosterPresetBlock,
    MAX_ROSTER_NORMAL_ROWS,
    MAX_ROSTER_PANEL_WIDTH,
    MIN_ROSTER_PANEL_WIDTH,
    normalizeMonsterRosterOptions,
    unblockRosterMonster,
  } from "$lib/monster-roster-settings";
  import { abbreviateNumber } from "$lib/number-format";
  import { SETTINGS, type MonsterRosterOptions } from "$lib/settings-store";
  import MonsterPanelStyle from "./monster-panel-style.svelte";
  import RosterSkillWatch from "./roster-skill-watch.svelte";

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const options = $derived(normalizeMonsterRosterOptions(monster.roster));
  /** The player's own blocks; the developer presets are never shown. */
  const blockedIds = $derived(
    ensureRosterBlockedMonsterIds(monster.rosterBlockedMonsterIds),
  );
  const blockedSet = $derived(new Set(blockedIds));
  const abbreviationStyle = $derived(
    SETTINGS.live.general.state.abbreviationStyle,
  );

  let recent = $state.raw<RecentRosterMonster[]>([]);
  let searchKeyword = $state("");

  function setOptions(patch: Partial<MonsterRosterOptions>) {
    updateMonsterMonitor((state) => ({
      roster: normalizeMonsterRosterOptions({
        ...normalizeMonsterRosterOptions(state.roster),
        ...patch,
      }),
    }));
  }

  // The block list is global (outside the profile mirror): it survives
  // profile switches and is never exported with a loadout.
  function editBlocked(update: (ids: number[]) => number[]) {
    updateMonsterMonitor((state) => ({
      rosterBlockedMonsterIds: update(
        ensureRosterBlockedMonsterIds(state.rosterBlockedMonsterIds),
      ),
    }));
  }

  function kindOfType(monsterType: number | null): RosterMonsterKind {
    if (monsterType === 2) return "boss";
    if (monsterType === 1) return "elite";
    return "normal";
  }

  function kindLabel(kind: RosterMonsterKind): string {
    return t(`monsterOverlay.roster.kind.${kind}`);
  }

  // Presets are hidden anyway and stay out of the block lists.
  const recentItems = $derived(
    recent
      .filter((item) => !isRosterPresetBlock(item.monsterId))
      .map(
        (item): IdSearchResultItem => ({
          key: String(item.monsterId),
          name: resolveMonsterName(item.monsterId),
          detail: [
            kindLabel(item.kind),
            abbreviateNumber(item.maxHp, 1, abbreviationStyle),
            item.sceneId === null ? null : resolveSceneName(item.sceneId),
          ]
            .filter((part) => part)
            .join(" · "),
        }),
      ),
  );

  const searchItems = $derived(
    searchMonsters(searchKeyword, getLocale())
      .filter((item) => !isRosterPresetBlock(item.monsterId))
      .map(
        (item): IdSearchResultItem => ({
          key: String(item.monsterId),
          name: item.name ?? `#${item.monsterId}`,
          detail: `#${item.monsterId} · ${kindLabel(kindOfType(item.monsterType))}`,
        }),
      ),
  );

  async function refreshRecent() {
    try {
      recent = await commands.getMonsterRosterRecent();
    } catch (error) {
      console.error("[monster-roster] recent monsters failed", error);
    }
  }

  onMount(() => {
    void refreshRecent();
  });

  const buttonClass =
    "border-border/60 text-foreground hover:bg-muted/50 cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors";
</script>

<SettingsCard
  title={t("monsterMonitor.roster.displayTitle")}
  description={t("monsterMonitor.roster.displayDescription")}
>
  <div class="grid gap-4 md:grid-cols-2">
    <RangeField
      label={t("monsterMonitor.roster.normalRows")}
      value={options.normalRows}
      min={0}
      max={MAX_ROSTER_NORMAL_ROWS}
      unit=""
      hint={t("monsterMonitor.roster.normalRowsHint")}
      onchange={(normalRows) => setOptions({ normalRows })}
    />
    <label class="flex flex-col gap-1.5 text-xs">
      <span class="text-muted-foreground">
        {t("monsterMonitor.roster.hpSortDirection")}
      </span>
      <select
        class="border-border/60 bg-background/60 text-foreground focus:border-primary rounded-md border px-2 py-1.5 text-sm outline-none"
        value={options.hpSortDirection}
        onchange={(event) => {
          const hpSortDirection = event.currentTarget.value;
          if (hpSortDirection === "asc" || hpSortDirection === "desc") {
            setOptions({ hpSortDirection });
          }
        }}
      >
        <option value="desc">
          {t("monsterMonitor.roster.hpSortDescending")}
        </option>
        <option value="asc">{t("monsterMonitor.roster.hpSortAscending")}</option
        >
      </select>
    </label>
  </div>

  <div class="space-y-1">
    <SettingsSwitch
      label={t("monsterMonitor.roster.tankMode")}
      description={t("monsterMonitor.roster.tankModeDesc")}
      checked={options.tankMode}
      onCheckedChange={(tankMode) => setOptions({ tankMode })}
    />
    <SettingsSwitch
      label={t("monsterMonitor.roster.notAttackingMeFirst")}
      description={t("monsterMonitor.roster.notAttackingMeFirstDesc")}
      checked={options.notAttackingMeFirst}
      onCheckedChange={(notAttackingMeFirst) =>
        setOptions({ notAttackingMeFirst })}
    />
    <SettingsSwitch
      label={t("monsterMonitor.roster.showHpValue")}
      checked={options.showHpValue}
      onCheckedChange={(showHpValue) => setOptions({ showHpValue })}
    />
    <SettingsSwitch
      label={t("monsterMonitor.roster.showDistance")}
      description={t("monsterMonitor.roster.showDistanceDesc")}
      checked={options.showDistance}
      onCheckedChange={(showDistance) => setOptions({ showDistance })}
    />
  </div>
</SettingsCard>

<RosterSkillWatch {recent} onRefresh={() => void refreshRecent()} />

<SettingsCard
  title={t("monsterMonitor.roster.blockTitle")}
  description={t("monsterMonitor.roster.blockDescription")}
>
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-foreground text-sm font-medium">
        {t("monsterMonitor.roster.recentTitle")}
      </h3>
      <button
        type="button"
        class={buttonClass}
        onclick={() => void refreshRecent()}
      >
        {t("monsterMonitor.roster.refresh")}
      </button>
    </div>
    <p class="text-muted-foreground text-xs">
      {t("monsterMonitor.roster.recentDescription")}
    </p>
    <IdSearchResultGrid
      items={recentItems}
      onSelect={(key) =>
        editBlocked((ids) => blockRosterMonster(ids, Number(key)))}
      isAdded={(key) => blockedSet.has(Number(key))}
      addedLabel={t("monsterMonitor.roster.blocked")}
      emptyMessage={t("monsterMonitor.roster.recentEmpty")}
    />
  </div>

  <div class="space-y-2">
    <h3 class="text-foreground text-sm font-medium">
      {t("monsterMonitor.roster.searchTitle")}
    </h3>
    <input
      type="text"
      bind:value={searchKeyword}
      placeholder={t("monsterMonitor.roster.searchPlaceholder")}
      class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
    />
    {#if searchKeyword.trim().length > 0}
      <IdSearchResultGrid
        items={searchItems}
        onSelect={(key) =>
          editBlocked((ids) => blockRosterMonster(ids, Number(key)))}
        isAdded={(key) => blockedSet.has(Number(key))}
        addedLabel={t("monsterMonitor.roster.blocked")}
        emptyMessage={t("monsterMonitor.roster.searchEmpty")}
      />
    {/if}
  </div>

  <div class="border-border/40 space-y-2 border-t pt-3">
    <h3 class="text-foreground text-sm font-medium">
      {t("monsterMonitor.roster.blockedTitle")}
    </h3>
    {#if blockedIds.length === 0}
      <p class="text-muted-foreground text-sm">
        {t("monsterMonitor.roster.blockedEmpty")}
      </p>
    {:else}
      <div class="flex flex-wrap gap-2">
        {#each blockedIds as monsterId (monsterId)}
          <span
            class="border-border/60 bg-muted/20 inline-flex items-center gap-2 rounded-md border py-1 pr-1 pl-2.5 text-sm"
          >
            <span class="text-foreground">{resolveMonsterName(monsterId)}</span>
            <span class="text-muted-foreground text-xs">
              #{monsterId} · {kindLabel(
                kindOfType(resolveMonsterType(monsterId)),
              )}
            </span>
            <button
              type="button"
              class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive flex h-6 w-6 cursor-pointer items-center justify-center rounded transition-colors"
              aria-label={t("monsterMonitor.roster.unblock")}
              title={t("monsterMonitor.roster.unblock")}
              onclick={() =>
                editBlocked((ids) => unblockRosterMonster(ids, monsterId))}
            >
              <XIcon class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </span>
        {/each}
      </div>
    {/if}
  </div>
</SettingsCard>

<MonsterPanelStyle panel="roster">
  {#snippet extraFields(style, setStyle)}
    <RangeField
      label={t("monsterMonitor.roster.panelWidth")}
      value={style.width}
      min={MIN_ROSTER_PANEL_WIDTH}
      max={MAX_ROSTER_PANEL_WIDTH}
      hint={t("monsterMonitor.roster.panelWidthHint")}
      onchange={(width) => setStyle({ width })}
    />
  {/snippet}
</MonsterPanelStyle>
