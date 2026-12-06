<!--
  One monster of the battle roster on a `HudBarRow`: ★ for the current
  target, the name and its kind on the left; distance, HP, the percentage
  and whom it attacks instead (tank mode) on the right, wrapping under the
  name when narrow. A monster shown only for its watched skills has no HP,
  so no bar.
-->
<script lang="ts">
  import HudBarRow from "$lib/components/hud/HudBarRow.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import type { MonsterRosterRow } from "./monster-types";

  interface Props {
    row: MonsterRosterRow;
  }

  let { row }: Props = $props();

  const LOOSE_COLOR = "#f87171";
  const TARGET_RING = "rgba(250, 204, 21, 0.7)";
</script>

{#snippet name()}
  {#if row.isTarget}<span class="target-mark">★</span>{/if}
  {row.name}
  {#if row.kind !== "normal"}
    <span class="kind-tag kind-{row.kind}">
      {t(`monsterOverlay.roster.kind.${row.kind}`)}
    </span>
  {/if}
{/snippet}

{#snippet values()}
  {#if row.distanceText}
    <span class="meta">{row.distanceText}</span>
  {/if}
  {#if row.hpText}
    <span class="meta">{row.hpText}</span>
  {/if}
  <span class="percent">{row.percentText}</span>
  {#if row.looseTargetName}
    <span class="percent" style:color={LOOSE_COLOR}>
      → {row.looseTargetName}
    </span>
  {/if}
{/snippet}

<HudBarRow
  fill={row.skillOnly ? undefined : { kind: "static", scale: row.ratio }}
  track={!row.skillOnly}
  opacity={row.skillOnly ? 0.85 : undefined}
  outline={row.isTarget ? TARGET_RING : undefined}
  wrap
  start={name}
  end={row.skillOnly ? undefined : values}
/>

<style>
  .target-mark {
    color: #facc15;
    margin-right: 2px;
  }

  .kind-tag {
    margin-left: 4px;
    font-weight: 700;
  }

  .kind-tag,
  .meta {
    font-size: max(10px, calc(var(--row-font-size, 14px) - 2px));
  }

  .kind-boss {
    color: #f59e0b;
  }

  .kind-elite {
    color: #a78bfa;
  }

  .percent {
    min-width: 0;
    max-width: 100%;
    font-weight: 600;
  }
</style>
