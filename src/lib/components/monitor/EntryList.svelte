<!--
  An ordered monitor list: its rows (usually `EntryRow`s), or what to do
  when there is none yet. With `onreorder` each row gets a drag handle and
  ↑↓ buttons; the list reports one move per drag or step.
-->
<script lang="ts" generics="T">
  import type { Snippet } from "svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { cn } from "$lib/utils";
  import EntryListItem from "./EntryListItem.svelte";
  import { ListReorder } from "./list-reorder.svelte";

  interface Props {
    items: readonly T[];
    key: (item: T) => string | number;
    /** Shown while the list is empty: what to add, and how. */
    empty: string;
    row: Snippet<[T, number]>;
    /** Moves `item` to index `to`; makes the rows reorderable. */
    onreorder?: ((item: T, to: number) => void) | undefined;
  }

  let { items, key, empty, row, onreorder }: Props = $props();

  const signature = $derived(items.map(key).join("\u0000"));
  let announcement = $state("");
  const reorder = new ListReorder({
    signature: () => signature,
    commit: (from, to) => {
      const item = items[from];
      if (item === undefined || !onreorder) return;
      onreorder(item, to);
      announcement = t("monitorUi.movedTo", { position: to + 1 });
    },
  });
</script>

{#if items.length === 0}
  <p
    class="border-border/60 text-muted-foreground rounded-lg border border-dashed px-3 py-4 text-center text-sm"
  >
    {empty}
  </p>
{:else}
  <div
    class={cn("space-y-2", reorder.active && "select-none")}
    {@attach reorder.list}
  >
    {#each items as item, index (key(item))}
      <EntryListItem
        {index}
        count={items.length}
        reorder={onreorder ? reorder : null}
      >
        {@render row(item, index)}
      </EntryListItem>
    {/each}
  </div>
  {#if onreorder}
    <p class="sr-only" aria-live="polite">{announcement}</p>
  {/if}
{/if}
