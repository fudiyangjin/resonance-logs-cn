<!--
  The classic text-buff row: name and value on one line, a thin bar under
  them. Colors and font size come from its `TextRowPanel`'s CSS variables.
-->
<script lang="ts">
  import { barMotion } from "$lib/bar-motion.svelte.js";
  import {
    hudTemporalAlert,
    hudTemporalRemainingMs,
  } from "$lib/hud-temporal.svelte.js";
  import { textRowMotion, type TextRowData } from "$lib/hud-text-row";
  import { overlayNow } from "./overlay-clock.svelte.js";
  import { formatTimerText } from "./overlay-utils";

  interface Props {
    row: TextRowData;
  }

  let { row }: Props = $props();

  const temporalNow = $derived(row.temporal ? overlayNow() : 0);
  const valueText = $derived(
    row.temporal
      ? formatTimerText(hudTemporalRemainingMs(row.temporal, temporalNow))
      : row.valueText,
  );
  const progressMotion = $derived(textRowMotion(row));
  const alert = $derived(
    row.temporal ? hudTemporalAlert(row.temporal, temporalNow) : row.alert,
  );
</script>

<div
  class="text-buff-row"
  class:placeholder={row.isPlaceholder || row.inactive}
  class:alert-flash={alert?.flash === true}
  style:--alert-color={alert?.highlightColor}
  style:--alert-flash-duration={alert
    ? `${alert.flashIntervalMs}ms`
    : undefined}
>
  <div class="text-buff-name">{row.label}</div>
  <div class="text-buff-right">
    {#if row.metaText}
      <span class="text-buff-layer">{row.metaText}</span>
    {/if}
    <span class="text-buff-time">{valueText}</span>
  </div>

  {#if row.showProgress}
    <div class="text-buff-decay">
      <div
        class="text-buff-decay-fill"
        {@attach barMotion(() => progressMotion)}
        style:background={alert?.applyToProgress
          ? alert.highlightColor
          : undefined}
      ></div>
    </div>
  {/if}
</div>

<style>
  .text-buff-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px 8px;
  }

  .text-buff-row.placeholder {
    opacity: 0.6;
  }

  .text-buff-row.alert-flash {
    animation: buff-alert-flash var(--alert-flash-duration, 600ms) ease-in-out
      infinite alternate;
  }

  .text-buff-name,
  .text-buff-time,
  .text-buff-layer {
    line-height: 1.2;
    text-shadow: var(
      --overlay-text-shadow,
      0 0 3px rgba(0, 0, 0, 1),
      0 0 6px rgba(0, 0, 0, 0.7),
      0 1px 2px rgba(0, 0, 0, 0.9)
    );
  }

  .text-buff-name {
    min-width: 0;
    color: var(--alert-color, var(--row-name-color, #ffffff));
    font-size: var(--row-font-size, 14px);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .text-buff-right {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  .text-buff-time,
  .text-buff-layer {
    color: var(--alert-color, var(--row-value-color, #ffffff));
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .text-buff-time {
    font-size: var(--row-font-size, 14px);
    font-weight: 600;
  }

  .text-buff-layer {
    font-size: max(10px, calc(var(--row-font-size, 14px) - 1px));
  }

  .text-buff-decay {
    grid-column: 1 / -1;
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.2);
    overflow: hidden;
  }

  .text-buff-decay-fill {
    width: 100%;
    height: 100%;
    background: var(--row-progress-color, #ffffff);
    opacity: var(--row-progress-opacity, 0.4);
    transform-origin: left center;
    will-change: transform;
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
