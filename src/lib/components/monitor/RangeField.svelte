<!--
  A labelled slider for a HUD setting. Dragging previews the value and
  commits at most every 200 ms (so the HUD follows along without a
  settings write per pixel); release, or leaving the page, commits the
  last value.
-->
<script lang="ts">
  import { onDestroy } from "svelte";
  import { createThrottledCommit } from "$lib/color-field";

  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number | undefined;
    unit?: string | undefined;
    hint?: string | undefined;
    /** Shown instead of the value (e.g. "Auto"); dragging shows the value. */
    display?: string | undefined;
    onchange: (value: number) => void;
  }

  let {
    label,
    value,
    min,
    max,
    step = 1,
    unit = "px",
    hint,
    display,
    onchange,
  }: Props = $props();

  let draft = $state<number | null>(null);
  const shown = $derived(draft ?? value);

  // Capture the callback with the value. A keyed parent may switch owners
  // before onDestroy flushes the final input from the previous slider.
  const throttle = createThrottledCommit(
    ({ next, commit }: { next: number; commit: Props["onchange"] }) =>
      commit(next),
  );

  function preview(next: number) {
    if (next === shown) return;
    draft = next;
    throttle.push({ next, commit: onchange });
  }

  function release() {
    throttle.flush();
    draft = null;
  }

  onDestroy(() => throttle.flush());
</script>

<label class="flex flex-col gap-1.5">
  <span class="flex items-baseline justify-between gap-2 text-xs">
    <span class="text-muted-foreground">{label}</span>
    <span class="text-foreground tabular-nums">
      {draft === null && display !== undefined ? display : `${shown}${unit}`}
    </span>
  </span>
  <input
    class="accent-primary w-full cursor-pointer"
    type="range"
    {min}
    {max}
    {step}
    value={shown}
    oninput={(event) => preview(Number(event.currentTarget.value))}
    onchange={release}
  />
  {#if hint}
    <span class="text-muted-foreground text-xs">{hint}</span>
  {/if}
</label>
