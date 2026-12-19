<script lang="ts">
  /** @file One voice in the default-voice list: a radio choice plus its own actions. */
  import type { Snippet } from "svelte";

  interface Props {
    title: string;
    subtitle: string;
    selected: boolean;
    disabled?: boolean;
    /** A short status shown next to the title. */
    badge?: { text: string; tone: "muted" | "warning" | "danger" } | null;
    onselect: () => void;
    actions?: Snippet;
    children?: Snippet;
  }

  let {
    title,
    subtitle,
    selected,
    disabled = false,
    badge = null,
    onselect,
    actions,
    children,
  }: Props = $props();

  const BADGE_TONES = {
    muted: "bg-muted/50 text-muted-foreground",
    warning: "bg-amber-500/15 text-amber-500",
    danger: "bg-destructive/15 text-destructive",
  } as const;
</script>

<div
  class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3 transition-colors {selected
    ? 'border-primary bg-primary/5'
    : 'border-border/60 bg-background/50'}"
>
  <label
    class="flex min-w-0 flex-[1_1_16rem] cursor-pointer items-center gap-3"
  >
    <input
      type="radio"
      name="voice-default"
      class="accent-primary h-4 w-4 shrink-0"
      checked={selected}
      {disabled}
      onchange={onselect}
    />
    <span class="min-w-0">
      <span class="text-foreground flex items-center gap-2 text-sm font-medium">
        <span class="truncate">{title}</span>
        {#if badge}
          <span
            class="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-normal {BADGE_TONES[
              badge.tone
            ]}"
          >
            {badge.text}
          </span>
        {/if}
      </span>
      <span
        class="text-foreground/75 block text-xs leading-relaxed wrap-anywhere"
        >{subtitle}</span
      >
      {@render children?.()}
    </span>
  </label>
  {#if actions}
    <div class="ml-auto flex max-w-full flex-wrap items-center gap-2">
      {@render actions()}
    </div>
  {/if}
</div>
