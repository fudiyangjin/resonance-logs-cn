<script lang="ts">
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import BuffGroupGrid from "./BuffGroupGrid.svelte";
  import IconBuffCell from "./IconBuffCell.svelte";
  import {
    iconBuffTarget,
    individualAllGroupTarget,
  } from "./game-layout-targets";
  import {
    getDisplayIconSize,
    individualAllGroupBuffs,
    individualModeIconBuffs,
    individualMonitorAllGroup,
    isLayoutScaffold,
  } from "./overlay-state.svelte.js";

  const scaffold = $derived(isLayoutScaffold());
  const individualBuffs = $derived(individualModeIconBuffs());
  const allGroup = $derived(individualMonitorAllGroup());
  const allGroupBuffs = $derived(individualAllGroupBuffs());
  const allGroupTarget = individualAllGroupTarget();
</script>

{#each individualBuffs as buff (buff.layoutKey ?? `buff:${buff.baseId}`)}
  <HudPanel
    target={iconBuffTarget(
      buff.categoryKey
        ? { categoryKey: buff.categoryKey }
        : { baseId: buff.baseId },
    )}
    scaleMode="none"
  >
    <IconBuffCell {buff} iconSize={getDisplayIconSize(buff)} />
  </HudPanel>
{/each}

{#if allGroup && (allGroupBuffs.length > 0 || scaffold)}
  {@const group = allGroup}
  {@const maxVisible = Math.max(1, group.columns * group.rows)}
  <HudPanel target={allGroupTarget} scaleMode="none">
    <BuffGroupGrid
      {group}
      buffs={allGroupBuffs.slice(0, maxVisible)}
      {scaffold}
    />
  </HudPanel>
{/if}
