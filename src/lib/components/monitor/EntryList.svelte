<!--
  An ordered monitor list: its rows (usually `EntryRow`s), or what to do
  when there is none yet.
-->
<script lang="ts" generics="T">
  import type { Snippet } from "svelte";

  interface Props {
    items: readonly T[];
    key: (item: T) => string | number;
    /** Shown while the list is empty: what to add, and how. */
    empty: string;
    row: Snippet<[T, number]>;
  }

  let { items, key, empty, row }: Props = $props();
</script>

{#if items.length === 0}
  <p
    class="border-border/60 text-muted-foreground rounded-lg border border-dashed px-3 py-4 text-center text-sm"
  >
    {empty}
  </p>
{:else}
  <div class="space-y-2">
    {#each items as item, index (key(item))}
      {@render row(item, index)}
    {/each}
  </div>
{/if}
