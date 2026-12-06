<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import {
    isMonsterLayoutScaffold,
    monsterSkillPanelStyle,
    monsterSkillRows,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const rows = $derived(monsterSkillRows());
  const style = $derived(monsterSkillPanelStyle());
  const panelTarget = monsterPanelTarget("monsterSkillPanel");
</script>

{#if rows.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <TextRowPanel panel="monsterSkill" {style}>
      {#each rows as row (row.key)}
        <TextBuffRow {row} />
      {/each}
    </TextRowPanel>
  </HudPanel>
{/if}
