<!--
  A monitor page's buff settings: one row per buff the page uses, labelled
  with where it shows; a row opens the editor in place. One search box
  filters the rows and also finds any other buff, whose name (and icon) can
  be set without showing it; buffs that only carry a name or icon of their
  own are listed apart so they can be found and reset.
-->
<script lang="ts" module>
  export type BuffUsageLabel = { label: string; muted?: boolean };
  export type BuffSettingsRow = { buffId: number; usages: BuffUsageLabel[] };
</script>

<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import {
    buffDefinitionMap,
    buffDisplayName,
    buffIconSrc,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import {
    buffCustomName,
    hasBuffIconOverride,
    type BuffSettingsPage,
  } from "$lib/buff-settings.svelte";
  import { ensureBuffIconOverrides } from "$lib/buff-icons";
  import { t } from "$lib/i18n/index.svelte";
  import { unique } from "$lib/list-ops";
  import { SETTINGS, ensureBuffAliases } from "$lib/settings-store";
  import { subjectHasBindings } from "$lib/voice-binding-subject.svelte.js";
  import BuffSettingsEditor from "./BuffSettingsEditor.svelte";

  interface Props {
    page: BuffSettingsPage;
    title: string;
    description: string;
    /** The buffs the page uses or holds settings for, in display order. */
    rows: readonly BuffSettingsRow[];
    /** Shown above the list (e.g. the categories monitored as a whole). */
    note?: string | undefined;
    /** Whether lookups also find composite buffs. */
    composites?: boolean | undefined;
  }

  let {
    page,
    title,
    description,
    rows,
    note,
    composites = false,
  }: Props = $props();

  let query = $state("");
  /** Buffs looked up this visit, listed until the page is left. */
  const opened = new SvelteSet<number>();
  const expanded = new SvelteSet<number>();

  const allRows = $derived.by((): BuffSettingsRow[] => {
    const listed = new Set(rows.map((row) => row.buffId));
    return [
      ...rows,
      ...[...opened]
        .filter((buffId) => !listed.has(buffId))
        .map((buffId) => ({ buffId, usages: [] })),
    ];
  });

  const needle = $derived(query.trim().toLowerCase());

  const shownRows = $derived(
    needle
      ? allRows.filter(
          (row) =>
            String(row.buffId).includes(needle) ||
            buffDisplayName(row.buffId).toLowerCase().includes(needle),
        )
      : allRows,
  );

  /** Buffs with only a name or icon of their own, used nowhere here. */
  const otherCustomized = $derived.by(() => {
    const listed = new Set(allRows.map((row) => row.buffId));
    return unique([
      ...Object.keys(
        ensureBuffAliases(SETTINGS.skillMonitor.state.buffAliases),
      ),
      ...(page.icons
        ? Object.keys(
            ensureBuffIconOverrides(
              SETTINGS.skillMonitor.state.buffIconOverrides,
            ),
          )
        : []),
    ])
      .map(Number)
      .filter((buffId) => Number.isFinite(buffId) && !listed.has(buffId))
      .sort((left, right) => left - right);
  });

  /** Matches of the query not already a row. */
  const results = $derived.by(() => {
    if (!needle) return [];
    const listed = new Set(allRows.map((row) => row.buffId));
    return searchBuffs(query, { composites }).filter(
      (item) => !listed.has(item.baseId),
    );
  });

  function open(buffId: number) {
    opened.add(buffId);
    expanded.add(buffId);
    query = "";
  }

  function badges(buffId: number): string[] {
    const subject = page.voiceSubject(buffId);
    return [
      ...(buffCustomName(buffId) && buffId > 0
        ? [t("buffSettings.badge.name")]
        : []),
      ...(page.icons && hasBuffIconOverride(buffId)
        ? [t("buffSettings.badge.icon")]
        : []),
      ...(page.alert(buffId) ? [t("buffSettings.badge.alert")] : []),
      ...(subject && subjectHasBindings(subject)
        ? [t("buffSettings.badge.voice")]
        : []),
    ];
  }
</script>

{#snippet buffRow(row: BuffSettingsRow)}
  {@const iconSrc = buffIconSrc(row.buffId)}
  <EntryRow
    detailsLabel={t("buffSettings.settings")}
    detailsActive={badges(row.buffId).length > 0}
    bind:expanded={
      () => expanded.has(row.buffId),
      (open) => (open ? expanded.add(row.buffId) : expanded.delete(row.buffId))
    }
  >
    {#if iconSrc}
      <img
        src={iconSrc}
        alt=""
        class="bg-muted/20 size-8 shrink-0 rounded object-contain"
      />
    {:else}
      <span class="bg-muted/30 size-8 shrink-0 rounded"></span>
    {/if}
    <div class="min-w-40 flex-1">
      <div class="text-foreground truncate text-sm">
        {buffDisplayName(row.buffId)}
        <span class="text-muted-foreground text-xs">#{row.buffId}</span>
      </div>
      <div class="flex flex-wrap gap-1 pt-0.5">
        {#each row.usages as usage, index (index)}
          <span
            class="rounded border px-1.5 text-[11px] {usage.muted
              ? 'border-border/40 text-muted-foreground/70'
              : 'border-border/60 text-muted-foreground'}"
          >
            {usage.label}
          </span>
        {/each}
        {#each badges(row.buffId) as badge (badge)}
          <span
            class="border-primary/40 bg-primary/10 text-primary rounded border px-1.5 text-[11px]"
          >
            {badge}
          </span>
        {/each}
      </div>
    </div>
    {#snippet details()}
      <BuffSettingsEditor buffId={row.buffId} {page} />
    {/snippet}
  </EntryRow>
{/snippet}

<SettingsCard {title} {description}>
  {#if note}
    <p class="text-muted-foreground text-xs">{note}</p>
  {/if}
  <input
    type="text"
    bind:value={query}
    placeholder={t(
      page.icons ? "buffSettings.search" : "buffSettings.searchNameOnly",
    )}
    aria-label={t(
      page.icons ? "buffSettings.search" : "buffSettings.searchNameOnly",
    )}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
  />
  {#if !needle || shownRows.length > 0}
    <EntryList
      items={shownRows}
      key={(row) => row.buffId}
      empty={t("buffSettings.empty")}
    >
      {#snippet row(item)}
        {@render buffRow(item)}
      {/snippet}
    </EntryList>
  {/if}
  {#if needle}
    <div class="space-y-2">
      <p class="text-muted-foreground text-xs">
        {t("buffSettings.otherResults")}
      </p>
      <BuffSearchResultGrid
        items={results}
        availableBuffMap={buffDefinitionMap()}
        onSelect={open}
        getIconSrc={buffIconSrc}
        emptyMessage={t("components.buffSearchResultGrid.empty")}
      />
    </div>
  {/if}
</SettingsCard>

{#if otherCustomized.length > 0}
  <SettingsCard
    title={t("buffSettings.customized.title", {
      count: otherCustomized.length,
    })}
    description={t("buffSettings.customized.description")}
    collapsible
  >
    <div class="space-y-2">
      {#each otherCustomized as buffId (buffId)}
        {@render buffRow({ buffId, usages: [] })}
      {/each}
    </div>
  </SettingsCard>
{/if}
