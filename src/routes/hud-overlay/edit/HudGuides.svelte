<!--
  Alignment guides, the game window outline and the resize readout, drawn in
  canvas coordinates above the panels. Purely visual: never takes the pointer.
-->
<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import { hudEditor } from "./hud-editor.svelte";

  const gameRect = $derived(hudEditor.gameOutline);
  const homes = $derived(Object.entries(hudEditor.attachedHomes));
  const guides = $derived(hudEditor.guides);
  const readout = $derived(hudEditor.readout);
</script>

<div class="hud-guides" aria-hidden="true">
  {#if gameRect}
    <div
      class="game-outline"
      style:left={`${gameRect.left}px`}
      style:top={`${gameRect.top}px`}
      style:width={`${gameRect.width}px`}
      style:height={`${gameRect.height}px`}
    >
      <span class="game-label">{t("hudEdit.gameWindow")}</span>
    </div>
  {/if}

  <!-- Where a detached panel sits on the game's UI; dragging it there snaps. -->
  {#each homes as [id, home] (id)}
    <div
      class="home-outline"
      style:left={`${home.left}px`}
      style:top={`${home.top}px`}
      style:width={`${home.width}px`}
      style:height={`${home.height}px`}
    >
      <span class="home-label">{t("hudEdit.attachedHome")}</span>
    </div>
  {/each}

  {#each guides as guide, index (index)}
    {#if guide.axis === "x"}
      <div
        class="guide vertical"
        style:left={`${guide.at}px`}
        style:top={`${guide.from}px`}
        style:height={`${guide.to - guide.from}px`}
      ></div>
    {:else}
      <div
        class="guide horizontal"
        style:top={`${guide.at}px`}
        style:left={`${guide.from}px`}
        style:width={`${guide.to - guide.from}px`}
      ></div>
    {/if}
  {/each}

  {#if readout}
    <div
      class="readout"
      style:left={`${readout.x + 14}px`}
      style:top={`${readout.y + 14}px`}
    >
      {readout.text}
    </div>
  {/if}
</div>

<style>
  .hud-guides {
    position: absolute;
    inset: 0;
    z-index: 900;
    pointer-events: none;
  }

  .game-outline {
    position: absolute;
    box-sizing: border-box;
    border: 1px dashed var(--overlay-edit-game-outline);
  }

  .game-label {
    position: absolute;
    top: 4px;
    left: 6px;
    padding: 1px 6px;
    border-radius: 4px;
    color: var(--overlay-edit-toolbar-text);
    background: rgba(15, 23, 42, 0.7);
    font-size: 11px;
  }

  .home-outline {
    position: absolute;
    box-sizing: border-box;
    border: 1px dashed var(--overlay-edit-guide);
    border-radius: 3px;
  }

  .home-label {
    position: absolute;
    bottom: 100%;
    left: 0;
    margin-bottom: 2px;
    padding: 1px 6px;
    border-radius: 4px;
    color: var(--overlay-edit-toolbar-text);
    background: rgba(15, 23, 42, 0.7);
    font-size: 11px;
    white-space: nowrap;
  }

  .guide {
    position: absolute;
    background: var(--overlay-edit-guide);
  }

  .guide.vertical {
    width: 1px;
    translate: -0.5px 0;
  }

  .guide.horizontal {
    height: 1px;
    translate: 0 -0.5px;
  }

  .readout {
    position: absolute;
    padding: 2px 8px;
    border-radius: 6px;
    color: var(--overlay-edit-primary-text);
    background: var(--overlay-edit-primary);
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
</style>
