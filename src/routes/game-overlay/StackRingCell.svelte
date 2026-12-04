<!--
  One circle for a stack that builds toward a charge (moonstrike's divine
  sickle): the ring and the number are the stack buff's layers, the filled
  disc is the held charge buff. Purple disc = one in hand, closed ring = the
  next one is ready too.
-->
<script lang="ts">
  import type { StackRingResourceDefinition } from "$lib/skill-mappings";
  import { readStackRing, stackRingState } from "$lib/stack-ring";
  import { buffMap, isLayoutScaffold } from "./overlay-state.svelte.js";

  let { resource }: { resource: StackRingResourceDefinition } = $props();

  const RADIUS = 27;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  const live = $derived(readStackRing(buffMap(), resource));
  // Absent buffs keep an empty ring while editing so the section can be placed.
  const placeholder = $derived(live === null && isLayoutScaffold());
  const ring = $derived(
    live ??
      (placeholder ? stackRingState(0, false, resource.threshold) : null),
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
  {@const partial = ring.progress > 0 && ring.progress < 1}
  <svg
    class="stack-ring"
    class:full={ring.full}
    class:placeholder
    width="64"
    height="64"
    viewBox="0 0 64 64"
  >
    <title>{resource.label}</title>
    <circle class="backing" cx="32" cy="32" r="31" />
    <circle class="track" cx="32" cy="32" r={RADIUS} />
    <circle
      class="arc"
      cx="32"
      cy="32"
      r={RADIUS}
      stroke-linecap={partial ? "round" : "butt"}
      stroke-dasharray={CIRCUMFERENCE}
      style:stroke-dashoffset={`${CIRCUMFERENCE * (1 - ring.progress)}px`}
      transform="rotate(-90 32 32)"
    />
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
  </svg>
{/if}

<style>
  .stack-ring {
    display: block;
    overflow: visible;
    pointer-events: none;
  }

  .stack-ring.placeholder {
    opacity: 0.6;
  }

  .backing {
    fill: rgba(10, 6, 22, 0.72);
  }

  .track,
  .arc {
    fill: none;
    stroke-width: 6;
  }

  .track {
    stroke: rgba(214, 180, 255, 0.22);
  }

  .arc {
    stroke: #d6b4ff;
    transition: stroke-dashoffset 150ms ease-out;
  }

  .stack-ring.full .arc {
    filter: drop-shadow(0 0 3px #b57bff) drop-shadow(0 0 6px #b57bff);
  }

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

  @media (prefers-reduced-motion: reduce) {
    .arc {
      transition: none;
    }
  }
</style>
