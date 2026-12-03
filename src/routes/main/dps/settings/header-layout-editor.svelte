<script lang="ts">
  /**
   * @file The live header's row layout as a small header: chips are dragged
   * (pointer events: WebView2 under Tauri swallows HTML5 drag and drop) to
   * either side of any row or into the gap between rows, rows by their
   * handle. Without dragging, a click picks a chip and the next click on
   * the canvas places it; Alt+arrow keys move the focused chip or row.
   * Every move writes the setting once.
   */
  import { onDestroy, tick } from "svelte";
  import EyeIcon from "virtual:icons/lucide/eye";
  import EyeOffIcon from "virtual:icons/lucide/eye-off";
  import GripVerticalIcon from "virtual:icons/lucide/grip-vertical";
  import RotateCcwIcon from "virtual:icons/lucide/rotate-ccw";
  import {
    HEADER_LAYOUT_COMPONENT_LABELS,
    HEADER_LAYOUT_ZONE_IDS,
    HEADER_LAYOUT_ZONE_LABELS,
    cloneHeaderCustomLayout,
    findHeaderComponent,
    hasHeaderVisibilityKey,
    isHeaderSlotNoop,
    moveHeaderComponent,
    moveHeaderRow,
    normalizeHeaderLayout,
    stepHeaderComponent,
    type HeaderComponentPosition,
    type HeaderCustomLayout,
    type HeaderLayoutComponentId,
    type HeaderLayoutSlot,
    type HeaderLayoutStep,
    type HeaderLayoutZone,
    type HeaderVisibilityComponentId,
  } from "$lib/live-header-layout";
  import { t } from "$lib/i18n/index.svelte";
  import { tooltip } from "$lib/utils.svelte";
  import SettingsSlider from "$lib/components/settings/settings-slider.svelte";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";

  interface Props {
    layout: HeaderCustomLayout;
    /** True when the component is switched off; it keeps its place. */
    isHidden: (componentId: HeaderLayoutComponentId) => boolean;
    /** Flips the show setting of a component that has one. */
    ontogglevisible: (componentId: HeaderVisibilityComponentId) => void;
  }

  let { layout = $bindable(), isHidden, ontogglevisible }: Props = $props();

  /** Pointer travel (px) before a press becomes a drag. */
  const DRAG_THRESHOLD_PX = 4;
  const KEY_STEPS: Record<string, HeaderLayoutStep> = {
    ArrowLeft: "left",
    ArrowRight: "right",
    ArrowUp: "up",
    ArrowDown: "down",
  };

  type DragStart =
    | { kind: "chip"; componentId: HeaderLayoutComponentId }
    | { kind: "row"; row: number };
  type Drag = DragStart & {
    pointerId: number;
    element: HTMLElement;
    startX: number;
    startY: number;
    active: boolean;
    /** The layout when the press began; a change cancels the drag. */
    signature: string;
  };

  let canvas = $state<HTMLDivElement>();
  let drag = $state<Drag | null>(null);
  /** The dragged chip's ghost, in canvas px. */
  let ghost = $state({ x: 0, y: 0 });
  /** Picked by a click; the next click on the canvas places it. */
  let selected = $state<HeaderLayoutComponentId | null>(null);
  /** Where the dragged or selected chip is pointed at. */
  let chipTarget = $state<HeaderLayoutSlot | null>(null);
  /** The gap a dragged row is pointed at. */
  let rowTarget = $state<number | null>(null);
  let announcement = $state("");
  let resetOpen = $state(false);
  // The click after a pointer press is handled on release; keyboard
  // activation (Enter / Space) still goes through `onclick`.
  let suppressClick = false;

  const normalized = $derived(normalizeHeaderLayout(layout));
  const rows = $derived(normalized.rows);
  const signature = $derived(JSON.stringify(layout));
  /** The chip being placed, by drag or by selection. */
  const placing = $derived(
    drag?.kind === "chip" && drag.active ? drag.componentId : selected,
  );
  const draggedRow = $derived(
    drag?.kind === "row" && drag.active ? drag.row : null,
  );
  /** The shown target; none where the move would change nothing. */
  const caret = $derived(
    placing && chipTarget && !isHeaderSlotNoop(normalized, placing, chipTarget)
      ? chipTarget
      : null,
  );
  const rowCaret = $derived(
    draggedRow !== null &&
      rowTarget !== null &&
      rowTarget !== draggedRow &&
      rowTarget !== draggedRow + 1
      ? rowTarget
      : null,
  );

  function label(componentId: HeaderLayoutComponentId): string {
    return HEADER_LAYOUT_COMPONENT_LABELS[componentId];
  }

  function positionLabel(
    componentId: HeaderLayoutComponentId,
    at: HeaderComponentPosition,
  ): string {
    return t("settings.headerLayout.position", {
      name: label(componentId),
      row: at.row + 1,
      zone: HEADER_LAYOUT_ZONE_LABELS[at.zone],
      index: at.index + 1,
    });
  }

  /** The caret's place in a zone, if it points into that zone. */
  function caretIndex(row: number, zone: HeaderLayoutZone): number | null {
    return caret?.kind === "insert" && caret.row === row && caret.zone === zone
      ? caret.index
      : null;
  }

  function clearSelection() {
    selected = null;
    chipTarget = null;
  }

  function cancelDrag() {
    const current = drag;
    drag = null;
    rowTarget = null;
    if (current?.kind === "chip") chipTarget = null;
    if (current?.element.hasPointerCapture(current.pointerId)) {
      current.element.releasePointerCapture(current.pointerId);
    }
    if (current) suppressClick = true;
  }
  onDestroy(cancelDrag);

  /** Where a chip would go for a pointer at the event's point. */
  function resolveChipSlot(event: MouseEvent): HeaderLayoutSlot | null {
    if (!canvas) return null;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (!hit || !canvas.contains(hit)) return null;

    const gap = hit.closest<HTMLElement>("[data-gap]");
    if (gap) {
      const split =
        canvas.querySelector('[data-zone="end"]')?.getBoundingClientRect()
          .left ?? canvas.getBoundingClientRect().left + canvas.clientWidth / 2;
      return {
        kind: "newRow",
        row: Number(gap.dataset["gap"]),
        zone: event.clientX < split ? "start" : "end",
      };
    }

    const zone = hit.closest<HTMLElement>("[data-zone]");
    if (!zone) return null;
    // Chips before the pointer in reading order: on an earlier line, or on
    // its line with their middle to its left.
    const { clientX: x, clientY: y } = event;
    const index = [
      ...zone.querySelectorAll<HTMLElement>("[data-chip]"),
    ].filter((chip) => {
      const rect = chip.getBoundingClientRect();
      return rect.bottom < y || (rect.top <= y && rect.left + rect.width / 2 < x);
    }).length;
    return {
      kind: "insert",
      row: Number(zone.dataset["row"]),
      zone: zone.dataset["zone"] as HeaderLayoutZone,
      index,
    };
  }

  /** The gap a row dragged to `y` would go into: rows above `y`. */
  function resolveRowGap(y: number): number {
    if (!canvas) return 0;
    return [
      ...canvas.querySelectorAll<HTMLElement>("[data-layout-row]"),
    ].filter((row) => {
      const rect = row.getBoundingClientRect();
      return rect.top + rect.height / 2 < y;
    }).length;
  }

  function beginDrag(event: PointerEvent, start: DragStart) {
    if (event.button !== 0 || drag) return;
    suppressClick = false;
    const element = event.currentTarget as HTMLElement;
    event.preventDefault();
    element.focus();
    element.setPointerCapture(event.pointerId);
    drag = {
      ...start,
      pointerId: event.pointerId,
      element,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      signature,
    };
  }

  function movePointer(event: PointerEvent) {
    const current = drag;
    if (!current || event.pointerId !== current.pointerId) return;
    if (current.signature !== signature) {
      cancelDrag();
      return;
    }
    if (!current.active) {
      if (
        Math.hypot(
          event.clientX - current.startX,
          event.clientY - current.startY,
        ) <= DRAG_THRESHOLD_PX
      ) {
        return;
      }
      current.active = true;
      clearSelection();
    }
    if (current.kind === "chip") {
      const rect = canvas?.getBoundingClientRect();
      if (rect) {
        ghost = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      }
      chipTarget = resolveChipSlot(event);
    } else {
      rowTarget = resolveRowGap(event.clientY);
    }
  }

  function finishDrag(event: PointerEvent) {
    const current = drag;
    if (!current || event.pointerId !== current.pointerId) return;
    const fresh = current.signature === signature;
    if (current.kind === "chip") {
      const slot = resolveChipSlot(event);
      const { componentId, active } = current;
      cancelDrag();
      if (!fresh) return;
      if (active) {
        if (slot) void commitChip(componentId, slot);
      } else {
        pickOrPlace(componentId, slot);
      }
    } else {
      const gap = resolveRowGap(event.clientY);
      const { row, active } = current;
      cancelDrag();
      if (fresh && active) void commitRow(row, gap);
    }
  }

  /** A click on a chip: picks it, drops it, or places the picked chip. */
  function pickOrPlace(
    componentId: HeaderLayoutComponentId,
    slot: HeaderLayoutSlot | null,
  ) {
    if (selected === componentId) {
      clearSelection();
    } else if (selected === null) {
      selected = componentId;
      chipTarget = null;
    } else if (slot) {
      void commitChip(selected, slot);
    }
  }

  async function commitChip(
    componentId: HeaderLayoutComponentId,
    slot: HeaderLayoutSlot,
  ) {
    clearSelection();
    if (isHeaderSlotNoop(normalized, componentId, slot)) return;
    layout = moveHeaderComponent(normalized, componentId, slot);
    await tick();
    canvas
      ?.querySelector<HTMLElement>(`[data-chip-button="${componentId}"]`)
      ?.focus();
    const at = findHeaderComponent(normalized, componentId);
    if (at) announcement = positionLabel(componentId, at);
  }

  async function commitRow(from: number, gap: number) {
    if (gap === from || gap === from + 1) return;
    const id = rows[from]?.id;
    if (id === undefined) return;
    layout = moveHeaderRow(normalized, from, gap);
    await tick();
    const index = rows.findIndex((row) => row.id === id);
    canvas
      ?.querySelector<HTMLElement>(`[data-row-handle="${CSS.escape(id)}"]`)
      ?.focus();
    announcement = t("settings.headerLayout.rowTitle", { row: index + 1 });
  }

  function chipKeydown(
    event: KeyboardEvent,
    componentId: HeaderLayoutComponentId,
  ) {
    if (drag) return;
    if (event.key === "Enter" || event.key === " ") suppressClick = false;
    const step = KEY_STEPS[event.key];
    if (!event.altKey || !step) return;
    event.preventDefault();
    const slot = stepHeaderComponent(normalized, componentId, step);
    if (slot) void commitChip(componentId, slot);
  }

  /** Keyboard activation; a picked chip goes before this one. */
  function chipClick(
    componentId: HeaderLayoutComponentId,
    at: HeaderComponentPosition,
  ) {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    pickOrPlace(componentId, { kind: "insert", ...at });
  }

  function rowKeydown(event: KeyboardEvent, row: number) {
    if (drag || !event.altKey) return;
    const gap =
      event.key === "ArrowUp" ? row - 1 : event.key === "ArrowDown" ? row + 2 : null;
    if (gap === null) return;
    event.preventDefault();
    if (gap >= 0 && gap <= rows.length) void commitRow(row, gap);
  }

  function previewSelected(event: PointerEvent) {
    if (!drag && selected) chipTarget = resolveChipSlot(event);
  }

  /** A click on a zone or gap places the picked chip there. */
  function placeSelected(event: MouseEvent) {
    if (!selected) return;
    if ((event.target as Element).closest("[data-chip], [data-row-handle]")) {
      return;
    }
    const slot = resolveChipSlot(event);
    if (slot) void commitChip(selected, slot);
  }

  function resetLayout() {
    cancelDrag();
    clearSelection();
    layout = cloneHeaderCustomLayout();
  }
