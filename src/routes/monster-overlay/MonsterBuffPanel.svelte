<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import {
    isMonsterLayoutScaffold,
    monsterBossSections,
    monsterPanelStyle,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const sections = $derived(monsterBossSections());
  const styleConfig = $derived(monsterPanelStyle());

  const textShadowVar = $derived(
    overlayTextShadow(styleConfig.textShadowEnabled),
  );
  const backgroundVar = $derived(
    overlayPanelBackground(
      styleConfig.backgroundEnabled,
      styleConfig.backgroundOpacity,
    ),
  );
  const panelTarget = monsterPanelTarget("monsterBuffPanel");
</script>

{#if sections.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <div
      class="monster-buff-panel"
      class:has-background={backgroundVar !== undefined}
      style:--overlay-text-shadow={textShadowVar}
      style:background={backgroundVar}
    >
      <div class="section-list">
        {#each sections as section (section.bossEntityUuid)}
          <section class="boss-section" class:placeholder={section.isPlaceholder}>
            <div class="boss-title">{section.title}</div>
            <div class="boss-rows" style:gap={`${styleConfig.gap}px`}>
              {#each section.rows as row (row.key)}
                <TextBuffRow
                  label={row.label}
                  valueText={row.valueText}
                  metaText={row.metaText}
                  progressPercent={row.progressPercent}
                  showProgress={row.showProgress}
                  nameColor={styleConfig.nameColor}
                  valueColor={styleConfig.valueColor}
                  progressColor={styleConfig.progressColor}
                  progressOpacity={styleConfig.progressOpacity ?? 0.4}
                  fontSize={styleConfig.fontSize}
                  columnGap={styleConfig.columnGap}
                  placeholder={row.isPlaceholder}
                  alert={row.alert}
                  temporal={row.temporal}
                />
              {/each}
            </div>
          </section>
        {/each}
      </div>
    </div>
  </HudPanel>
{/if}

<style>
  .monster-buff-panel {
    min-width: 260px;
    max-width: 360px;
  }

  .monster-buff-panel.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  .section-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 260px;
  }

  .boss-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .boss-section.placeholder {
    opacity: 0.8;
  }

  .boss-title {
    font-size: 12px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.92);
    text-shadow: var(--overlay-text-shadow, 0 0 4px rgba(0, 0, 0, 0.9));
  }

  .boss-rows {
    display: flex;
    flex-direction: column;
  }
</style>
