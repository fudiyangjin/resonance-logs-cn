<script lang="ts">
  import { onMount } from "svelte";
  import "../overlay-edit-theme.css";
  import { initBuffIconDir } from "$lib/buff-icon-dir.svelte";
  import {
    overlayCustomFontFamily,
    setupOverlayCustomFonts,
  } from "$lib/overlay-custom-font.svelte";
  import DamageHudLayer from "./DamageHudLayer.svelte";
  import GameHudLayer from "./GameHudLayer.svelte";
  import HudBuildCard from "./HudBuildCard.svelte";
  import MinimapHudLayer from "./MinimapHudLayer.svelte";
  import MonsterHudLayer from "./MonsterHudLayer.svelte";
  import HudEditToolbar from "./edit/HudEditToolbar.svelte";
  import HudGuides from "./edit/HudGuides.svelte";
  import { hudEditor } from "./edit/hud-editor.svelte";
  import { hudBuild } from "./hud-build.svelte";
  import {
    initHudOverlay,
    onHudCanvasPointerDown,
  } from "./hud-events.svelte.js";
  import { isHudEditing, isHudLayerShown } from "./hud-runtime.svelte.js";
  import { hudViewport } from "./hud-viewport.svelte";

  const editing = $derived(isHudEditing());
  const fontFamily = $derived(overlayCustomFontFamily());
  const canvas = $derived(hudViewport.canvas);
  const base = $derived(hudViewport.base);
  const groupOffset = $derived(hudEditor.groupOffset);

  setupOverlayCustomFonts();
  void initBuffIconDir();
  onMount(initHudOverlay);
</script>

<!-- Pointer down on empty canvas clears the selection; dragging from there
     moves the whole layout. -->
<svelte:window onpointerdown={onHudCanvasPointerDown} />

<div
  class="hud-root"
  class:editing
  class:moving-all={groupOffset !== null}
  style:font-family={fontFamily}
>
  <!-- One logical pixel size across the entire desktop, even on mixed-DPI displays. -->
  <div
    class="hud-canvas"
    style:width={`${canvas.width}px`}
    style:height={`${canvas.height}px`}
    style:transform={hudViewport.zoom === 1
      ? undefined
      : `scale(${hudViewport.zoom})`}
  >
    <!-- Every layer moves together while the whole layout is dragged; the
         guides and the game window outline stay put. -->
    <div
      class="hud-layers"
      style:translate={groupOffset && !hudViewport.multiScreen
        ? `${groupOffset.x}px ${groupOffset.y}px`
        : undefined}
    >
      {#if isHudLayerShown("game")}
        <div class="domain-layer game-layer">
          <GameHudLayer />
        </div>
      {/if}

      {#if isHudLayerShown("monster")}
        <div class="domain-layer monster-layer">
          <MonsterHudLayer />
        </div>
      {/if}

      {#if isHudLayerShown("damage")}
        <div class="domain-layer damage-layer">
          <DamageHudLayer {editing} />
        </div>
      {/if}

      {#if isHudLayerShown("minimap")}
        <div class="domain-layer minimap-layer">
          <MinimapHudLayer />
        </div>
      {/if}
    </div>

    {#if hudBuild.target && hudBuild.snapshot}
      <HudBuildCard
        snapshot={hudBuild.snapshot}
        hideName={hudBuild.target.hideName}
      />
    {/if}

    {#if editing}
      <HudGuides />
      <div
        class="toolbar-area"
        style:left={`${base.left}px`}
        style:top={`${base.top}px`}
        style:width={`${base.width}px`}
        style:height={`${base.height}px`}
      >
        <HudEditToolbar />
      </div>
    {/if}
  </div>
</div>

<style>
  .hud-root {
    position: relative;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: transparent;
    user-select: none;
  }

  .hud-root.editing {
    background-color: rgba(0, 0, 0, 0.22);
    background-image:
      linear-gradient(to right, rgba(255, 255, 255, 0.08) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.08) 1px, transparent 1px);
    background-size: 40px 40px;
    box-shadow: inset 0 0 0 3px var(--overlay-edit-frame);
  }

  .hud-canvas {
    position: absolute;
    transform-origin: top left;
    top: 0;
    left: 0;
  }

  .toolbar-area {
    position: absolute;
    pointer-events: none;
  }

  .hud-root.editing {
    cursor: grab;
  }

  .hud-root.moving-all {
    cursor: grabbing;
  }

  .hud-layers,
  .domain-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .game-layer {
    z-index: 10;
  }

  .monster-layer {
    z-index: 20;
  }

  .damage-layer {
    z-index: 25;
  }

  .minimap-layer {
    z-index: 30;
  }

  /* One stacking context while editing, so a selected panel of any layer can
     come to the front. */
  .editing .domain-layer {
    z-index: auto;
  }

  :global(.overlay-group) {
    position: absolute;
    pointer-events: auto;
  }

  :global(html),
  :global(body) {
    width: 100%;
    height: 100%;
    margin: 0;
    overflow: hidden;
    background: transparent !important;
  }
</style>
