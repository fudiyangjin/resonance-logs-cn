<script lang="ts">
  import type { BuffGroup } from "$lib/settings-store";
  import IconBuffCell from "./IconBuffCell.svelte";
  import type { IconBuffDisplay } from "./overlay-types";

  let {
    group,
    buffs,
  }: {
    group: BuffGroup;
    buffs: IconBuffDisplay[];
  } = $props();
</script>

<div class="buff-group-container">
  <div
    class="buff-group-grid"
    style:grid-template-columns={`repeat(${Math.max(1, group.columns)}, ${group.iconSize + 8}px)`}
    style:grid-template-rows={`repeat(${Math.max(1, group.rows)}, auto)`}
    style:gap={`${Math.max(0, group.gap)}px`}
  >
    {#each buffs as buff (buff.baseId)}
      <IconBuffCell
        {buff}
        iconSize={group.iconSize}
        showName={group.showName}
        showTime={group.showTime}
        showLayer={group.showLayer}
      />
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
</style>
