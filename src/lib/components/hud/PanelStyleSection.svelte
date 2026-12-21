<!--
  The style section of a HUD text panel, folded by default: size sliders,
  the panel's colors (with its scheme row) and the text style switches.
  The outer width edits the current loadout. Other style changes go to
  the selected panel or its explicitly shared row style.
  Panel-specific fields come in through snippets.
  A text-row panel (`rowPanel`) also gets its shared style, a live preview,
  and size ranges from `textRowSizes`, so every slider position shows.
-->
<script lang="ts" module>
  import type { RowStyleRef, TextRowLayout } from "$lib/hud-text-row";
  import type { PanelTextStyle } from "$lib/settings-store";

  /** What every text panel style has; colors, a name-value gap (panels
   * other than text rows), the row layout and a shared style only where the
   * panel draws them. */
  export type PanelStyleBase = PanelTextStyle &
    TextRowLayout &
    RowStyleRef & {
      gap: number;
      fontSize: number;
      columnGap?: number;
    };

  export type SizeField =
    | "gap"
    | "columnGap"
    | "fontSize"
    | "rowWidth"
    | "rowHeight";

  /** The size fields of a panel drawn with text rows: the name sits left
   * and the values right, so there is no name-value gap to set. */
  export const TEXT_ROW_FIELDS: readonly SizeField[] = [
    "fontSize",
    "gap",
    "rowWidth",
    "rowHeight",
  ];
</script>

