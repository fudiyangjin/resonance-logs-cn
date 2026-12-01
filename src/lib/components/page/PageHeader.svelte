<!--
  Title block of a main-window tool page: icon, title, one-line description,
  an optional status line under the title and the page's actions on the
  right. Every tool page uses this so they line up and read the same way.
-->
<script lang="ts">
  import type { Component, Snippet } from "svelte";

  interface Props {
    icon: Component<{ class?: string }>;
    title: string;
    description?: string;
    /** Rendered under the title, e.g. the HUD domain's current state. */
    status?: Snippet;
    actions?: Snippet;
  }

  let { icon: Icon, title, description, status, actions }: Props = $props();
</script>

<header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
  <div class="flex min-w-0 items-center gap-3">
    <div
      class="bg-primary/10 text-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
    >
      <Icon class="h-5 w-5" />
    </div>
    <div class="min-w-0">
      <h1 class="text-foreground text-xl font-bold">{title}</h1>
      {#if description}
        <p class="text-muted-foreground text-sm">{description}</p>
      {/if}
      {#if status}
        <div class="mt-1">{@render status()}</div>
      {/if}
    </div>
  </div>

  {#if actions}
    <div class="flex flex-wrap items-center gap-2">
      {@render actions()}
    </div>
  {/if}
</header>
