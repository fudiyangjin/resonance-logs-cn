<!--
  One choice among a few, shown side by side under its label, with the
  chosen option's explanation below.
-->
<script lang="ts" generics="T extends string">
  import { cn } from "$lib/utils";

  interface Option {
    value: T;
    label: string;
    description?: string | undefined;
  }

  interface Props {
    label: string;
    options: readonly Option[];
    value: T;
    onchange: (value: T) => void;
  }

  let { label, options, value, onchange }: Props = $props();

  const chosen = $derived(options.find((option) => option.value === value));
</script>

<div class="space-y-1.5">
  <div class="text-foreground text-sm font-medium">
    {label}
  </div>
  <div class="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
    {#each options as option (option.value)}
      {@const selected = option.value === value}
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        class={cn(
          "focus-visible:ring-primary/50 cursor-pointer rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none",
          selected
            ? "bg-primary text-primary-foreground border-primary"
            : "bg-muted/30 text-foreground border-border/60 hover:bg-muted/50",
        )}
        onclick={() => onchange(option.value)}
      >
        {option.label}
      </button>
    {/each}
  </div>
  {#if chosen?.description}
    <p class="text-muted-foreground text-xs">{chosen.description}</p>
  {/if}
</div>
