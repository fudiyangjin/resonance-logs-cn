<script lang="ts">
  import MonsterBossDbmPanel from "../monster-overlay/MonsterBossDbmPanel.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import MonsterBuffPanel from "../monster-overlay/MonsterBuffPanel.svelte";
  import MonsterEntityDurationPanel from "../monster-overlay/MonsterEntityDurationPanel.svelte";
  import MonsterFantasyPanel from "../monster-overlay/MonsterFantasyPanel.svelte";
  import MonsterHatePanel from "../monster-overlay/MonsterHatePanel.svelte";
  import MonsterHpPanel from "../monster-overlay/MonsterHpPanel.svelte";
  import MonsterRosterPanel from "../monster-overlay/MonsterRosterPanel.svelte";
  import MonsterSkillPanel from "../monster-overlay/MonsterSkillPanel.svelte";
  import MonsterStunPanel from "../monster-overlay/MonsterStunPanel.svelte";
  import MonsterTeammateBuffPanel from "../monster-overlay/MonsterTeammateBuffPanel.svelte";
  import MonsterTeammateCdPanel from "../monster-overlay/MonsterTeammateCdPanel.svelte";
  import MonsterTeammateCdSlotsPanel from "../monster-overlay/MonsterTeammateCdSlotsPanel.svelte";
  import {
    getMonsterOverlayVisibility,
    teammateCdPanelStyle,
  } from "../monster-overlay/monster-state.svelte.js";

  const visibility = $derived(getMonsterOverlayVisibility());
  const teammateCdMode = $derived(teammateCdPanelStyle().displayMode);
</script>

<div class="hud-layer">
  {#if visibility.showMonsterBuffPanel}
    {#each SETTINGS.monsterMonitor.state.monsterBuffPanels as panel (panel.id)}
      <MonsterBuffPanel {panel} />
    {/each}
  {/if}
  {#if visibility.showTeammateBuffPanel}
    <MonsterTeammateBuffPanel />
  {/if}
  {#if visibility.showTeammateCdPanel}
    {#if teammateCdMode === "slots"}
      <MonsterTeammateCdSlotsPanel />
    {:else}
      <MonsterTeammateCdPanel />
    {/if}
  {/if}
  {#if visibility.showHatePanel}
    <MonsterHatePanel />
  {/if}
  {#if visibility.showStunPanel}
    <MonsterStunPanel />
  {/if}
  {#if visibility.showHpPanel}
    <MonsterHpPanel />
  {/if}
  {#if visibility.showRosterPanel}
    <MonsterRosterPanel />
  {/if}
  {#if visibility.showFantasyPanel}
    <MonsterFantasyPanel />
  {/if}
  {#if visibility.showBossDbmPanel}
    <MonsterBossDbmPanel />
  {/if}
  {#if visibility.showEntityDurationPanel}
    <MonsterEntityDurationPanel />
  {/if}
  {#if visibility.showMonsterSkillPanel}
    <MonsterSkillPanel />
  {/if}
</div>

<style>
  .hud-layer {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
</style>
