<!-- A unit interval around an SVG center supplied by the caller. -->
<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    label: string;
    progress: number;
    glow?: boolean;
    placeholder?: boolean;
    children: Snippet;
  }

  let {
    label,
    progress,
    glow = false,
    placeholder = false,
    children,
  }: Props = $props();

  const RADIUS = 27;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
</script>

<svg class:placeholder width="64" height="64" viewBox="0 0 64 64">
  <title>{label}</title>
  <circle cx="32" cy="32" r="31" fill="rgba(10, 6, 22, 0.72)" />
  <circle class="track" cx="32" cy="32" r={RADIUS} />
  <circle
    class="arc"
    class:glow
    visibility={progress > 0 ? "visible" : "hidden"}
    cx="32"
    cy="32"
    r={RADIUS}
    stroke-linecap={progress > 0 && progress < 1 ? "round" : "butt"}
    stroke-dasharray={CIRCUMFERENCE}
    style:stroke-dashoffset={`${CIRCUMFERENCE * (1 - progress)}px`}
    transform="rotate(-90 32 32)"
  />
  {@render children()}
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    pointer-events: none;
  }

  .placeholder {
    opacity: 0.6;
  }

  .track,
  .arc {
    fill: none;
    stroke-width: 6;
  }

  .track {
    stroke: var(--ring-track, rgba(214, 180, 255, 0.22));
  }

  .arc {
    stroke: var(--ring-color, #d6b4ff);
    stroke-opacity: var(--ring-opacity, 1);
    transition: stroke-dashoffset 150ms ease-out;
  }

  .glow {
    filter: drop-shadow(0 0 3px #b57bff) drop-shadow(0 0 6px #b57bff);
  }

  @media (prefers-reduced-motion: reduce) {
    .arc {
      transition: none;
    }
  }
</style>
