<script lang="ts">
  import type { MonsterTeammateBuffCell as BuffCell } from "./monster-types";
  import { t } from "$lib/i18n/index.svelte";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import { SETTINGS } from "$lib/settings-store";
  import {
    orderedTeammateColumns,
    resolveTeammateColumnColors,
    type TeammateColumnColors,
  } from "$lib/teammate-buff-columns";
  import {
    isMonsterLayoutScaffold,
    monsterTeammateColumns,
    monsterTeammateRows,
    teammateBuffColumnStyles,
    teammatePanelStyle,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";
  import MonsterTeammateBuffCell from "./MonsterTeammateBuffCell.svelte";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const rows = $derived(monsterTeammateRows());
  const columns = $derived(monsterTeammateColumns());
  const styleConfig = $derived(teammatePanelStyle());
  const compact = $derived(styleConfig.layoutMode === "compact");
  // Like a Buff group's full grid, the panel keeps the room a column for
  // every monitored Buff needs (as the editor previews them all), so the
  // overlay does not resize in combat; only the shown columns are drawn.
  const columnCapacity = $derived(
    Math.max(
      orderedTeammateColumns(SETTINGS.monsterMonitor.state).length,
      columns.length,
      1,
    ),
  );
  const panelColors: TeammateColumnColors = $derived({
    progressColor: styleConfig.progressColor,
    valueColor: styleConfig.valueColor,
  });
  // Resolved per column here rather than in the display projection, so a
  // color edit re-renders cells without rebuilding the rows.
  const columnColors = $derived.by(() => {
    const styles = teammateBuffColumnStyles();
    return new Map(
      columns.map((column) => [
        column.key,
        resolveTeammateColumnColors(styles, column.key, panelColors),
      ]),
    );
  });
  const panelTarget = monsterPanelTarget("teammateBuffPanel");
</script>

{#snippet buffCell(cell: BuffCell)}
  {@const colors = columnColors.get(cell.key) ?? panelColors}
  <MonsterTeammateBuffCell
    {cell}
    {compact}
    precise={styleConfig.preciseTimer}
    progressColor={colors.progressColor}
    progressOpacity={styleConfig.progressOpacity}
    valueColor={colors.valueColor}
  />
{/snippet}

{#if rows.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <div
      style:--font-size={`${styleConfig.fontSize}px`}
      style:--column-gap={`${styleConfig.columnGap}px`}
      style:--name-column-width={`${styleConfig.nameColumnWidth}px`}
      style:--buff-column-width={`${styleConfig.buffColumnWidth}px`}
      style:--row-height={`${styleConfig.rowHeight}px`}
      style:--name-color={styleConfig.nameColor}
      style:--dead-name-color={styleConfig.deadNameColor}
    >
      <div
        class="teammate-buff-panel"
        class:compact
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
          class="matrix-shell"
          style:--buff-count={Math.max(columns.length, 1)}
        >
          {#if !compact}
            <div class="matrix-grid matrix-header">
              <div class="teammate-header" aria-hidden="true"></div>
              {#each columns as column (column.key)}
                <div class="buff-header" title={column.label}>{column.label}</div>
              {/each}
            </div>
          {/if}
          <div class="matrix-body" style:gap={`${styleConfig.gap}px`}>
            {#each rows as row (row.teammateEntityUuid)}
              <div
                class="matrix-grid teammate-row"
                class:placeholder={row.isPlaceholder}
              >
                <div
                  class="teammate-name"
                  class:dead={row.isDead}
                  title={row.teammateName}
                >
                  {#if row.isDead}<span
                      role="img"
                      aria-label={t("monsterOverlay.teammate.dead")}>†</span
                    >{/if}
                  {row.teammateName}
                </div>
                {#if compact}
                  <div class="buff-list">
                    {#each row.cells.values() as cell (cell.key)}
                      {@render buffCell(cell)}
                    {/each}
                  </div>
                {:else}
                  {#each columns as column (column.key)}
                    {@const cell = row.cells.get(column.key)}
                    {#if cell}
                      {@render buffCell(cell)}
                    {:else}
                      <div class="empty-cell" title={column.label}></div>
                    {/if}
                  {/each}
                {/if}
              </div>
            {/each}
          </div>
        </div>
      </div>
      {#if !compact}
        <!-- The room for every monitored Buff's column: the same grid, empty,
             of no height and not drawn. -->
        <div
          class="teammate-buff-panel room"
          class:has-background={styleConfig.backgroundEnabled === true}
          aria-hidden="true"
        >
          <div class="matrix-shell" style:--buff-count={columnCapacity}>
            <div class="matrix-grid"></div>
          </div>
        </div>
      {/if}
    </div>
  </HudPanel>
{/if}

<style>
  /* As wide as what it draws, also past the screen's edge: the overlay
     window is sized by the panel's box. */
  .teammate-buff-panel {
    min-width: 340px;
    width: max-content;
  }

  .teammate-buff-panel.compact {
    min-width: 0;
  }

  .compact .teammate-row {
    min-width: 0;
    grid-template-columns: minmax(0, var(--name-column-width)) minmax(0, 1fr);
  }

  .buff-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px var(--column-gap);
    min-width: 0;
  }

  .empty-cell {
    min-height: var(--row-height);
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.08);
    opacity: 0.22;
  }

  .teammate-buff-panel.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  /* Only as wide as the drawn panel would be with every column. */
  .teammate-buff-panel.room {
    height: 0;
    padding-block: 0;
    border-block-width: 0;
    overflow: hidden;
    visibility: hidden;
  }

  .room .matrix-shell {
    padding-block: 0;
  }

  .matrix-shell {
    overflow: visible;
    padding: 2px;
  }

  .matrix-grid {
    display: grid;
    grid-template-columns:
      minmax(32px, var(--name-column-width))
      repeat(var(--buff-count), minmax(36px, var(--buff-column-width)));
    column-gap: var(--column-gap);
    align-items: stretch;
    min-width: max-content;
    font-size: var(--font-size);
  }

  .matrix-header {
    position: sticky;
    top: 0;
    z-index: 2;
    margin-bottom: 2px;
    color: var(--name-color);
  }

  .teammate-header,
  .buff-header,
  .teammate-name {
    text-shadow: var(
      --overlay-text-shadow,
      0 0 3px rgba(0, 0, 0, 1),
      0 0 6px rgba(0, 0, 0, 0.76),
      0 1px 2px rgba(0, 0, 0, 0.9)
    );
  }

  .teammate-header,
  .buff-header {
    color: currentColor;
    font-size: max(10px, calc(var(--font-size) - 2px));
    font-weight: 700;
    line-height: 1.15;
  }

  .buff-header {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    text-align: center;
    word-break: break-all;
  }

  .matrix-body {
    display: flex;
    flex-direction: column;
  }

  .teammate-row.placeholder {
    opacity: 0.75;
  }

  .teammate-name {
    min-width: 0;
    height: var(--row-height);
    padding: 3px 6px;
    overflow: hidden;
    color: var(--name-color);
    font-weight: 700;
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .teammate-name.dead {
    color: var(--dead-name-color);
  }
</style>
