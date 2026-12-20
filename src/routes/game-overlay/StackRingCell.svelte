<!--
  One circle for a stack that builds toward a charge (moonstrike's divine
  sickle): the ring and the number are the stack buff's layers, the filled
  disc is the held charge buff. Purple disc = one in hand, closed ring = the
  next one is ready too.
-->
<script lang="ts">
  import ProgressRing from "$lib/components/hud/ProgressRing.svelte";
  import type { StackRingResourceDefinition } from "$lib/skill-mappings";
  import { readStackRing, stackRingState } from "$lib/stack-ring";
  import { buffMap, isLayoutScaffold } from "./overlay-state.svelte.js";

  let { resource }: { resource: StackRingResourceDefinition } = $props();

  const live = $derived(readStackRing(buffMap(), resource));
  // Absent buffs keep an empty ring while editing so the section can be placed.
  const placeholder = $derived(live === null && isLayoutScaffold());
  const ring = $derived(
    live ?? (placeholder ? stackRingState(0, false, resource.threshold) : null),
  );

  let disc = $state<SVGCircleElement>();
  let wasCharged: boolean | null = null;

  // One flash when the charge arrives, never on mount.
  $effect(() => {
    const charged = ring?.charged ?? false;
    if (
      charged &&
      wasCharged === false &&
      disc &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      disc.animate(
        [
          { transform: "scale(1)", filter: "brightness(1)" },
          { transform: "scale(1.14)", filter: "brightness(1.5)", offset: 0.4 },
          { transform: "scale(1)", filter: "brightness(1)" },
        ],
        { duration: 250, easing: "ease-out" },
      );
    }
    wasCharged = charged;
  });
</script>

{#if ring}
  <ProgressRing
    label={resource.label}
    progress={ring.progress}
    glow={ring.full}
    {placeholder}
  >
    <circle
      bind:this={disc}
      class="disc"
      class:charged={ring.charged}
      cx="32"
      cy="32"
      r="21"
    />
    <text
      class="layer"
      x="32"
      y="32"
      text-anchor="middle"
      dominant-baseline="central"
      font-size={ring.layer >= 10 ? 21 : 23}
    >
      {ring.layer}
    </text>
  </ProgressRing>
{/if}

<style>
  .disc {
    fill: transparent;
    transform-box: fill-box;
    transform-origin: center;
  }

  .disc.charged {
    fill: #7c3aed;
  }

  .layer {
    fill: #ffffff;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    paint-order: stroke;
    stroke: rgba(0, 0, 0, 0.6);
    stroke-width: 3px;
    stroke-linejoin: round;
  }
</style>
