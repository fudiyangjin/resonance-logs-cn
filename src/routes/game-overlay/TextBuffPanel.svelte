<script lang="ts">
  import ClassicTextBuffRow from "./ClassicTextBuffRow.svelte";
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { fixedGroupTarget } from "./game-layout-targets";
  import { rowIconsOn } from "$lib/hud-text-row";
  import {
    isLayoutScaffold,
    limitedTextBuffs,
    textBuffPanelStyle,
  } from "./overlay-state.svelte.js";

  const panelTarget = fixedGroupTarget("textBuffPanel");
  const scaffold = $derived(isLayoutScaffold());
  const buffs = $derived(limitedTextBuffs());
  const style = $derived(textBuffPanelStyle());
  const classic = $derived(style.displayMode === "classic");
  const showIcon = $derived(!classic && rowIconsOn("textBuff", style));
</script>

{#if buffs.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <TextRowPanel panel="textBuff" {style}>
      {#each buffs as row (row.key)}
        {#if classic}
          <ClassicTextBuffRow {row} />
        {:else}
          <TextBuffRow {row} {showIcon} />
        {/if}
      {/each}
    </TextRowPanel>
  </HudPanel>
{/if}
