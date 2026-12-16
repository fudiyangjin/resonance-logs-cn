<!--
  Root of every movable HUD panel: places it from its layout target, and in
  edit mode adds the frame, name tag and resize handle around it. The edit
  chrome is drawn outside the panel's box and counter-scaled, so the content
  sits exactly where it does outside edit mode at any scale.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ClassValue } from "svelte/elements";
  import { t } from "$lib/i18n/index.svelte";
  import { hudEditor } from "./edit/hud-editor.svelte";
  import { setHudPanelContext } from "./hud-panel-context";
  import { registerHudPanel } from "./hud-panels";
  import { panelPlacement } from "./hud-placement";
  import type { HudLayoutTarget } from "./layout-target";

  type Props = {
    target: HudLayoutTarget;
    /**
     * `transform` scales the panel, `width` scales only its width (the content
     * reflows), `none` leaves sizing to the content (icon sizes in px); while
     * such a panel is resized, its content redraws at the previewed size
     * (`panelIconSize`) instead of being scaled.
     */
    scaleMode?: "transform" | "width" | "none";
    /** Unscaled width; required for `scaleMode="width"`. */
    width?: number;
    /** Draw the edit frame; off for panels without a box of their own. */
    frame?: boolean;
    /**
     * For panels without a box of their own: changes whenever their contents
     * change shape, so they are measured again (a ResizeObserver on the empty
     * root never fires).
     */
    contentKey?: string | undefined;
    class?: ClassValue;
    children: Snippet;
  };

  let {
    target,
    scaleMode = "transform",
    width,
    frame = true,
    contentKey,
    class: className,
    children,
  }: Props = $props();

  const TAG_ROOM = 34;

  const editing = $derived(hudEditor.active);
  $effect(() => {
    // A box-less panel can change shape without firing ResizeObserver.
    if (editing && contentKey !== undefined) hudEditor.scheduleMeasure();
  });
  const selected = $derived(editing && hudEditor.selectedId === target.id);
  const preview = $derived(editing ? hudEditor.previewFor(target.id) : null);
  const placement = $derived(panelPlacement(target));
  const position = $derived(placement.position);
  const sizeValue = $derived(target.size?.value ?? 1);
  const scale = $derived(scaleMode === "transform" ? sizeValue : 1);
  const panelWidth = $derived(
    width === undefined
      ? undefined
      : scaleMode === "width"
        ? width * sizeValue
        : width,
  );
  // A pixel-sized panel draws its preview itself; others are scaled.
  const previewRatio = $derived(
    scaleMode === "none" ? 1 : (preview?.ratio ?? 1),
  );
  setHudPanelContext({
    get previewSize() {
      return scaleMode === "none" ? (preview?.size ?? null) : null;
    },
  });
  const transform = $derived(
    [
      scale !== 1 ? `scale(${scale})` : "",
      target.anchor === "bottom" ? "translateY(-100%)" : "",
    ]
      .filter(Boolean)
      .join(" ") || undefined,
  );
  const chromeScale = $derived(scale * previewRatio);
  const tagInside = $derived(
    editing &&
      (hudEditor.rects[target.id]?.top ?? Infinity) <
        (placement.screen?.canvas.top ?? 0) + TAG_ROOM,
  );
</script>

<div
  class={[
    "overlay-group",
    "hud-panel",
    className,
    { editing, selected, moving: preview !== null },
  ]}
  style:left={`${position.x}px`}
  style:top={`${position.y}px`}
  style:width={panelWidth === undefined ? undefined : `${panelWidth}px`}
  style:transform
  style:translate={preview && (preview.dx || preview.dy)
    ? `${preview.dx}px ${preview.dy}px`
    : undefined}
  style:scale={previewRatio !== 1 ? String(previewRatio) : undefined}
  style:--hud-chrome-scale={chromeScale}
  role="button"
  aria-roledescription={editing ? t("hudEdit.panelRole") : undefined}
  aria-pressed={editing ? selected : undefined}
  aria-label={target.label}
  tabindex={editing ? 0 : undefined}
  onpointerdown={(event) => hudEditor.pointerDown(target, event)}
  onpointermove={(event) => hudEditor.pointerMove(event)}
  onpointerup={(event) => hudEditor.pointerUp(event)}
  onpointercancel={(event) => hudEditor.pointerCancel(event)}
  onfocus={() => hudEditor.select(target.id)}
  {@attach editing ? registerHudPanel(() => target) : undefined}
