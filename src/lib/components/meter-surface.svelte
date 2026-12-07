<script lang="ts">
  import type { Snippet } from "svelte";
  import { meterAppearance } from "$lib/meter-drafts.svelte";
  import { SETTINGS } from "$lib/settings-store";

  let {
    window,
    children,
  }: {
    window: "live" | "history";
    children: Snippet;
  } = $props();

  const appearance = meterAppearance();
  const theme = $derived(
    window === "live"
      ? appearance().themeColors
      : SETTINGS.accessibility.state.customThemeColors,
  );
</script>

<div
  data-meter-window={window}
  style:background={window === "live"
    ? theme.backgroundLive
    : theme.backgroundMain}
  style:color={theme.foreground}
  style:--foreground={theme.foreground}
  style:--background={theme.backgroundMain}
  style:--card={theme.surface}
  style:--popover={theme.surface}
  style:--muted={theme.muted}
  style:--muted-foreground={theme.mutedForeground}
  style:--border={theme.border}
>
  {@render children()}
</div>
