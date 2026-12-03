<!--
  A buff picked into a list: its icon and name, with pin (show ahead of the
  others), settings and remove buttons.
-->
<script lang="ts">
  import SettingsIcon from "virtual:icons/lucide/settings-2";
  import StarIcon from "virtual:icons/lucide/star";
  import XIcon from "virtual:icons/lucide/x";
  import { buffDisplayName, buffIconSrc } from "$lib/buff-lookup.svelte";
  import { t } from "$lib/i18n/index.svelte";

  interface Props {
    buffId: number;
    pinned?: boolean | undefined;
    onpin?: (() => void) | undefined;
    onsettings?: (() => void) | undefined;
    onremove: () => void;
  }

  let { buffId, pinned = false, onpin, onsettings, onremove }: Props = $props();

  const name = $derived(buffDisplayName(buffId));
  const iconSrc = $derived(buffIconSrc(buffId));
  const buttonClass =
    "text-muted-foreground hover:bg-muted/60 hover:text-foreground flex h-7 w-7 cursor-pointer items-center justify-center rounded transition-colors";
</script>

<span
  class="border-border/60 bg-muted/20 inline-flex max-w-64 items-center gap-1 rounded-md border py-0.5 pr-0.5 pl-1"
>
  {#if iconSrc}
    <img src={iconSrc} alt="" class="size-7 shrink-0 rounded object-contain" />
  {/if}
  <span class="text-foreground min-w-0 truncate px-1 text-xs" title={name}>
    {name}
  </span>
  {#if onpin}
    <button
      type="button"
      class="{buttonClass} {pinned ? 'text-amber-500 hover:text-amber-400' : ''}"
      aria-pressed={pinned}
      aria-label={t(pinned ? "buffChip.unpin" : "buffChip.pin")}
      title={t(pinned ? "buffChip.unpin" : "buffChip.pin")}
      onclick={onpin}
    >
      <StarIcon
        class="h-3.5 w-3.5 {pinned ? 'fill-current' : ''}"
        aria-hidden="true"
      />
    </button>
  {/if}
  {#if onsettings}
    <button
      type="button"
      class={buttonClass}
      aria-label={t("buffSettings.settings")}
      title={t("buffSettings.settings")}
      onclick={onsettings}
    >
      <SettingsIcon class="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  {/if}
  <button
    type="button"
    class="{buttonClass} hover:bg-destructive/10 hover:text-destructive"
    aria-label={t("monitorUi.remove")}
    title={t("monitorUi.remove")}
    onclick={onremove}
  >
    <XIcon class="h-3.5 w-3.5" aria-hidden="true" />
  </button>
</span>
