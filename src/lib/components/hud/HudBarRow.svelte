<!--
  One row of a HUD text panel: an optional icon cell, then the bar (its
  track and fill) with the `start` content (a name) on the left and the
  `end` content (values) on the right, at least half a character apart.
  Sizes and colors come from the CSS variables of its `TextRowPanel`; an
  alert recolors and flashes its own row.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { barMotion, type BarMotion } from "$lib/bar-motion.svelte.js";
  import HudIconImage from "$lib/components/HudIconImage.svelte";
  import type { HudAlertState } from "$lib/hud-temporal.svelte.js";
  import type { HudIcon } from "$lib/hud-text-row";

  interface Props {
    /** How the fill moves; none: an empty track. */
    fill?: BarMotion | undefined;
    /** False: no bar at all, for a row with nothing to measure. */
    track?: boolean | undefined;
    /** `undefined`: no icon cell; `null`: an empty one, so bars line up. */
    icon?: HudIcon | null | undefined;
    alert?: HudAlertState | undefined;
    /** Below 1 for a row shown but not live (placeholder, inactive). */
    opacity?: number | undefined;
    /** Ring around the bar, e.g. the roster's current target. */
    outline?: string | undefined;
    /** The end content wraps under the start when the row is narrow. */
    wrap?: boolean | undefined;
    start: Snippet;
    end?: Snippet | undefined;
  }

  let {
    fill,
    track = true,
    icon,
    alert,
    opacity,
    outline,
    wrap = false,
    start,
    end,
  }: Props = $props();
</script>

<div
  class="hud-bar-row"
  class:alert-flash={alert?.flash === true}
  style:opacity
  style:--alert-color={alert?.highlightColor}
  style:--alert-flash-duration={alert
    ? `${alert.flashIntervalMs}ms`
    : undefined}
>
  {#if icon !== undefined}
    <span class="hud-bar-icon">
      {#if icon}
        <HudIconImage {icon} alt="" />
      {/if}
    </span>
  {/if}

  <div class="hud-bar" style:--row-outline={outline}>
    {#if track}
      <div class="hud-bar-track">
        {#if fill}
          {@const motion = fill}
          <div
            class="hud-bar-fill"
            {@attach barMotion(() => motion)}
            style:background={alert?.applyToProgress
              ? alert.highlightColor
              : undefined}
          ></div>
        {/if}
      </div>
    {/if}

    <div class="hud-bar-content" class:wrap>
      <span class="hud-bar-start">{@render start()}</span>
      {#if end}
        <span class="hud-bar-end">{@render end()}</span>
      {/if}
    </div>
  </div>
</div>

<style>
  .hud-bar-row {
    display: flex;
    gap: 4px;
    min-height: var(--row-height, 20px);
  }

  .hud-bar-row.alert-flash {
    animation: hud-bar-alert-flash var(--alert-flash-duration, 600ms)
      ease-in-out infinite alternate;
  }

  .hud-bar-icon {
    flex: 0 0 auto;
    align-self: center;
    width: var(--row-height, 20px);
    height: var(--row-height, 20px);
    border-radius: 4px;
    overflow: hidden;
  }

  .hud-bar {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    border-radius: 6px;
    overflow: hidden;
  }

  .hud-bar-track {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--row-track, rgba(255, 255, 255, 0.16));
    overflow: hidden;
  }

  .hud-bar-fill {
    width: 100%;
    height: 100%;
    background: var(--row-progress-color, #ffffff);
    opacity: var(--row-progress-opacity, 0.4);
    transform-origin: left center;
    will-change: transform;
  }

  /* Drawn over the track, so the ring stays visible on any fill. */
  .hud-bar::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 2;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px var(--row-outline, transparent);
    pointer-events: none;
  }

  .hud-bar-content {
    position: relative;
    z-index: 1;
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: space-between;
    gap: 0.5em;
    min-width: 0;
    padding: 2px 6px;
    font-size: var(--row-font-size, 14px);
    text-shadow: var(
      --overlay-text-shadow,
      0 0 3px rgba(0, 0, 0, 1),
      0 0 6px rgba(0, 0, 0, 0.7),
      0 1px 2px rgba(0, 0, 0, 0.9)
    );
  }

  .hud-bar-start {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    color: var(--alert-color, var(--row-name-color, #ffffff));
    line-height: 1.2;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .hud-bar-end {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: baseline;
    gap: 0.5em;
    min-width: 0;
    color: var(--alert-color, var(--row-value-color, #ffffff));
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* Narrow rows keep every value: the end moves under the start. */
  .hud-bar-content.wrap {
    flex-wrap: wrap;
    row-gap: 2px;
  }

  .wrap > .hud-bar-start {
    flex: 1 1 3em;
  }

  .wrap > .hud-bar-end {
    flex: 0 1 auto;
    flex-wrap: wrap;
    justify-content: flex-end;
    max-width: 100%;
    margin-left: auto;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  @keyframes hud-bar-alert-flash {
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
