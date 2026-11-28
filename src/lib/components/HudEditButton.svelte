<!--
  "Edit layout" button of the HUD feature pages. Every page edits the same
  HUD, so they all show whether editing is on and turn it off again.
-->
<script lang="ts">
  import CheckIcon from "virtual:icons/lucide/check";
  import ExternalLinkIcon from "virtual:icons/lucide/external-link";
  import PenSquareIcon from "virtual:icons/lucide/pen-square";
  import { t } from "$lib/i18n/index.svelte";
  import {
    isHudEditActive,
    toggleHudEditing,
  } from "$lib/overlay-window-visibility.svelte";

  let { label }: { label: string } = $props();

  const editing = $derived(isHudEditActive());

  async function toggle() {
    try {
      await toggleHudEditing();
    } catch (error) {
      console.error("Failed to toggle HUD layout editing", error);
    }
  }
</script>

<button
  type="button"
  aria-pressed={editing}
  class="flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium shadow-sm transition-colors {editing
    ? 'bg-primary text-primary-foreground hover:bg-primary/90'
    : 'border border-border/60 bg-muted/30 text-foreground hover:bg-muted/50'}"
  onclick={toggle}
>
  {#if editing}
    <CheckIcon class="h-4 w-4" />
    <span>{t("hudEdit.done")}</span>
  {:else}
    <PenSquareIcon class="h-4 w-4" />
    <span>{label}</span>
    <ExternalLinkIcon class="h-3.5 w-3.5 opacity-70" />
  {/if}
</button>
