<script lang="ts">
  import { resolvePanelAttrLabel } from "$lib/i18n/panel-attrs";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { fixedGroupTarget } from "./game-layout-targets";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import { formatAttrValue } from "./overlay-utils";
  import { resolvePanelTextStyle } from "$lib/hud-text-style-inheritance";
  import { panelAttrStyle } from "$lib/panel-attr-edits";
  import {
    activeProfile,
    overlayTextStyle,
    panelAreaRows,
    panelAttrMap,
  } from "./overlay-state.svelte.js";

  const panelTarget = fixedGroupTarget("panelAttrGroup");
  const rows = $derived(panelAreaRows());
  const attrs = $derived(panelAttrMap());

  const textStyle = $derived(
    resolvePanelTextStyle(panelAttrStyle(activeProfile()), overlayTextStyle()),
  );
  const textShadowVar = $derived(
    overlayTextShadow(textStyle.textShadowEnabled),
  );
  const backgroundVar = $derived(
    overlayPanelBackground(
      textStyle.backgroundEnabled,
      textStyle.backgroundOpacity,
    ),
  );
</script>

{#if rows.length > 0}
  <HudPanel target={panelTarget}>
    <div
      class="panel-attr-group"
      class:has-background={backgroundVar !== undefined}
      style:--overlay-text-shadow={textShadowVar}
      style:background={backgroundVar}
    >
      <div class="panel-attr-list" style:gap={`${textStyle.gap}px`}>
        {#each rows as row (row.key)}
          <div class="panel-attr-row" style:gap={`${textStyle.columnGap}px`}>
            <span
              class="panel-attr-label"
              style:color={row.attr.color}
              style:font-size={`${textStyle.fontSize}px`}
            >
              {resolvePanelAttrLabel(row.attr)}
            </span>
            <span
              class="panel-attr-value"
              style:color={row.attr.color}
              style:font-size={`${Math.max(10, textStyle.fontSize + 2)}px`}
            >
              {formatAttrValue(
                attrs.get(row.attr.attrId) ?? 0,
                row.attr.format,
              )}
            </span>
          </div>
        {/each}
      </div>
    </div>
  </HudPanel>
{/if}

<style>
  .panel-attr-group.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  .panel-attr-list {
    display: flex;
    flex-direction: column;
    min-width: 150px;
  }

  .panel-attr-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0;
    line-height: 1;
  }

  .panel-attr-label {
    font-weight: 600;
    line-height: 1;
    text-shadow: var(--overlay-text-shadow, 0 0 4px rgba(0, 0, 0, 0.9));
  }

  .panel-attr-value {
    font-weight: 700;
    line-height: 1;
    text-shadow: var(--overlay-text-shadow, 0 0 4px rgba(0, 0, 0, 0.9));
  }
</style>
