<script lang="ts">
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import BuffGroupGrid from "./BuffGroupGrid.svelte";
  import { buffGroupTarget } from "./game-layout-targets";
  import {
    groupedIconBuffs,
    isLayoutScaffold,
    normalizedBuffGroups,
  } from "./overlay-state.svelte.js";
  import { t } from "$lib/i18n/index.svelte";

  const scaffold = $derived(isLayoutScaffold());
  const groups = $derived(normalizedBuffGroups());
  const groupedBuffMap = $derived(groupedIconBuffs());
</script>

{#if groups.length === 0 && scaffold}
  <div class="overlay-group grouped-empty-tip" style:left="40px" style:top="310px">
    {t("gameOverlay.groupedBuff.empty")}
  </div>
{/if}

{#each groups as group (group.id)}
  {@const groupBuffs = groupedBuffMap.get(group.id) ?? []}
  {#if groupBuffs.length > 0 || scaffold}
    <HudPanel target={buffGroupTarget(group.id)} scaleMode="none">
      <BuffGroupGrid {group} buffs={groupBuffs} {scaffold} />
    </HudPanel>
  {/if}
{/each}

<style>
  .grouped-empty-tip {
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(30, 30, 30, 0.8);
    border: 1px solid rgba(255, 255, 255, 0.3);
    color: #fff;
    font-size: 12px;
    text-shadow: var(--overlay-text-shadow, 0 0 2px rgba(0, 0, 0, 0.9));
  }
</style>
