<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import { rowIconsOn } from "$lib/hud-text-row";
  import {
    entityDurationPanelStyle,
    isMonsterLayoutScaffold,
    monsterEntityDurationRows,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const rows = $derived(monsterEntityDurationRows());
  const style = $derived(entityDurationPanelStyle());
  const showIcon = $derived(rowIconsOn("entityDuration", style));
  const panelTarget = monsterPanelTarget("entityDurationPanel");
</script>

{#if rows.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <TextRowPanel panel="entityDuration" {style}>
      {#each rows as row (row.key)}
        <TextBuffRow {row} {showIcon} />
      {/each}
    </TextRowPanel>
  </HudPanel>
{/if}
