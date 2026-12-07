<!--
  One number of a live table: an amount (abbreviated when the table's
  "shorten" switch is on), a share of the total or a rate.
-->
<script lang="ts">
  import AbbreviatedNumber from "$lib/components/abbreviated-number.svelte";
  import { meterAppearance, meterTableStyle } from "$lib/meter-drafts.svelte";
  import PercentFormat from "$lib/components/percent-format.svelte";
  import { formatNumber } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import type { LiveCellKind } from "./cell-spec";

  interface Props {
    value: number;
    kind: LiveCellKind;
    shorten: boolean;
    /** Text for unshortened amounts and `format` cells. */
    format?: (value: number) => string;
  }

  let {
    value,
    kind,
    shorten,
    format = (v) => formatNumber(v),
  }: Props = $props();

  const tableSettings = meterTableStyle();
  const appearance = meterAppearance();
  const colors = $derived(appearance().themeColors);
  const general = $derived(SETTINGS.live.general.state);
</script>

{#if kind === "amount" && shorten}
  <AbbreviatedNumber
    num={value}
    decimalPlaces={general.abbreviatedDecimalPlaces ?? 1}
    abbreviationStyle={general.abbreviationStyle}
    suffixFontSize={tableSettings.abbreviatedFontSize}
    suffixColor={colors.tableAbbreviatedColor}
  />
{:else if kind === "share" || kind === "rate"}
  <PercentFormat
    val={value}
    fractionDigits={kind === "share" ? 0 : undefined}
    suffixFontSize={tableSettings.abbreviatedFontSize}
    suffixColor={colors.tableAbbreviatedColor}
  />
{:else}
  {format(value)}
{/if}
