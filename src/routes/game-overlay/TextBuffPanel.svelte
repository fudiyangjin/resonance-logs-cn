<script lang="ts">
  import ClassicTextBuffRow from "./ClassicTextBuffRow.svelte";
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { fixedGroupTarget } from "./game-layout-targets";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import {
    isLayoutScaffold,
    limitedTextBuffs,
    textBuffPanelStyle,
  } from "./overlay-state.svelte.js";

  const panelTarget = fixedGroupTarget("textBuffPanel");
  const scaffold = $derived(isLayoutScaffold());
  const buffs = $derived(limitedTextBuffs());
  const styleConfig = $derived(textBuffPanelStyle());

  const textShadowVar = $derived(
    overlayTextShadow(styleConfig.textShadowEnabled),
  );
  const backgroundVar = $derived(
    overlayPanelBackground(
      styleConfig.backgroundEnabled,
      styleConfig.backgroundOpacity,
    ),
  );
</script>

{#if buffs.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <div
      class="text-buff-panel"
      class:has-background={backgroundVar !== undefined}
      style:gap={`${styleConfig.gap}px`}
      style:--overlay-text-shadow={textShadowVar}
      style:background={backgroundVar}
    >
      {#each buffs as buff (buff.key)}
        {#if styleConfig.displayMode === "classic"}
          <ClassicTextBuffRow
            label={buff.label}
            valueText={buff.valueText}
            metaText={buff.metaText}
            progressPercent={buff.progressPercent}
            showProgress={buff.showProgress}
            nameColor={styleConfig.nameColor}
            valueColor={styleConfig.valueColor}
            progressColor={styleConfig.progressColor}
            progressOpacity={styleConfig.progressOpacity}
            fontSize={styleConfig.fontSize}
            placeholder={buff.isPlaceholder || buff.inactive}
            alert={buff.alert}
            temporal={buff.temporal}
          />
        {:else}
          <TextBuffRow
            label={buff.label}
            valueText={buff.valueText}
            metaText={buff.metaText}
            progressPercent={buff.progressPercent}
            showProgress={buff.showProgress}
            nameColor={styleConfig.nameColor}
            valueColor={styleConfig.valueColor}
            progressColor={styleConfig.progressColor}
            progressOpacity={styleConfig.progressOpacity}
            fontSize={styleConfig.fontSize}
            columnGap={styleConfig.columnGap}
            placeholder={buff.isPlaceholder || buff.inactive}
            alert={buff.alert}
            temporal={buff.temporal}
          />
        {/if}
      {/each}
    </div>
  </HudPanel>
{/if}

<style>
  .text-buff-panel {
    min-width: 260px;
    max-width: 360px;
    padding: 0;
    border-radius: 0;
    background: transparent;
    border: none;
    display: flex;
    flex-direction: column;
  }

  .text-buff-panel.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }
</style>
