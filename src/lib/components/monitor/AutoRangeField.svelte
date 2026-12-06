<!--
  A size slider with an "auto" state (`value` undefined).
  - `autoAtMin`: the automatic size is the smallest one, so the left end of
    the slider is "auto" itself; dragging back there returns to it.
  - otherwise the slider rests at `autoValue` while automatic, dragging
    fixes a size, and the Auto button returns to automatic.
-->
<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import RangeField from "./RangeField.svelte";

  interface Props {
    label: string;
    value: number | undefined;
    /** Where the slider rests while the size is automatic. */
    autoValue: number;
    min: number;
    max: number;
    step?: number | undefined;
    autoAtMin?: boolean | undefined;
    /** Shown instead of the value while automatic. */
    autoLabel?: string | undefined;
    onchange: (value: number | undefined) => void;
  }

  let {
    label,
    value,
    autoValue,
    min,
    max,
    step = 1,
    autoAtMin = false,
    autoLabel,
    onchange,
  }: Props = $props();

  const auto = $derived(value === undefined || (autoAtMin && value <= min));
</script>

<div class="flex flex-col gap-1">
  <RangeField
    {label}
    value={auto
      ? Math.min(max, Math.max(min, autoValue))
      : (value ?? autoValue)}
    {min}
    {max}
    {step}
    display={auto ? (autoLabel ?? t("panelStyle.auto")) : undefined}
    onchange={(next) => onchange(autoAtMin && next <= min ? undefined : next)}
  />
  {#if !autoAtMin && value !== undefined}
    <button
      type="button"
      class="text-muted-foreground hover:text-foreground self-end text-xs underline-offset-2 hover:underline"
      onclick={() => onchange(undefined)}
    >
      {t("panelStyle.auto")}
    </button>
  {/if}
</div>
