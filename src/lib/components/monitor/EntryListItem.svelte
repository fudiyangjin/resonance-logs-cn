<!--
  One row of an `EntryList`: tells its `EntryRow` (through context) where
  it stands, and is drawn off its place while a row is being dragged.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "$lib/utils";
  import { setReorderRow, type ListReorder } from "./list-reorder.svelte";

  interface Props {
    index: number;
    count: number;
    /** `null` when the list cannot be reordered. */
    reorder: ListReorder | null;
    children: Snippet;
  }

  let { index, count, reorder, children }: Props = $props();

  // Created once per list, so the handle's attachment never re-runs.
  const handle = $derived(reorder?.handle(() => index) ?? null);
  const offset = $derived(reorder?.offset(index) ?? 0);
  const dragged = $derived(reorder !== null && reorder.from === index);

  setReorderRow(() =>
    reorder && handle
      ? {
          index,
          count,
          handle,
          move: (to, focus) => reorder.move(index, to, focus),
        }
      : null,
  );
</script>

<div
  class={cn(
    dragged && "bg-card ring-primary/40 relative z-10 rounded-lg shadow-lg ring-1",
    reorder?.active &&
      !dragged &&
      "transition-transform duration-150 motion-reduce:transition-none",
  )}
  style:transform={offset ? `translateY(${offset}px)` : undefined}
>
  {@render children()}
</div>
