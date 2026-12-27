<script lang="ts">
  import type { PlayerBuildSnapshot, TeammateDetail } from "$lib/bindings";
  import { hudBuildPlacement } from "../monster-overlay/team-panel-detail.svelte";
  import {
    loadTeamPanelGame,
    teamPanelGame,
  } from "../monster-overlay/team-panel-frame.svelte";
  import { TEAM_DETAIL_SIZE } from "../monster-overlay/team-panel-geometry";

  let {
    snapshot,
    hideName = false,
  }: {
    snapshot: PlayerBuildSnapshot | TeammateDetail | null | undefined;
    hideName?: boolean;
  } = $props();

  const card = import("$lib/components/player-build/PlayerBuildCard.svelte");
  // offsetHeight is in layout pixels, independent of the scale used for placement.
  let height = $state<number>(TEAM_DETAIL_SIZE.height);
  const placement = $derived(hudBuildPlacement(height));

  $effect(() => {
    if (!teamPanelGame()) void loadTeamPanelGame();
  });
</script>

{#if placement && snapshot !== undefined}
  <div
    class="teammate-detail"
    style:width={`${TEAM_DETAIL_SIZE.width}px`}
    style:min-height={`${TEAM_DETAIL_SIZE.height}px`}
    bind:offsetHeight={height}
    style:left={`${placement.left}px`}
    style:top={`${placement.top}px`}
    style:transform={`scale(${placement.scale})`}
  >
    {#await card then { default: DetailCard }}
      <DetailCard {snapshot} {hideName} hud />
    {/await}
  </div>
{/if}

<style>
  .teammate-detail {
    position: absolute;
    z-index: 40;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    pointer-events: none;
    transform-origin: top left;
  }
</style>
