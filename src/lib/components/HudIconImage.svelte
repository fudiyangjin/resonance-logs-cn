<!--
  A HUD icon filling its box. A player's icon file can vanish from disk
  (asset protocol 403): the image then falls back to `icon.fallbackSrc` (the
  game's sprite), and hides rather than render a broken image.
-->
<script lang="ts">
  import type { HudIcon } from "$lib/hud-text-row";

  interface Props {
    icon: HudIcon;
    /** Empty when the icon sits beside its own name (decorative). */
    alt: string;
  }

  let { icon, alt }: Props = $props();

  // Keyed by the failed src itself, so a changed icon (e.g. a newly
  // imported override) resets the fallback automatically.
  let failedSrc = $state<string | null>(null);
  const src = $derived.by(() => {
    if (failedSrc === null) return icon.src;
    if (failedSrc === icon.src) return icon.fallbackSrc ?? null;
    if (failedSrc === icon.fallbackSrc) return null;
    return icon.src;
  });
</script>

{#if src}
  <img class="hud-icon-image" {src} {alt} onerror={() => (failedSrc = src)} />
{/if}

<style>
  .hud-icon-image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
</style>
