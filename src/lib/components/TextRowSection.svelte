<!--
  A titled group of rows in a sectioned `TextRowPanel` (one per boss).
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    title: string;
    placeholder?: boolean | undefined;
    children: Snippet;
  }

  let { title, placeholder = false, children }: Props = $props();
</script>

<section class="text-row-section" class:placeholder>
  <div class="text-row-section-title">{title}</div>
  <div class="text-row-section-rows">
    {@render children()}
  </div>
</section>

<style>
  .text-row-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .text-row-section.placeholder {
    opacity: 0.8;
  }

  .text-row-section-title {
    font-size: 12px;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.92);
    text-shadow: var(--overlay-text-shadow, 0 0 4px rgba(0, 0, 0, 0.9));
  }

  .text-row-section-rows {
    display: flex;
    flex-direction: column;
    gap: var(--row-gap, 6px);
  }
</style>
