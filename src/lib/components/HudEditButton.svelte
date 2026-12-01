<!--
  "Edit layout" button of the HUD feature pages. Every page edits the same
  HUD (all layers at once), so it has one name everywhere and shows whether
  editing is on.
-->
<script lang="ts">
  import CheckIcon from "virtual:icons/lucide/check";
  import PenSquareIcon from "virtual:icons/lucide/pen-square";
  import { Button } from "$lib/components/ui/button";
  import { t } from "$lib/i18n/index.svelte";
  import {
    isHudEditActive,
    toggleHudEditing,
  } from "$lib/overlay-window-visibility.svelte";

  const editing = $derived(isHudEditActive());

  async function toggle() {
    try {
      await toggleHudEditing();
    } catch (error) {
      console.error("Failed to toggle HUD layout editing", error);
    }
  }
</script>

<Button
  variant={editing ? "default" : "outline"}
  aria-pressed={editing}
  onclick={toggle}
>
  {#if editing}
    <CheckIcon aria-hidden="true" />
    {t("hudEdit.done")}
  {:else}
    <PenSquareIcon aria-hidden="true" />
    {t("hudEdit.open")}
  {/if}
</Button>
