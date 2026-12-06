<!--
  The box of a HUD text panel: its background and text shadow, and the CSS
  variables its rows draw with (sizes from `textRowSizes`), set once for
  every row.
  `layout`: `rows` stacks its rows, `sections` its `TextRowSection`s, and
  `custom` leaves the layout to the panel, which reads `--row-width` (the
  battle roster's grid).
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    textRowSizes,
    textRowTrackCss,
    type TextRowPanel,
  } from "$lib/hud-text-row";
  import {
    overlayPanelBackground,
    overlayTextShadow,
  } from "$lib/overlay-text-style";
  import type { CustomPanelStyle } from "$lib/settings-store";

  interface Props {
    panel: TextRowPanel;
    /** The panel's style, as drawn (shared style and text style applied). */
    style: CustomPanelStyle;
    layout?: "rows" | "sections" | "custom" | undefined;
    children: Snippet;
  }

  let { panel, style, layout = "rows", children }: Props = $props();

  const sizes = $derived(textRowSizes(panel, style));
  const background = $derived(
    overlayPanelBackground(style.backgroundEnabled, style.backgroundOpacity),
  );
  // While the width follows the content, the panel stays within its range.
  const autoRange = $derived(
    sizes.width === null && typeof sizes.autoWidth !== "number"
      ? sizes.autoWidth
      : null,
  );
</script>

<div
  class="text-row-panel"
  class:has-background={background !== undefined}
  style:background
  style:min-width={autoRange ? `${autoRange[0]}px` : undefined}
  style:max-width={autoRange ? `${autoRange[1]}px` : undefined}
  style:--overlay-text-shadow={overlayTextShadow(style.textShadowEnabled)}
  style:--row-gap={`${style.gap}px`}
  style:--row-font-size={`${style.fontSize}px`}
  style:--row-height={`${sizes.height}px`}
  style:--row-width={sizes.width === null ? undefined : `${sizes.width}px`}
  style:--row-name-color={style.nameColor}
  style:--row-value-color={style.valueColor}
  style:--row-progress-color={style.progressColor}
  style:--row-progress-opacity={style.progressOpacity}
  style:--row-track={textRowTrackCss(style)}
>
  {#if layout === "custom"}
    {@render children()}
  {:else}
    <div
      class="text-row-body"
      class:sections={layout === "sections"}
      style:width={sizes.width === null ? undefined : `${sizes.width}px`}
    >
      {@render children()}
    </div>
  {/if}
</div>

<style>
  .text-row-panel.has-background {
    padding: 6px;
    border-radius: 10px;
    border: 1px solid rgba(148, 163, 184, 0.24);
  }

  .text-row-body {
    display: flex;
    flex-direction: column;
    gap: var(--row-gap, 6px);
  }

  .text-row-body.sections {
    gap: 10px;
  }
</style>
