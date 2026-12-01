<!--
  Shadow / background of a HUD text panel. With `onFollowBase`, the panel
  can use its page's default text style instead: the fields then show the
  default and are read-only, and the panel's own values come back when it
  stops following.
-->
<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import type { OverlayTextStyle } from "$lib/settings-store";

  interface Props {
    textShadowEnabled: boolean;
    backgroundEnabled: boolean;
    backgroundOpacity: number;
    onTextShadowEnabled: (value: boolean) => void;
    onBackgroundEnabled: (value: boolean) => void;
    onBackgroundOpacity: (value: number) => void;
    /** Whether the panel uses the default text style. */
    followBase?: boolean;
    onFollowBase?: ((value: boolean) => void) | undefined;
    /** The default text style shown while following. */
    base?: OverlayTextStyle | undefined;
  }

  let {
    textShadowEnabled,
    backgroundEnabled,
    backgroundOpacity,
    onTextShadowEnabled,
    onBackgroundEnabled,
    onBackgroundOpacity,
    followBase = false,
    onFollowBase,
    base,
  }: Props = $props();

  const following = $derived(Boolean(onFollowBase) && followBase && !!base);
  const shown = $derived(
    following && base
      ? base
      : { textShadowEnabled, backgroundEnabled, backgroundOpacity },
  );

  // Every settings write saves the whole file: preview while dragging,
  // save once on release.
  let draftOpacity = $state<number | null>(null);
  const shownOpacity = $derived(draftOpacity ?? shown.backgroundOpacity);
</script>

<div class="space-y-3">
  {#if onFollowBase}
    <label
      class="border-border/60 bg-muted/20 flex cursor-pointer items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
    >
      <span>
        <span class="text-foreground font-medium">
          {t("overlay.style.followBase")}
        </span>
        <span class="text-muted-foreground block">
          {t("overlay.style.followBaseHint")}
        </span>
      </span>
      <input
        type="checkbox"
        class="accent-primary h-4 w-4"
        checked={followBase}
        onchange={(event) => onFollowBase(event.currentTarget.checked)}
      />
    </label>
  {/if}

  <fieldset class="space-y-3" disabled={following}>
    <div
      class="border-border/60 bg-muted/20 flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
      class:opacity-60={following}
    >
      <span class="text-muted-foreground">{t("overlay.style.textShadow")}</span>
      <input
        type="checkbox"
        checked={shown.textShadowEnabled}
        onchange={(event) => onTextShadowEnabled(event.currentTarget.checked)}
      />
    </div>

    <div
      class="border-border/60 bg-muted/20 flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
      class:opacity-60={following}
    >
      <span class="text-muted-foreground">{t("overlay.style.background")}</span>
      <input
        type="checkbox"
        checked={shown.backgroundEnabled}
        onchange={(event) => onBackgroundEnabled(event.currentTarget.checked)}
      />
    </div>

    {#if shown.backgroundEnabled}
      <label
        class="text-muted-foreground block text-xs"
        class:opacity-60={following}
      >
        {t("overlay.style.backgroundOpacity", {
          value: Math.round(shownOpacity * 100),
        })}
        <input
          class="mt-1 w-full"
          type="range"
          min="0"
          max="1"
          step="0.02"
          value={shownOpacity}
          oninput={(event) => (draftOpacity = Number(event.currentTarget.value))}
          onchange={(event) => {
            onBackgroundOpacity(Number(event.currentTarget.value));
            draftOpacity = null;
          }}
        />
      </label>
    {/if}
  </fieldset>
</div>
