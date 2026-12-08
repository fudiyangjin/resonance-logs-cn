<!--
  A Buff group's icon grid. Its box always spans every cell it can show
  (columns × rows), whether or not the cells are filled, so the HUD window
  fitted to it in or out of edit mode never cuts off cells that fill in later.
  While editing, the empty cells are drawn as outlines (scaffold, not ink).
-->
<script lang="ts">
  import type { BuffGroup } from "$lib/settings-store";
  import { panelIconSize } from "../hud-overlay/hud-panel-context";
  import IconBuffCell from "./IconBuffCell.svelte";
  import {
    ICON_BUFF_CELL_GAP,
    ICON_BUFF_NAME_FONT_SIZE,
    iconBuffCellHeight,
    iconBuffCellWidth,
  } from "./icon-buff-metrics";
  import type { IconBuffDisplay } from "./overlay-types";

  let {
    group,
    buffs,
    scaffold = false,
  }: {
    group: BuffGroup;
    buffs: IconBuffDisplay[];
    /** Draw the empty cells (edit mode). */
    scaffold?: boolean;
  } = $props();

  const iconSize = panelIconSize(() => group.iconSize);
  const columns = $derived(Math.max(1, group.columns));
  const rows = $derived(Math.max(1, group.rows));
  const cellWidth = $derived(iconBuffCellWidth(iconSize.value));
  const cellHeight = $derived(iconBuffCellHeight(iconSize.value, group));
  /** Empty cells line up with the icons, below where a name would be. */
  const nameRowHeight = ICON_BUFF_NAME_FONT_SIZE + ICON_BUFF_CELL_GAP;
  const emptyCells = $derived(
    scaffold ? Math.max(0, columns * rows - buffs.length) : 0,
  );
</script>

<div class="buff-group-container">
  <div
    class="buff-group-grid"
    style:grid-template-columns={`repeat(${columns}, ${cellWidth}px)`}
    style:grid-template-rows={`repeat(${rows}, minmax(${cellHeight}px, auto))`}
    style:gap={`${Math.max(0, group.gap)}px`}
  >
    {#each buffs as buff (buff.baseId)}
      <IconBuffCell
        {buff}
        iconSize={iconSize.value}
        showName={group.showName}
        showTime={group.showTime}
        showLayer={group.showLayer}
      />
    {/each}
    {#each { length: emptyCells }, index (index)}
      <div
        class="empty-cell"
        style:width={`${iconSize.value}px`}
        style:height={`${iconSize.value}px`}
        style:margin-top={group.showName ? `${nameRowHeight}px` : undefined}
        data-hud-scaffold
        aria-hidden="true"
      ></div>
    {/each}
  </div>
</div>

<style>
  .buff-group-container {
    min-width: 52px;
    padding: 0;
    border-radius: 0;
    background: transparent;
  }

  .buff-group-grid {
    display: grid;
    align-items: start;
    justify-items: center;
  }

  .empty-cell {
    box-sizing: border-box;
    border: 1px dashed rgba(255, 255, 255, 0.15);
    border-radius: 6px;
    pointer-events: none;
  }
</style>
