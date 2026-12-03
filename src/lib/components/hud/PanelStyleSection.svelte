<!--
  The style section of a HUD text panel, folded by default: size sliders,
  the panel's colors (with its scheme row) and the text style switches.
  Every change reaches the parent as one patch of the panel's style.
  Panel-specific fields come in through snippets.
-->
<script lang="ts" module>
  import type { PanelTextStyle } from "$lib/settings-store";

  /** What every text panel style has; colors and the name-value gap only
   * where the panel draws them. */
  export type PanelStyleBase = PanelTextStyle & {
    gap: number;
    fontSize: number;
    columnGap?: number;
  };
</script>

<script lang="ts" generics="T extends PanelStyleBase">
  import type { Snippet } from "svelte";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import type { HudPanelKey, PanelColors } from "$lib/hud-color-schemes";
  import type { OverlayTextStyle } from "$lib/settings-store";
  import PanelColorFields from "$lib/components/PanelColorFields.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import OverlayTextStyleFields from "./overlay-text-style-fields.svelte";

  type SizeField = "gap" | "columnGap" | "fontSize";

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
    extraFields,
    extraColors,
    footer,
    open = $bindable(false),
  }: Props = $props();

  const LABELS: Record<SizeField, MessageKey> = {
    gap: "panelStyle.gap",
    columnGap: "panelStyle.columnGap",
    fontSize: "panelStyle.fontSize",
  };
  const minOf = (field: SizeField) => (field === "fontSize" ? fontSizeMin : 0);
  const maxOf = (field: SizeField) =>
    field === "gap" ? 24 : field === "fontSize" ? 28 : columnGapMax;

  function patch(value: Partial<PanelStyleBase & PanelColors>) {
    // Only fields the shown controls edit, which `T` has.
    onchange(value as Partial<T>);
  }
</script>

<SettingsCard
  title={title ?? t("panelStyle.title")}
  {description}
  collapsible
  bind:open
>
  <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
    {#each fields as field (field)}
      <RangeField
        label={t(LABELS[field])}
        value={style[field] ?? 0}
        min={minOf(field)}
        max={maxOf(field)}
        onchange={(value) => patch({ [field]: value })}
      />
    {/each}
    {@render extraFields?.()}
  </div>

  {#if showColors}
    <PanelColorFields
      style={style as unknown as PanelColors}
      {schemePanel}
      {groupIndex}
      {showValue}
      {showProgress}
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
