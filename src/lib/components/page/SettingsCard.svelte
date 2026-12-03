<!--
  The one card style of the main window's settings pages. With
  `collapsible`, the title row toggles the body and `open` can be bound.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import { cn } from "$lib/utils";

  interface Props {
    title?: string | undefined;
    description?: string | undefined;
    collapsible?: boolean | undefined;
    open?: boolean | undefined;
    /** Controls on the right of the title row (outside the toggle). */
    actions?: Snippet | undefined;
    class?: string | undefined;
    children: Snippet;
  }

  let {
    title,
    description,
    collapsible = false,
    open = $bindable(true),
    actions,
    class: className,
    children,
  }: Props = $props();

  const bodyId = $props.id();
  const expanded = $derived(!collapsible || open);
</script>

<section
  class={cn(
    "border-border/60 bg-card/40 rounded-lg border",
    collapsible ? "overflow-hidden" : "space-y-3 p-4",
    className,
  )}
>
  {#if title || actions}
    <div
      class={cn(
        "flex items-start justify-between gap-3",
        collapsible && "hover:bg-muted/30 transition-colors",
      )}
    >
      {#if collapsible}
        <button
          type="button"
          class="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-3 text-left"
          aria-expanded={open}
          aria-controls={bodyId}
          onclick={() => (open = !open)}
        >
          <span class="min-w-0">
            <h2 class="text-foreground text-base font-semibold">{title}</h2>
            {#if description}
              <p class="text-muted-foreground mt-0.5 text-xs">{description}</p>
            {/if}
          </span>
          <ChevronDown
            class="text-muted-foreground h-5 w-5 shrink-0 transition-transform duration-200 {open
              ? 'rotate-180'
              : ''}"
            aria-hidden="true"
          />
        </button>
      {:else}
        <div class="min-w-0">
          {#if title}
            <h2 class="text-foreground text-base font-semibold">{title}</h2>
          {/if}
          {#if description}
            <p class="text-muted-foreground mt-0.5 text-xs">{description}</p>
          {/if}
        </div>
      {/if}
      {#if actions}
        <div
          class={cn("flex shrink-0 items-center gap-2", collapsible && "py-2.5 pr-4")}
        >
          {@render actions()}
        </div>
      {/if}
    </div>
  {/if}

  {#if expanded}
    <div id={bodyId} class={collapsible ? "space-y-3 px-4 pb-4" : "space-y-3"}>
      {@render children()}
    </div>
  {/if}
</section>
