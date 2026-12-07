<script lang="ts">
  import { onDestroy } from "svelte";
  import SettingsSlider from "$lib/components/settings/settings-slider.svelte";
  import { meterDrafts } from "$lib/meter-drafts.svelte";
  let {
    field,
    value = $bindable(0),
    label,
    description,
    unit = "%",
    min,
    max,
    step,
  }: {
    field: string;
    value: number;
    label: string;
    description?: string | undefined;
    unit?: string;
    min: number;
    max: number;
    step: number;
  } = $props();
  const drafts = meterDrafts()!;
  onDestroy(() => drafts.delete(field));
  function commit(v: number) {
    if (v !== value) value = v;
    drafts.delete(field);
  }
</script>

<SettingsSlider
  bind:value={() => drafts.get(field) ?? value, (v) => drafts.set(field, v)}
  {label}
  {description}
  {unit}
  {min}
  {max}
  {step}
  onValueCommit={commit}
/>