<script lang="ts" generics="T extends PanelStyleBase">
  import type { Snippet } from "svelte";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import type { HudPanelKey, PanelColors } from "$lib/hud-color-schemes";
  import type { CustomPanelStyle, OverlayTextStyle } from "$lib/settings-store";
  import { resolvePanelTextStyle } from "$lib/hud-text-style-inheritance";
  import PanelColorFields from "$lib/components/PanelColorFields.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import AutoRangeField from "$lib/components/monitor/AutoRangeField.svelte";
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import {
    findRowStyle,
    ownRowStylePatch,
    rowStyleValues,
    splitRowStylePatch,
    textRowSizes,
    type RowStyleValues,
    type TextRowPanel,
  } from "$lib/hud-text-row";
  import {
    createRowStyle,
    panelRowStyle,
    panelWidthControl,
    removeRowStyle,
    renameRowStyle,
    rowStyleUseCount,
    rowStyles,
    updateRowStyle,
  } from "$lib/row-styles.svelte";
  import OverlayTextStyleFields from "./overlay-text-style-fields.svelte";
  import RowStylePicker from "./RowStylePicker.svelte";
  import TextRowPreview from "./TextRowPreview.svelte";

  type FixedSizeField = Exclude<SizeField, "rowWidth" | "rowHeight">;

  interface Props {
    title?: string | undefined;
    description?: string | undefined;
    style: T;
    /** The page's default text style, shown while the panel follows it. */
    base: OverlayTextStyle;
    onchange: (patch: Partial<T>) => void;
    /** Size sliders to show, in this order. */
    fields?: readonly SizeField[] | undefined;
    columnGapMax?: number | undefined;
    fontSizeMin?: number | undefined;
    showColors?: boolean | undefined;
    schemePanel?: HudPanelKey | undefined;
    groupIndex?: number | undefined;
    /** False for panels that draw no value / no progress bar. */
    showValue?: boolean | undefined;
    showProgress?: boolean | undefined;
    /** Which rows to preview. Only text rows can follow a shared style. */
    rowPanel?: TextRowPanel | "ring" | undefined;
    /** The HUD target whose loadout owns this panel's outer width. */
    layoutId?: string | undefined;
    /** Shows the "icon before the bar" switch. */
    iconToggle?: boolean | undefined;
    /** Shows the bar background color. */
    showTrack?: boolean | undefined;
    /** More size fields, after the sliders. */
    extraFields?: Snippet | undefined;
    /** More colors, after the name color. */
    extraColors?: Snippet | undefined;
    /** Between the colors and the text style switches. */
    footer?: Snippet | undefined;
    open?: boolean | undefined;
  }

  let {
    title,
    description,
    style,
    base,
    onchange,
    fields = ["gap", "columnGap", "fontSize"],
    columnGapMax = 40,
    fontSizeMin = 10,
    showColors = true,
    schemePanel,
    groupIndex = 0,
    showValue = true,
    showProgress = true,
    rowPanel: preview,
    layoutId,
    iconToggle = false,
    showTrack = false,
    extraFields,
    extraColors,
    footer,
    open = $bindable(false),
  }: Props = $props();

  const ring = $derived(preview === "ring");
  const rowPanel = $derived(preview === "ring" ? undefined : preview);
  const labels = $derived<Record<SizeField, MessageKey>>({
    gap: "panelStyle.gap",
    columnGap: ring
      ? "skillMonitor.customPanel.ringGap"
      : "panelStyle.columnGap",
    fontSize: ring
      ? "skillMonitor.customPanel.ringLabelSize"
      : "panelStyle.fontSize",
    rowWidth: "panelStyle.rowWidth",
    rowHeight: "panelStyle.rowHeight",
  });
  const sharedStyles = $derived(rowPanel ? rowStyles() : []);
  const followed = $derived(findRowStyle(sharedStyles, style.rowStyleId));
  const shown = $derived(
    rowPanel && layoutId ? panelRowStyle(style, layoutId) : style,
  );
  const followedUses = $derived(followed ? rowStyleUseCount(followed.id) : 0);
  // What the HUD draws and the ranges in which every position shows.
  const sizes = $derived(rowPanel ? textRowSizes(rowPanel, shown) : null);
  const previewStyle = $derived(
    resolvePanelTextStyle(shown as unknown as CustomPanelStyle, base),
  );

  const minOf = (field: FixedSizeField) =>
    field === "fontSize" ? fontSizeMin : 0;
  const maxOf = (field: FixedSizeField) =>
    field === "gap" ? 24 : field === "fontSize" ? 28 : columnGapMax;
  const showsRowSizes = $derived(
    fields.includes("rowWidth") || fields.includes("rowHeight"),
  );

  // Keep the displayed width and its callback together. A throttled slider
  // can still compare and commit the previous value on component teardown.
  const controls = $derived(
    fields.map((field) =>
      field === "rowWidth" && layoutId && sizes
        ? {
            field,
            ...panelWidthControl(layoutId),
            sizes,
            width: shown.rowWidth,
          }
        : { field, key: field },
    ),
  );

  /** Typography, row height and the icon may follow a shared style. */
  function patch(value: Partial<PanelStyleBase & PanelColors>) {
    if (!followed) {
      // Only fields the shown controls edit, which `T` has.
      onchange(value as Partial<T>);
      return;
    }
    const { shared, own } = splitRowStylePatch(value);
    if (Object.keys(shared).length > 0) updateRowStyle(followed.id, shared);
    if (Object.keys(own).length > 0) onchange(own as Partial<T>);
  }

  function selectRowStyle(id: string | undefined) {
    // Back on its own, a panel keeps the look it had.
    onchange(
      (id === undefined
        ? ownRowStylePatch(shown as T & RowStyleValues)
        : { rowStyleId: id }) as Partial<T>,
    );
  }

  function createFromShown(name: string) {
    const id = createRowStyle(
      name,
      rowStyleValues(shown as T & RowStyleValues),
    );
    onchange({ rowStyleId: id } as Partial<T>);
  }
</script>

<SettingsCard
  title={title ?? t("panelStyle.title")}
  {description}
  collapsible
  bind:open
