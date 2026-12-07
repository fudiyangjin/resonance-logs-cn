<script lang="ts">
  import { getClassColorRaw } from "$lib/utils.svelte";
  import { meterAppearance, meterTableStyle } from "$lib/meter-drafts.svelte";
  let {
    className,
    classSpecName = "",
    percentage,
    kind,
  }: {
    className: string;
    classSpecName?: string;
    percentage: number;
    kind: "player" | "skill";
  } = $props();
  const settings = meterTableStyle();
  const mode = $derived(
    kind === "skill" ? settings.skillRowGlowMode : settings.rowGlowMode,
  );
  const fillOpacity = $derived(
    kind === "skill" ? settings.skillRowGlowOpacity : settings.rowGlowOpacity,
  );
  const radius = $derived(
    kind === "skill" ? settings.skillRowBorderRadius : settings.rowBorderRadius,
  );
  const appearance = meterAppearance();
  const rawColor = $derived(
    getClassColorRaw(className, classSpecName, appearance()),
  );
  const color = $derived("rgb(from " + rawColor + " r g b / 0.6)");
  const fill = $derived(
    mode === "solid"
      ? color
      : "linear-gradient(to top," +
          color +
          ",transparent),linear-gradient(to right," +
          color +
          " 70%,transparent)",
  );
</script>

<td
  aria-hidden="true"
  class="pointer-events-none absolute inset-y-0 left-0"
  style:width={percentage + "%"}
  style:background={fill}
  style:border-radius={radius + "px"}
  style:opacity={fillOpacity}
></td>
{#if mode === "gradient-underline"}
  <td
    aria-hidden="true"
    class="pointer-events-none absolute bottom-0 left-0 z-20"
    style:width={percentage + "%"}
    style:height={settings.rowGlowBorderHeight + "px"}
    style:background={color}
    style:border-radius={"0 0 " + radius + "px " + radius + "px"}
    style:box-shadow={"0 0 " +
      Math.max(2, settings.rowGlowSpread / 2) +
      "px " +
      color +
      ", 0 0 " +
      settings.rowGlowSpread +
      "px " +
      color}
  ></td>
{/if}
