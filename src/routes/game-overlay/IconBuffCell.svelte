<script lang="ts">
  import HudIconImage from "$lib/components/HudIconImage.svelte";
  import {
    hudTemporalAlert,
    hudTemporalRemainingMs,
  } from "$lib/hud-temporal.svelte.js";
  import { panelIconSize } from "../hud-overlay/hud-panel-context";
  import { iconBuffCellWidth, iconBuffTimeFontSize } from "./icon-buff-metrics";
  import type { IconBuffDisplay } from "./overlay-types";
  import { overlayNow } from "./overlay-clock.svelte.js";
  import { formatTimerText } from "./overlay-utils";

  let {
    buff,
    iconSize,
    showName = true,
    showTime = true,
    showLayer = true,
  }: {
    buff: IconBuffDisplay;
    iconSize: number;
    showName?: boolean;
    showTime?: boolean;
    showLayer?: boolean;
  } = $props();

  const temporalNow = $derived(buff.temporal ? overlayNow() : 0);
  const alert = $derived(
    buff.temporal
      ? hudTemporalAlert(buff.temporal, temporalNow)
      : buff.alert,
  );
  const timeText = $derived(
    buff.temporal
      ? formatTimerText(hudTemporalRemainingMs(buff.temporal, temporalNow))
      : buff.text,
  );

  const icon = $derived({ src: buff.iconSrc, fallbackSrc: buff.fallbackSrc });
  // A single icon panel being resized in the layout editor previews here.
  const size = panelIconSize(() => iconSize);
  const cellWidth = $derived(iconBuffCellWidth(size.value));
</script>

<div
  class="icon-buff-cell"
  class:placeholder={buff.isPlaceholder || buff.inactive}
  class:alert-active={Boolean(alert)}
  class:alert-flash={alert?.flash === true}
  style:width={`${cellWidth}px`}
  style:--alert-color={alert?.highlightColor}
  style:--alert-flash-duration={alert
    ? `${alert.flashIntervalMs}ms`
    : undefined}
>
  {#if showName}
    <div
      class="buff-name-label"
      style:max-width={`${cellWidth}px`}
      style:color={alert?.highlightColor}
    >
      {buff.name.slice(0, 6)}
    </div>
  {/if}

  <div
    class="buff-icon-wrap"
    style:width={`${size.value}px`}
    style:height={`${size.value}px`}
  >
    <HudIconImage {icon} alt={buff.name} />

    {#if showLayer && buff.layer > 1}
      <div class="layer-badge">{buff.layer}</div>
    {/if}
  </div>

  {#if showTime}
    <div
      class="buff-time"
      style:font-size={`${iconBuffTimeFontSize(size.value)}px`}
      style:color={alert?.highlightColor}
    >
      {timeText}
    </div>
  {/if}
</div>

<style>
  /* Name 10px, 2px gaps, line-height 1: mirrored by icon-buff-metrics.ts. */
  .icon-buff-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 52px;
  }

  .icon-buff-cell.placeholder {
    opacity: 0.6;
  }

  .icon-buff-cell.alert-active .buff-icon-wrap {
    border-color: var(--alert-color, #ef4444);
    box-shadow:
      0 0 0 2px var(--alert-color, #ef4444),
      0 0 8px var(--alert-color, #ef4444);
  }

  .icon-buff-cell.alert-flash .buff-icon-wrap {
    animation: buff-alert-flash var(--alert-flash-duration, 600ms) ease-in-out
      infinite alternate;
  }

  .buff-name-label {
    font-size: 10px;
    color: #ffffff;
    text-shadow: var(--overlay-text-shadow, 0 0 3px rgba(0, 0, 0, 0.9));
    line-height: 1;
    max-width: 52px;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .buff-icon-wrap {
    position: relative;
    width: 44px;
    height: 44px;
    border-radius: 6px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.15);
    background: transparent;
  }

  .buff-time {
    font-size: 12px;
    font-weight: 600;
    color: #ffffff;
    text-shadow: var(--overlay-text-shadow, 0 0 3px rgba(0, 0, 0, 0.9));
    line-height: 1;
  }

  .layer-badge {
    position: absolute;
    right: 2px;
    top: 2px;
    padding: 1px 4px;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.65);
    color: #ffffff;
    font-size: 9px;
    font-weight: 600;
    line-height: 1;
  }

  @keyframes buff-alert-flash {
    0% {
      opacity: 1;
      filter: brightness(1);
    }

    100% {
      opacity: 0.45;
      filter: brightness(1.6);
    }
  }
</style>
