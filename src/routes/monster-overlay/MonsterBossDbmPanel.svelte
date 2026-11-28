<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import {
    dbmPanelStyle,
    isMonsterLayoutScaffold,
    monsterDbmRows,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const rows = $derived(monsterDbmRows());
  const styleConfig = $derived(dbmPanelStyle());
  const panelTarget = monsterPanelTarget("bossDbmPanel");
</script>

{#if rows.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <div
      class="monster-boss-dbm-panel"
      class:has-background={styleConfig.backgroundEnabled === true}
      style:--overlay-text-shadow={overlayTextShadow(
        styleConfig.textShadowEnabled,
      )}
      style:background={overlayPanelBackground(
        styleConfig.backgroundEnabled,
        styleConfig.backgroundOpacity,
      )}
    >
      <div class="dbm-rows" style:gap={`${styleConfig.gap}px`}>
        {#each rows as row (row.key)}
          <TextBuffRow
            label={row.label}
            valueText={row.valueText}
            progressPercent={row.progressPercent}
            showProgress={row.showProgress}
            nameColor={styleConfig.nameColor}
            valueColor={styleConfig.valueColor}
            progressColor={styleConfig.progressColor}
            progressOpacity={styleConfig.progressOpacity ?? 0.4}
            fontSize={styleConfig.fontSize}
            columnGap={styleConfig.columnGap}
            placeholder={row.isPlaceholder}
            temporal={row.temporal}
          />
        {/each}
      </div>
    </div>
  </HudPanel>
{/if}

<style>
  .monster-boss-dbm-panel {
    min-width: 200px;
    max-width: 360px;
  }

  .monster-boss-dbm-panel.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  .dbm-rows {
    display: flex;
    flex-direction: column;
  }
</style>
