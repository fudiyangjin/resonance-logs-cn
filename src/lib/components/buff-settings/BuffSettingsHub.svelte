<!--
  A monitor page's buff settings: one row per buff the page uses, labelled
  with where it shows; a row opens the editor in place. One search box
  filters the rows and also finds any other buff, whose name (and icon) can
  be set without showing it; buffs that only carry a name or icon of their
  own are listed apart so they can be found and reset. A listed composite's
  members sit in its editor, not beside it: the search finds the composite
  by a member's name.
-->
<script lang="ts" module>
  import type { BuffUsageLabel } from "./BuffSettingsEntry.svelte";

  export type BuffSettingsRow = { buffId: number; usages: BuffUsageLabel[] };
</script>

<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import {
    buffDefinitionMap,
    buffDisplayName,
    buffIconSrc,
    compositeMemberIds,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import type { BuffSettingsPage } from "$lib/buff-settings.svelte";
  import { ensureBuffIconOverrides } from "$lib/buff-icons";
  import { t } from "$lib/i18n/index.svelte";
  import { unique } from "$lib/list-ops";
  import { SETTINGS, ensureBuffAliases } from "$lib/settings-store";
  import BuffSettingsEntry from "./BuffSettingsEntry.svelte";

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

  /** Members of the listed composites, set in their composite's editor. */
  const nestedIds = $derived(
    new Set(rows.flatMap((row) => compositeMemberIds(row.buffId))),
  );

  /** A member only held by a binding or rule sits under its composite. */
  const allRows = $derived.by((): BuffSettingsRow[] => {
    const listed = new Set(rows.map((row) => row.buffId));
    return [
      ...rows.filter(
        (row) => row.usages.length > 0 || !nestedIds.has(row.buffId),
      ),
      ...[...opened]
        .filter((buffId) => !listed.has(buffId))
        .map((buffId) => ({ buffId, usages: [] })),
    ];
  });

  /** Buffs a row, or a listed composite's editor, already offers. */
  const reachable = $derived(
    new Set([...allRows.map((row) => row.buffId), ...nestedIds]),
  );

  const needle = $derived(query.trim().toLowerCase());

  function matchesBuff(buffId: number): boolean {
    return (
      String(buffId).includes(needle) ||
      buffDisplayName(buffId).toLowerCase().includes(needle)
    );
  }

  /** A composite also matches by any of its members. */
  const shownRows = $derived(
    needle
      ? allRows.filter(
          (row) =>
            matchesBuff(row.buffId) ||
            compositeMemberIds(row.buffId).some(matchesBuff),
        )
      : allRows,
  );

  /** Buffs with only a name or icon of their own, used nowhere here. */
  const otherCustomized = $derived(
    unique([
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
      .filter((buffId) => Number.isFinite(buffId) && !reachable.has(buffId))
      .sort((left, right) => left - right),
  );

  /** Matches of the query not already a row (or under one). */
  const results = $derived(
    needle
      ? searchBuffs(query, { composites }).filter(
          (item) => !reachable.has(item.baseId),
        )
      : [],
  );

  function open(buffId: number) {
    opened.add(buffId);
    expanded.add(buffId);
    query = "";
  }
</script>

{#snippet buffRow(row: BuffSettingsRow)}
  <BuffSettingsEntry
    buffId={row.buffId}
    {page}
    usages={row.usages}
    bind:expanded={
      () => expanded.has(row.buffId),
      (open) => (open ? expanded.add(row.buffId) : expanded.delete(row.buffId))
    }
  />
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
