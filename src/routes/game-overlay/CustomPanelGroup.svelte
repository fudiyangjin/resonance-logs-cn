<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { customPanelGroupTarget } from "./game-layout-targets";
  import { resolvePanelTextStyle } from "$lib/hud-text-style-inheritance";
  import {
    customPanelGroups,
    customPanelRowsByGroup,
    isLayoutScaffold,
    overlayTextStyle,
  } from "./overlay-state.svelte.js";
  import { t } from "$lib/i18n/index.svelte";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";

  const scaffold = $derived(isLayoutScaffold());
  const groups = $derived(customPanelGroups());
  const rowsByGroup = $derived(customPanelRowsByGroup());
  const baseTextStyle = $derived(overlayTextStyle());
</script>

{#each groups as group (group.id)}
  {@const rows = rowsByGroup.get(group.id) ?? []}
  {@const styleConfig = resolvePanelTextStyle(group.style, baseTextStyle)}
  {@const backgroundVar = overlayPanelBackground(
    styleConfig.backgroundEnabled,
    styleConfig.backgroundOpacity,
  )}
  {#if rows.length > 0 || scaffold}
    <HudPanel target={customPanelGroupTarget(group.id)}>
      <div
        class="custom-panel-group"
        class:has-background={backgroundVar !== undefined}
        style:--overlay-text-shadow={overlayTextShadow(
          styleConfig.textShadowEnabled,
        )}
        style:background={backgroundVar}
      >
        <div class="custom-panel-list" style:gap={`${styleConfig.gap}px`}>
          {#if rows.length === 0}
            <div class="empty-tip">
              {t("skillMonitor.customPanel.entries.empty")}
            </div>
          {/if}
          {#each rows as row (row.key)}
            <TextBuffRow
              label={row.label}
              valueText={row.valueText}
              metaText={row.metaText}
              progressPercent={row.progressPercent}
              showProgress={row.showProgress}
              nameColor={styleConfig.nameColor}
              valueColor={styleConfig.valueColor}
              progressColor={styleConfig.progressColor}
              progressOpacity={styleConfig.progressOpacity}
              fontSize={styleConfig.fontSize}
              columnGap={styleConfig.columnGap}
              placeholder={row.isPlaceholder || row.inactive}
              alert={row.alert}
              temporal={row.temporal}
            />
          {/each}
        </div>
      </div>
    </HudPanel>
  {/if}
{/each}

<style>
  .custom-panel-group {
    min-width: 260px;
    max-width: 360px;
  }

  .custom-panel-group.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  .custom-panel-list {
    display: flex;
    flex-direction: column;
    min-width: 260px;
  }

  .empty-tip {
    padding: 8px 10px;
    border-radius: 8px;
    color: rgba(241, 245, 249, 0.72);
    font-size: 12px;
  }
</style>