</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key !== "Escape") return;
    cancelDrag();
    clearSelection();
  }}
  onpointerdown={(event) => {
    if (selected && canvas && !canvas.contains(event.target as Node)) {
      clearSelection();
    }
  }}
/>

{#snippet gap(index: number)}
  {@const newRowHere = caret?.kind === "newRow" && caret.row === index}
  <div
    data-gap={index}
    class="gap relative h-4"
    class:gap-open={placing !== null || draggedRow !== null}
    class:gap-target={newRowHere || rowCaret === index}
  >
    {#if newRowHere}
      <span class="gap-label">{t("settings.headerLayout.newRow")}</span>
    {/if}
  </div>
{/snippet}

{#snippet chip(
  componentId: HeaderLayoutComponentId,
  at: HeaderComponentPosition,
  count: number,
)}
  {@const hidden = isHidden(componentId)}
  {@const caretAt = caretIndex(at.row, at.zone)}
  <div
    data-chip={componentId}
    class="chip relative flex items-center rounded-md border border-border/60 bg-background/80 text-xs text-foreground shadow-sm"
    class:chip-hidden={hidden}
    class:chip-selected={selected === componentId}
    class:chip-source={drag?.kind === "chip" &&
      drag.active &&
      drag.componentId === componentId}
    class:caret-before={caretAt === at.index}
    class:caret-after={caretAt === count && at.index === count - 1}
  >
    <button
      type="button"
      data-chip-button={componentId}
      class="chip-main flex items-center gap-1.5 rounded-md px-2 py-1 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
      aria-pressed={selected === componentId}
      aria-label={positionLabel(componentId, at)}
      onpointerdown={(event) => beginDrag(event, { kind: "chip", componentId })}
      onpointermove={movePointer}
      onpointerup={finishDrag}
      onpointercancel={cancelDrag}
      onlostpointercapture={cancelDrag}
      onkeydown={(event) => chipKeydown(event, componentId)}
      onclick={() => chipClick(componentId, at)}
    >
      <span class="font-medium">{label(componentId)}</span>
      {#if componentId === "trainingDummyStatus"}
        <span class="text-[10px] text-muted-foreground"
          >{t("settings.headerLayout.onlyWhileTrainingDummy")}</span
        >
      {/if}
      {#if hidden && componentId === "controlButtons"}
        <span
          class="text-[10px] text-muted-foreground"
          {@attach tooltip(() => t("settings.headerLayout.buttonsHiddenHint"))}
          >{t("settings.headerLayout.hidden")}</span
        >
      {:else if hidden}
        <span class="text-[10px] text-muted-foreground"
          >{t("settings.headerLayout.hidden")}</span
        >
      {/if}
    </button>
    {#if hasHeaderVisibilityKey(componentId)}
      {@const visibilityId = componentId}
      <button
        type="button"
        class="chip-eye flex items-center self-stretch rounded-r-md border-l border-border/50 px-1.5 text-muted-foreground transition-colors hover:bg-popover/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
        aria-label={hidden
          ? t("settings.headerLayout.show")
          : t("settings.headerLayout.hide")}
        onclick={() => ontogglevisible(visibilityId)}
        {@attach tooltip(() =>
          isHidden(visibilityId)
            ? t("settings.headerLayout.show")
            : t("settings.headerLayout.hide"),
        )}
      >
        {#if hidden}
          <EyeOffIcon class="size-3.5" aria-hidden="true" />
        {:else}
          <EyeIcon class="size-3.5" aria-hidden="true" />
        {/if}
      </button>
    {/if}
  </div>
{/snippet}

<div class="space-y-3">
  <div class="flex items-start justify-between gap-3">
    <p class="text-xs text-muted-foreground">
      {selected
        ? t("settings.headerLayout.selectedHint", { name: label(selected) })
        : t("settings.headerLayout.hint")}
    </p>
    <button
      type="button"
      class="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/60 px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-popover/60 hover:text-foreground"
      onclick={() => (resetOpen = true)}
    >
      <RotateCcwIcon class="size-3.5" aria-hidden="true" />
      {t("settings.headerLayout.reset")}
    </button>
  </div>

  <!-- Pointer placing only: the chips and row handles take the keyboard. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <div
    bind:this={canvas}
    class="relative rounded-lg border border-border/60 bg-background/40 px-2"
    role="group"
    aria-label={t("themes.header.layout")}
    onpointermove={previewSelected}
    onpointerleave={() => {
      if (!drag) chipTarget = null;
    }}
    onclick={placeSelected}
  >
    {#each rows as row, rowIndex (row.id)}
      {@render gap(rowIndex)}
      <div
        data-layout-row
        class="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-stretch rounded-md border border-border/50 bg-card/40"
        class:row-source={draggedRow === rowIndex}
      >
        <button
          type="button"
          data-row-handle={row.id}
          class="row-handle flex items-center rounded-l-md px-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
          aria-label={t("settings.headerLayout.rowHandle", { row: rowIndex + 1 })}
          onpointerdown={(event) =>
            beginDrag(event, { kind: "row", row: rowIndex })}
          onpointermove={movePointer}
          onpointerup={finishDrag}
          onpointercancel={cancelDrag}
          onlostpointercapture={cancelDrag}
          onkeydown={(event) => rowKeydown(event, rowIndex)}
          {@attach tooltip(() =>
            t("settings.headerLayout.rowHandle", { row: rowIndex + 1 }),
          )}
        >
          <GripVerticalIcon class="size-4" aria-hidden="true" />
        </button>
        {#each HEADER_LAYOUT_ZONE_IDS as zone (zone)}
          {@const components = row.zones[zone]}
          <div
            data-zone={zone}
            data-row={rowIndex}
            class="zone flex min-h-10 flex-wrap content-center items-center gap-1.5 px-2 py-1.5"
            class:justify-end={zone === "end"}
            class:zone-end={zone === "end"}
            class:zone-open={placing !== null && components.length === 0}
            class:zone-target={components.length === 0 &&
              caretIndex(rowIndex, zone) !== null}
          >
            {#each components as componentId, index (componentId)}
              {@render chip(
                componentId,
                { row: rowIndex, zone, index },
                components.length,
              )}
            {/each}
          </div>
        {/each}
      </div>
    {/each}
    {@render gap(rows.length)}
    {#if drag?.kind === "chip" && drag.active}
      <div
        class="pointer-events-none absolute top-0 left-0 z-10 rounded-md border border-primary bg-popover px-2 py-1 text-xs font-medium text-foreground shadow-md"
        style:transform={`translate(${ghost.x + 10}px, ${ghost.y + 10}px)`}
        aria-hidden="true"
      >
        {label(drag.componentId)}
      </div>
    {/if}
  </div>

  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <SettingsSlider
      bind:value={layout.rowGap}
      min={0}
      max={24}
      step={1}
      label={t("settings.headerLayout.rowGap")}
      description={t("settings.headerLayout.rowGapDescription")}
      unit="px"
    />
    <SettingsSlider
      bind:value={layout.itemGap}
      min={0}
      max={24}
      step={1}
      label={t("settings.headerLayout.itemGap")}
      description={t("settings.headerLayout.itemGapDescription")}
      unit="px"
    />
  </div>

  <p class="sr-only" aria-live="polite">{announcement}</p>
</div>

<ConfirmDialog
  bind:open={resetOpen}
  title={t("settings.headerLayout.resetConfirmTitle")}
  description={t("settings.headerLayout.resetConfirmDescription")}
  confirmText={t("common.confirm")}
  cancelText={t("common.cancel")}
  onconfirm={resetLayout}
/>

<style>
  .chip-main,
  .row-handle {
    touch-action: none;
    user-select: none;
    cursor: grab;
  }
  .chip-hidden {
    border-style: dashed;
    opacity: 0.6;
  }
  .chip-selected {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  .chip-source,
  .row-source {
    opacity: 0.4;
  }
  /* The insertion caret sits in the 6px gap without taking layout room. */
  .caret-before::before,
  .caret-after::after {
    content: "";
    position: absolute;
    top: -3px;
    bottom: -3px;
    width: 2px;
    border-radius: 1px;
    background: var(--primary);
    pointer-events: none;
  }
  .caret-before::before {
    left: -4px;
  }
  .caret-after::after {
    right: -4px;
  }
  .zone-end {
    border-left: 1px dashed var(--border);
  }
  .zone-open {
    outline: 1px dashed var(--border);
    outline-offset: -4px;
    border-radius: 0.375rem;
  }
  .zone-target {
    outline: 2px solid var(--primary);
    outline-offset: -4px;
    border-radius: 0.375rem;
  }
  .gap-open::before,
  .gap-target::before {
    content: "";
    position: absolute;
    top: 50%;
    right: 0.5rem;
    left: 0.5rem;
    border-top: 1px dashed var(--border);
  }
  .gap-target::before {
    border-top: 2px solid var(--primary);
  }
  .gap-label {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: 0 0.375rem;
    font-size: 10px;
    line-height: 1;
    color: var(--primary);
    background: var(--background);
  }
</style>
