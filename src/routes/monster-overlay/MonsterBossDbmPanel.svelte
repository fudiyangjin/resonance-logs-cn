<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import {
    dbmPanelStyle,
    isMonsterLayoutScaffold,
    monsterDbmRows,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const rows = $derived(monsterDbmRows());
  const style = $derived(dbmPanelStyle());
  const panelTarget = monsterPanelTarget("bossDbmPanel");
</script>

{#if rows.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <TextRowPanel panel="bossDbm" {style}>
      {#each rows as row (row.key)}
        <TextBuffRow {row} />
      {/each}
    </TextRowPanel>
  </HudPanel>
{/if}
