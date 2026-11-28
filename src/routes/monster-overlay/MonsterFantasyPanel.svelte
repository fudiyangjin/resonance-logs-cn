<script lang="ts">
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import {
    fantasyPanelStyle,
    isMonsterLayoutScaffold,
    monsterFantasyRows,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const rows = $derived(monsterFantasyRows());
  const styleConfig = $derived(fantasyPanelStyle());
  const panelTarget = monsterPanelTarget("fantasyPanel");
</script>

{#if rows.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <div
      class="fantasy-panel"
      class:has-background={styleConfig.backgroundEnabled === true}
      style:--overlay-text-shadow={overlayTextShadow(
        styleConfig.textShadowEnabled,
      )}
      style:background={overlayPanelBackground(
        styleConfig.backgroundEnabled,
        styleConfig.backgroundOpacity,
      )}
    >
      <div
        class="fantasy-grid"
        style:gap={`${styleConfig.gap}px ${styleConfig.columnGap}px`}
        style:--font-size={`${styleConfig.fontSize}px`}
        style:--name-color={styleConfig.nameColor}
        style:--value-color={styleConfig.valueColor}
      >
        {#each rows as row (row.key)}
          <div class="fantasy-item" class:placeholder={row.isPlaceholder}>
            <span class="summoner" title={row.casterName}>{row.casterName}</span>
            <span class="fantasy" title={row.fantasyName}>{row.fantasyName}</span>
            <span class="level">{row.levelText}</span>
          </div>
        {/each}
      </div>
    </div>
  </HudPanel>
{/if}

<style>
  .fantasy-panel {
    min-width: 360px;
    max-width: 560px;
  }

  .fantasy-panel.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  .fantasy-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 6px 12px;
    min-width: 360px;
  }

  .fantasy-item {
    display: grid;
    grid-template-columns: minmax(60px, auto) minmax(90px, 1fr) auto;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 2px 6px;
    border-radius: 6px;
    color: var(--value-color);
    font-size: var(--font-size);
    font-weight: 700;
    line-height: 1.25;
    text-shadow: var(
      --overlay-text-shadow,
      0 0 3px rgba(0, 0, 0, 0.95),
      0 1px 2px rgba(0, 0, 0, 0.95)
    );
    background: rgba(0, 0, 0, 0.22);
  }

  .fantasy-item.placeholder {
    opacity: 0.8;
  }

  .summoner,
  .fantasy {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .summoner {
    color: var(--name-color);
  }

  .level {
    color: var(--value-color);
    white-space: nowrap;
  }
</style>