>
  {@render children()}
  {#if editing}
    {#if frame}
      <div class="hud-edit-chrome hud-edit-frame" aria-hidden="true"></div>
    {/if}
    <div
      class="hud-edit-chrome hud-edit-tag"
      class:inside={tagInside}
      aria-hidden="true"
    >
      {target.label}
    </div>
    {#if target.size}
      <button
        type="button"
        class="hud-edit-chrome hud-edit-handle"
        class:top={target.anchor === "bottom"}
        data-hud-resize
        tabindex="-1"
        aria-label={t("hudEdit.resizeHandle", { name: target.label })}
      ></button>
    {/if}
  {/if}
</div>

<style>
  .hud-panel {
    box-sizing: border-box;
    transform-origin: top left;
  }

  .hud-panel.editing {
    --s: var(--hud-chrome-scale, 1);
    isolation: isolate;
    cursor: move;
    outline: none;
  }

  .hud-panel.selected {
    z-index: 2;
  }

  .hud-panel.moving {
    z-index: 3;
  }

  .hud-edit-frame {
    position: absolute;
    inset: calc(-10px / var(--s));
    z-index: -1;
    border: calc(2px / var(--s)) solid var(--overlay-edit-panel-border);
    border-radius: calc(10px / var(--s));
    background: var(--overlay-edit-panel-bg);
    pointer-events: none;
  }

  .selected > .hud-edit-frame {
    border-color: var(--overlay-edit-selected);
    box-shadow: 0 0 0 calc(3px / var(--s)) var(--overlay-edit-selected-glow);
  }

  .hud-panel:focus-visible > .hud-edit-frame {
    outline: calc(2px / var(--s)) solid #f8fafc;
    outline-offset: calc(2px / var(--s));
  }

  .hud-edit-tag {
    position: absolute;
    left: calc(-10px / var(--s));
    bottom: calc(100% + 12px / var(--s));
    z-index: 1;
    padding: 2px 7px;
    border: 1px solid var(--overlay-edit-tag-border);
    border-radius: 6px;
    color: #fff;
    background: var(--overlay-edit-tag-bg);
    font-size: 11px;
    font-weight: 700;
    line-height: 16px;
    white-space: nowrap;
    pointer-events: none;
    scale: calc(1 / var(--s));
    transform-origin: bottom left;
  }

  .hud-edit-tag.inside {
    top: calc(-8px / var(--s));
    bottom: auto;
    transform-origin: top left;
  }

  .selected > .hud-edit-tag {
    border-color: var(--overlay-edit-selected);
    background: var(--overlay-edit-selected-tag-bg);
  }

  /* 24px hit area around a 14px dot centred on the frame corner. */
  .hud-edit-handle {
    position: absolute;
    right: calc(-22px / var(--s));
    bottom: calc(-22px / var(--s));
    z-index: 1;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: nwse-resize;
    scale: calc(1 / var(--s));
    transform-origin: bottom right;
  }

  .hud-edit-handle.top {
    top: calc(-22px / var(--s));
    bottom: auto;
    cursor: nesw-resize;
    transform-origin: top right;
  }

  .hud-edit-handle::before {
    content: "";
    position: absolute;
    inset: 5px;
    border: 2px solid rgba(255, 255, 255, 0.95);
    border-radius: 50%;
    background: var(--overlay-edit-handle-bg);
    box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.35);
  }

  .hud-edit-handle:hover::before {
    inset: 4px;
  }
</style>
