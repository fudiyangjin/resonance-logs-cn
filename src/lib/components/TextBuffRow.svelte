<!--
  A HUD text row (buff, counter, boss mechanic, …): its name, then its
  stack count and value, on a `HudBarRow`. A row with a countdown follows
  the clock for its value and alert; every row draws its track, the fill
  only while it has progress.
-->
<script lang="ts">
  import HudBarRow from "$lib/components/hud/HudBarRow.svelte";
  import {
    hudTemporalAlert,
    hudTemporalRemainingMs,
  } from "$lib/hud-temporal.svelte.js";
  import { textRowMotion, type TextRowData } from "$lib/hud-text-row";
  import { overlayNow } from "../../routes/game-overlay/overlay-clock.svelte.js";
  import { formatTimerText } from "../../routes/game-overlay/overlay-utils";

  interface Props {
    row: TextRowData;
    /** Draw the icon cell; it stays empty for a row without an icon, so the
     * bars still line up. */
    showIcon?: boolean | undefined;
  }

  let { row, showIcon = false }: Props = $props();

  const temporalNow = $derived(row.temporal ? overlayNow() : 0);
  const valueText = $derived(
    row.temporal
      ? formatTimerText(hudTemporalRemainingMs(row.temporal, temporalNow))
      : row.valueText,
  );
  const fill = $derived(row.showProgress ? textRowMotion(row) : undefined);
  const alert = $derived(
    row.temporal ? hudTemporalAlert(row.temporal, temporalNow) : row.alert,
  );
</script>

<HudBarRow
  {fill}
  icon={showIcon ? (row.icon ?? null) : undefined}
  {alert}
  opacity={row.isPlaceholder || row.inactive ? 0.6 : undefined}
>
  {#snippet start()}{row.label}{/snippet}
  {#snippet end()}
    {#if row.metaText}
      <span class="meta">{row.metaText}</span>
    {/if}
    <span class="value">{valueText}</span>
  {/snippet}
</HudBarRow>

<style>
  .meta {
    font-size: max(10px, calc(var(--row-font-size, 14px) - 1px));
  }

  .value {
    font-weight: 600;
  }
</style>
