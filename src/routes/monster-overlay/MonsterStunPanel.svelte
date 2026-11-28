<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import {
    isMonsterLayoutScaffold,
    monsterStunSections,
    stunPanelStyle,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const sections = $derived(monsterStunSections());
  const styleConfig = $derived(stunPanelStyle());
  const panelTarget = monsterPanelTarget("stunPanel");
</script>

{#if sections.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <div
      class="monster-stun-panel"
      class:has-background={styleConfig.backgroundEnabled === true}
      style:--overlay-text-shadow={overlayTextShadow(
        styleConfig.textShadowEnabled,
      )}
      style:background={overlayPanelBackground(
        styleConfig.backgroundEnabled,
        styleConfig.backgroundOpacity,
      )}
    >
      <div class="section-list">
        {#each sections as section (section.bossEntityUuid)}
          <section class="boss-section" class:placeholder={section.isPlaceholder}>
            <div class="boss-title">
              {t("monsterOverlay.stunSectionTitle", { title: section.title })}
            </div>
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
  .monster-stun-panel {
    min-width: 240px;
    max-width: 320px;
  }

  .monster-stun-panel.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  .section-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 240px;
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
