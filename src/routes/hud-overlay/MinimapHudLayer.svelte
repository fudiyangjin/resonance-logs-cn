<script lang="ts">
  import { SETTINGS } from "$lib/settings-store";
  import HudPanel from "./HudPanel.svelte";
  import { hudViewport } from "./hud-viewport.svelte";
  import MinimapCanvas from "../minimap-overlay/minimap-canvas.svelte";
  import MinimapInfobar from "../minimap-overlay/minimap-infobar.svelte";
  import { minimapSnapshot } from "../minimap-overlay/minimap-runtime.svelte.js";
  import { minimapPanelTarget } from "../minimap-overlay/minimap-state.svelte.js";

  const snapshot = $derived(minimapSnapshot());
  const minimapSettings = $derived(SETTINGS.minimap.state);
  const mapTarget = minimapPanelTarget("mapPanel");
  const infoTarget = minimapPanelTarget("infoPanel");
</script>

<div class="hud-layer">
  {#if minimapSettings.showMapPanel}
    <HudPanel
      target={mapTarget}
      scaleMode="width"
      width={minimapSettings.mapPanel.width}
    >
      <MinimapCanvas {snapshot} pixelRatio={hudViewport.layout?.scale ?? 1} />
    </HudPanel>
  {/if}

  {#if minimapSettings.showInfoPanel}
    <HudPanel
      target={infoTarget}
      width={minimapSettings.infoPanel.width}
      class="info-panel"
    >
      <MinimapInfobar {snapshot} />
    </HudPanel>
  {/if}
</div>

<style>
  .hud-layer {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .hud-layer :global(.info-panel) {
    min-width: 220px;
  }
</style>
