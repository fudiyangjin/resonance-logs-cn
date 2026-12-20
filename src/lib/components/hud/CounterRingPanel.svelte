<script lang="ts">
  import {
    hudTemporalProgressPercent,
    hudTemporalRemainingMs,
    overlayNow,
  } from "$lib/hud-temporal.svelte";
  import { textRowTrackCss, type TextRowData } from "$lib/hud-text-row";
  import { t } from "$lib/i18n/index.svelte";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import type { CustomPanelStyle } from "$lib/settings-store";
  import { formatTimerText } from "../../../routes/game-overlay/overlay-utils";
  import ProgressRing from "./ProgressRing.svelte";

  let { rows, style }: { rows: TextRowData[]; style: CustomPanelStyle } =
    $props();

  const background = $derived(
    overlayPanelBackground(style.backgroundEnabled, style.backgroundOpacity),
  );
</script>

<div
  class="counter-rings"
  class:has-background={background !== undefined}
  style:background
  style:gap={`${style.columnGap}px`}
  style:font-size={`${style.fontSize}px`}
  style:color={style.nameColor}
  style:--overlay-text-shadow={overlayTextShadow(style.textShadowEnabled)}
  style:--ring-track={textRowTrackCss(style)}
  style:--ring-color={style.progressColor}
  style:--ring-opacity={style.progressOpacity}
>
  {#each rows as row (row.key)}
    {@const now = row.temporal ? overlayNow() : 0}
    {@const value = row.temporal
      ? formatTimerText(hudTemporalRemainingMs(row.temporal, now))
      : row.valueText}
    {@const percent = row.temporal
      ? hudTemporalProgressPercent(row.temporal, now)
      : row.progressPercent}
    <div class="counter">
      <ProgressRing
        label={row.label}
        progress={row.showProgress ? percent / 100 : 0}
      >
        <text
          x="32"
          y="32"
          text-anchor="middle"
          dominant-baseline="central"
          fill={style.valueColor}
          font-size={Math.min(23, 66 / value.length)}>{value}</text
        >
      </ProgressRing>
      <span>{row.label}</span>
    </div>
  {:else}
    <!-- Empty groups still need a draggable target in the layout editor. -->
    <ProgressRing
      label={t("skillMonitor.customPanel.entries.empty")}
      progress={0}
      placeholder
    >
      <text
        x="32"
        y="32"
        text-anchor="middle"
        dominant-baseline="central"
        fill={style.valueColor}
      >
        {t("gameOverlay.timer.empty")}
      </text>
    </ProgressRing>
  {/each}
</div>

<style>
  .counter-rings {
    display: flex;
    width: max-content;
    align-items: flex-start;
  }

  .has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  .counter {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }

  text {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    paint-order: stroke;
    stroke: rgba(0, 0, 0, 0.6);
    stroke-width: 2px;
    stroke-linejoin: round;
  }

  span {
    max-width: 8em;
    text-align: center;
    font-weight: 600;
    line-height: 1.2;
    white-space: normal;
    text-wrap: balance;
    overflow-wrap: anywhere;
    text-shadow: var(--overlay-text-shadow, 0 1px 2px #000, 0 0 4px #000);
  }
</style>
