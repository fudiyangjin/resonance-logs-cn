<script lang="ts">
  import CounterRingPanel from "$lib/components/hud/CounterRingPanel.svelte";
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { customPanelGroupTarget } from "./game-layout-targets";
  import { resolvePanelTextStyle } from "$lib/hud-text-style-inheritance";
  import { rowIconsOn } from "$lib/hud-text-row";
  import {
    customPanelGroups,
    customPanelRowsByGroup,
    isLayoutScaffold,
    overlayTextStyle,
  } from "./overlay-state.svelte.js";
  import { t } from "$lib/i18n/index.svelte";

  const scaffold = $derived(isLayoutScaffold());
  const groups = $derived(customPanelGroups());
  const rowsByGroup = $derived(customPanelRowsByGroup());
  const baseTextStyle = $derived(overlayTextStyle());
</script>

{#each groups as group (group.id)}
  {@const rows = rowsByGroup.get(group.id) ?? []}
  {@const style = resolvePanelTextStyle(group.style, baseTextStyle)}
  {#if rows.length > 0 || scaffold}
    <HudPanel target={customPanelGroupTarget(group.id)}>
      {#if group.appearance === "ring"}
        <CounterRingPanel {rows} {style} />
      {:else}
        {@const showIcon = rowIconsOn("customGroup", style)}
        <TextRowPanel panel="customGroup" {style}>
          {#if rows.length === 0}
            <div class="empty-tip">
              {t("skillMonitor.customPanel.entries.empty")}
            </div>
          {/if}
          {#each rows as row (row.key)}
            <TextBuffRow {row} {showIcon} />
          {/each}
        </TextRowPanel>
      {/if}
    </HudPanel>
  {/if}
{/each}

<style>
  .empty-tip {
    padding: 8px 10px;
    border-radius: 8px;
    color: rgba(241, 245, 249, 0.72);
    font-size: 12px;
  }
</style>
