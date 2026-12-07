<script lang="ts">
  import ChevronUp from "virtual:icons/lucide/chevron-up";
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  let {
    label,
    direction,
    onsort,
    size,
  }: {
    label: string;
    direction: "ascending" | "descending" | "none";
    onsort: () => void;
    size: number;
  } = $props();
</script>

<th
  aria-sort={direction}
  style:font-size={size + "px"}
  class="px-2 py-1 text-right font-medium tracking-wide uppercase"
>
  <button
    type="button"
    onclick={onsort}
    class="inline-flex max-w-40 items-center gap-1 rounded focus-visible:outline"
    title={label}
  >
    <span class="truncate">{label}</span>
    {#if direction === "ascending"}
      <ChevronUp class="text-primary size-3 shrink-0" aria-hidden="true" />
    {:else if direction === "descending"}
      <ChevronDown class="text-primary size-3 shrink-0" aria-hidden="true" />
    {/if}
  </button>
</th>
