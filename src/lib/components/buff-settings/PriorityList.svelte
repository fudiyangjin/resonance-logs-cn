<!--
  The buffs shown ahead of the others, in this order, in every buff area
  of the page. A few picks, not a full ranking: everything else keeps its
  default order. Any buff can be pinned, also one shown by "monitor all".
-->
<script lang="ts">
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
  import { t } from "$lib/i18n/index.svelte";
  import { moveItem } from "$lib/list-ops";

  interface Props {
    ids: readonly number[];
    description?: string;
    accepts?: (buffId: number) => boolean;
    onchange: (ids: number[]) => void;
    /** Whether search also finds composite buffs. */
    composites?: boolean | undefined;
  }

  let { ids, onchange, accepts, description, composites = false }: Props = $props();

  let keyword = $state("");
  const results = $derived(
    searchBuffs(keyword, { composites }).filter(
      (item) => !ids.includes(item.baseId) && (accepts?.(item.baseId) ?? true),
    ),
  );
</script>

<SettingsCard
  title={t("priorityList.title")}
  description={description ?? t("priorityList.description")}
>
  <input
    type="text"
    bind:value={keyword}
    placeholder={t("priorityList.placeholder")}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none sm:w-72"
  />
  {#if keyword.trim().length > 0}
    <BuffSearchResultGrid
      items={results}
      availableBuffMap={buffDefinitionMap()}
      onSelect={(buffId) => {
        onchange([...ids, buffId]);
        keyword = "";
      }}
      getIconSrc={buffIconSrc}
      emptyMessage={t("components.buffSearchResultGrid.empty")}
      minColumnWidth={180}
    />
  {/if}
  <EntryList
    items={ids}
    key={(buffId) => buffId}
    empty={t("priorityList.empty")}
    onreorder={(buffId, to) => onchange(moveItem(ids, buffId, to))}
  >
    {#snippet row(buffId, index)}
      {@const iconSrc = buffIconSrc(buffId)}
      <EntryRow
        onremove={() => onchange(ids.filter((id) => id !== buffId))}
      >
        <span class="text-muted-foreground w-5 text-center text-xs">
          {index + 1}
        </span>
        {#if iconSrc}
          <img src={iconSrc} alt="" class="size-7 shrink-0 rounded object-contain" />
        {/if}
        <span class="text-foreground min-w-0 flex-1 truncate text-sm">
          {buffDisplayName(buffId)}
          <span class="text-muted-foreground text-xs">#{buffId}</span>
        </span>
      </EntryRow>
    {/snippet}
  </EntryList>
</SettingsCard>
