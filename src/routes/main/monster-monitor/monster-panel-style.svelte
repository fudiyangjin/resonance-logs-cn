<!--
  The style section of one monster HUD text panel: reads its style the way
  the HUD does and writes changes through the same patch.
  `extraFields` / `extraColors` / `footer` get the style and its setter.
-->
<script lang="ts" generics="P extends MonsterTextPanel">
  import type { Snippet } from "svelte";
  import PanelStyleSection from "$lib/components/hud/PanelStyleSection.svelte";
  import {
    patchMonsterPanelStyle,
    resolveMonsterPanelStyle,
    type MonsterPanelStyleOf,
    type MonsterTextPanel,
  } from "$lib/monster-panel-styles";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import { SETTINGS, ensureOverlayTextStyle } from "$lib/settings-store";

  type Style = MonsterPanelStyleOf<P>;
  type Setter = (patch: Partial<Style>) => void;

  interface Props {
    panel: P;
    title?: string | undefined;
    description?: string | undefined;
    /** Open when the style is all the tab shows. */
    open?: boolean | undefined;
    columnGapMax?: number | undefined;
    showProgress?: boolean | undefined;
    extraFields?: Snippet<[Style, Setter]> | undefined;
    extraColors?: Snippet<[Style, Setter]> | undefined;
    footer?: Snippet<[Style, Setter]> | undefined;
  }

  let {
    panel,
    title,
    description,
    open = false,
    columnGapMax = 40,
    showProgress = true,
    extraFields,
    extraColors,
    footer,
  }: Props = $props();

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const style = $derived(resolveMonsterPanelStyle(monster, panel));
  const base = $derived(ensureOverlayTextStyle(monster.hudTextStyle));

  const setStyle: Setter = (patch) =>
    updateMonsterMonitor((state) => patchMonsterPanelStyle(state, panel, patch));
</script>

{#snippet fields()}{@render extraFields?.(style, setStyle)}{/snippet}
{#snippet colors()}{@render extraColors?.(style, setStyle)}{/snippet}
{#snippet bottom()}{@render footer?.(style, setStyle)}{/snippet}

<PanelStyleSection
  {title}
  {description}
  {open}
  {style}
  {base}
  onchange={setStyle}
  schemePanel={panel}
  {columnGapMax}
  {showProgress}
  extraFields={extraFields ? fields : undefined}
  extraColors={extraColors ? colors : undefined}
  footer={footer ? bottom : undefined}
/>