>
  {#if rowPanel}
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <RowStylePicker
        styles={sharedStyles}
        selected={followed}
        onselect={selectRowStyle}
        oncreate={createFromShown}
        onrename={renameRowStyle}
        onremove={removeRowStyle}
        useCount={rowStyleUseCount}
      />
      {#if followed}
        <p class="text-muted-foreground text-xs">
          {t("panelStyle.rowStyle.editingHint", {
            name: followed.name,
            count: followedUses,
          })}
        </p>
      {/if}
    </div>
  {/if}
  {#if preview}
    <TextRowPreview panel={preview} style={previewStyle} />
  {/if}

  <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
    {#each controls as control (control.key)}
      {@const field = control.field}
      {#if field === "rowWidth" || field === "rowHeight"}
        {#if !sizes}
          <!-- Row sizes belong to text-row panels only. -->
        {:else if field === "rowHeight"}
          <AutoRangeField
            label={t(labels[field])}
            value={shown.rowHeight === undefined ? undefined : sizes.height}
            autoValue={sizes.heightRange[0]}
            min={sizes.heightRange[0]}
            max={sizes.heightRange[1]}
            autoAtMin
            onchange={(rowHeight) => patch({ rowHeight })}
          />
        {:else if "onchange" in control && typeof control.sizes.autoWidth === "number"}
          <RangeField
            label={t(labels[field])}
            value={control.sizes.width ?? control.sizes.autoWidth}
            min={control.sizes.widthRange[0]}
            max={control.sizes.widthRange[1]}
            onchange={control.onchange}
          />
        {:else if "onchange" in control && typeof control.sizes.autoWidth !== "number"}
          <AutoRangeField
            label={t(labels[field])}
            value={control.width === undefined
              ? undefined
              : (control.sizes.width ?? undefined)}
            autoValue={control.sizes.autoWidth[0]}
            min={control.sizes.widthRange[0]}
            max={control.sizes.widthRange[1]}
            autoLabel={t("panelStyle.autoWidthHint", {
              min: control.sizes.autoWidth[0],
              max: control.sizes.autoWidth[1],
            })}
            onchange={control.onchange}
          />
        {/if}
      {:else}
        <RangeField
          label={t(labels[field])}
          value={shown[field] ?? 0}
          min={minOf(field)}
          max={maxOf(field)}
          onchange={(value) => patch({ [field]: value })}
        />
      {/if}
    {/each}
    {@render extraFields?.()}
  </div>
  {#if showsRowSizes}
    <p class="text-muted-foreground text-xs">{t("panelStyle.scaleHint")}</p>
  {/if}

  {#if iconToggle}
    <label
      class="border-border/60 bg-muted/20 flex cursor-pointer items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
    >
      <span>
        <span class="text-foreground font-medium">
          {t("panelStyle.showIcon")}
        </span>
        <span class="text-muted-foreground block">
          {t("panelStyle.showIconHint")}
        </span>
      </span>
      <input
        type="checkbox"
        class="accent-primary h-4 w-4"
        checked={shown.showIcon === true}
        onchange={(event) =>
          patch({ showIcon: event.currentTarget.checked ? true : undefined })}
      />
    </label>
  {/if}

  {#if showColors}
    <PanelColorFields
      style={style as unknown as PanelColors}
      {schemePanel}
      {groupIndex}
      {showValue}
      {showProgress}
      {showTrack}
      {ring}
      {extraColors}
      onchange={patch}
    />
  {/if}
  {@render footer?.()}
  <OverlayTextStyleFields
    textShadowEnabled={style.textShadowEnabled}
    backgroundEnabled={style.backgroundEnabled}
    backgroundOpacity={style.backgroundOpacity}
    onTextShadowEnabled={(value) => patch({ textShadowEnabled: value })}
    onBackgroundEnabled={(value) => patch({ backgroundEnabled: value })}
    onBackgroundOpacity={(value) => patch({ backgroundOpacity: value })}
    followBase={style.followBase}
    onFollowBase={(value) => patch({ followBase: value })}
    {base}
  />
</SettingsCard>
