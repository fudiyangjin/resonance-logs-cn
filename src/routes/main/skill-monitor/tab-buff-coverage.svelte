<!--
  Buff coverage: the buffs whose uptime is tracked (recorded for history,
  optionally shown live), and the live panel's look.
-->
<script lang="ts">
  import SettingsIcon from "virtual:icons/lucide/settings-2";
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import BuffSettingsDialog from "$lib/components/buff-settings/BuffSettingsDialog.svelte";
  import PanelStyleSection from "$lib/components/hud/PanelStyleSection.svelte";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import {
    buffDefinitionMap,
    buffDisplayName,
    buffIconSrc,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import { skillBuffSettings } from "$lib/buff-settings.svelte";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import { moveWhere } from "$lib/list-ops";
  import {
    MAX_BUFF_COVERAGE_ENTRIES,
    ensureOverlayTextStyle,
    type BuffCoverageEntry,
    type BuffCoverageStyle,
  } from "$lib/settings-store";
  import {
    ensureBuffCoverageEntries,
    ensureBuffCoverageStyle,
  } from "$lib/skill-monitor-normalize";
  import {
    activeProfileOrDefault,
    editActiveSkillProfile,
  } from "$lib/skill-monitor-profile.svelte.js";

  const profile = $derived(activeProfileOrDefault());
  const entries = $derived(ensureBuffCoverageEntries(profile));
  const style = $derived(ensureBuffCoverageStyle(profile));
  const base = $derived(ensureOverlayTextStyle(profile.overlayTextStyle));
  const configuredIds = $derived(new Set(entries.map((entry) => entry.buffId)));
  const atLimit = $derived(entries.length >= MAX_BUFF_COVERAGE_ENTRIES);

  let keyword = $state("");
  const results = $derived(searchBuffs(keyword, { composites: true }));
  let settingsBuffId = $state<number | null>(null);

  const FLAGS: readonly {
    key: "showName" | "showRemaining" | "showCount" | "showStateDot" | "showProgress";
    label: MessageKey;
  }[] = [
    { key: "showName", label: "skillMonitor.buffCoverage.style.showName" },
    { key: "showRemaining", label: "skillMonitor.buffCoverage.style.showRemaining" },
    { key: "showCount", label: "skillMonitor.buffCoverage.style.showCount" },
    { key: "showStateDot", label: "skillMonitor.buffCoverage.style.showStateDot" },
    { key: "showProgress", label: "skillMonitor.buffCoverage.style.showProgress" },
  ];

  function editEntries(
    update: (entries: BuffCoverageEntry[]) => BuffCoverageEntry[],
  ) {
    editActiveSkillProfile((current) => ({
      ...current,
      buffCoverageEntries: update(ensureBuffCoverageEntries(current)),
    }));
  }

  function add(buffId: number) {
    editEntries((list) =>
      list.some((entry) => entry.buffId === buffId) ||
      list.length >= MAX_BUFF_COVERAGE_ENTRIES
        ? list
        : [
            ...list,
            {
              id: `coverage_${crypto.randomUUID()}`,
              buffId,
              label: "",
              showInLive: true,
            },
          ],
    );
  }

  function setStyle(patch: Partial<BuffCoverageStyle>) {
    editActiveSkillProfile((current) => ({
      ...current,
      buffCoverageStyle: { ...ensureBuffCoverageStyle(current), ...patch },
    }));
  }
</script>

<SettingsCard
  title={t("skillMonitor.buffCoverage.title")}
  description={t("skillMonitor.buffCoverage.description")}
>
  {#snippet actions()}
    <span class="text-muted-foreground text-xs tabular-nums">
      {t("skillMonitor.buffCoverage.list.count", {
        count: entries.length,
        max: MAX_BUFF_COVERAGE_ENTRIES,
      })}
    </span>
  {/snippet}
  <p class="text-muted-foreground text-xs">
    {t("skillMonitor.buffCoverage.list.description")}
  </p>
  <input
    type="text"
    bind:value={keyword}
    placeholder={t("skillMonitor.buffCoverage.searchPlaceholder")}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none sm:w-80"
  />
  {#if keyword.trim().length > 0}
    <BuffSearchResultGrid
      items={results}
      availableBuffMap={buffDefinitionMap()}
      onSelect={add}
      isSelected={(buffId) => configuredIds.has(buffId)}
      isDisabled={(buffId) => atLimit && !configuredIds.has(buffId)}
      getStatusLabel={(buffId) =>
        configuredIds.has(buffId)
          ? t("skillMonitor.buffCoverage.status.added")
          : null}
      getIconSrc={buffIconSrc}
      emptyMessage={t("components.buffSearchResultGrid.empty")}
    />
    {#if atLimit}
      <p class="text-xs text-amber-600 dark:text-amber-400">
        {t("skillMonitor.buffCoverage.list.limit", {
          max: MAX_BUFF_COVERAGE_ENTRIES,
        })}
      </p>
    {/if}
  {/if}
  <EntryList
    items={entries}
    key={(entry) => entry.id}
    empty={t("skillMonitor.buffCoverage.list.empty")}
  >
    {#snippet row(entry, index)}
      {@const iconSrc = buffIconSrc(entry.buffId)}
      <EntryRow
        {index}
        count={entries.length}
        onmove={(direction) =>
          editEntries((list) =>
            moveWhere(list, (item) => item.id === entry.id, direction),
          )}
        onremove={() =>
          editEntries((list) => list.filter((item) => item.id !== entry.id))}
      >
        {#if iconSrc}
          <img src={iconSrc} alt="" class="size-7 shrink-0 rounded object-contain" />
        {/if}
        <span class="text-foreground min-w-32 flex-1 truncate text-sm">
          {buffDisplayName(entry.buffId)}
          <span class="text-muted-foreground text-xs">#{entry.buffId}</span>
        </span>
        <label
          class="text-muted-foreground flex shrink-0 cursor-pointer items-center gap-2 text-xs"
        >
          <input
            type="checkbox"
            class="accent-primary"
            checked={entry.showInLive}
            onchange={(event) => {
              const showInLive = event.currentTarget.checked;
              editEntries((list) =>
                list.map((item) =>
                  item.id === entry.id ? { ...item, showInLive } : item,
                ),
              );
            }}
          />
          {t("skillMonitor.buffCoverage.entry.showInLive")}
        </label>
        <button
          type="button"
          class="border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border transition-colors"
          aria-label={t("buffSettings.settings")}
          title={t("buffSettings.settings")}
          onclick={() => (settingsBuffId = entry.buffId)}
        >
          <SettingsIcon class="h-4 w-4" aria-hidden="true" />
        </button>
      </EntryRow>
    {/snippet}
  </EntryList>
</SettingsCard>

<PanelStyleSection
  {style}
  {base}
  onchange={setStyle}
  fields={["gap", "fontSize"]}
  schemePanel="buffCoverage"
>
  {#snippet footer()}
    <div class="grid grid-cols-1 gap-2 md:grid-cols-2">
      {#each FLAGS as flag (flag.key)}
        <label
          class="border-border/60 bg-muted/20 text-foreground flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
        >
          <span>{t(flag.label)}</span>
          <input
            type="checkbox"
            class="accent-primary"
            checked={style[flag.key]}
            onchange={(event) =>
              setStyle({ [flag.key]: event.currentTarget.checked })}
          />
        </label>
      {/each}
    </div>
  {/snippet}
</PanelStyleSection>

<BuffSettingsDialog bind:buffId={settingsBuffId} page={skillBuffSettings} />
