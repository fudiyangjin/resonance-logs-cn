<!--
  One row of a monitor list: the entry's own content and options, then the
  row actions (panel switch, details toggle, move up/down, remove).
  `details` (usually the voice binding) opens below the row. With
  `onshownchange` the row can be kept off its panel; it stays listed (and
  voiced), dimmed.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import ArrowDownIcon from "virtual:icons/lucide/arrow-down";
  import ArrowUpIcon from "virtual:icons/lucide/arrow-up";
  import ChevronDownIcon from "virtual:icons/lucide/chevron-down";
  import XIcon from "virtual:icons/lucide/x";
  import { Switch } from "$lib/components/ui/switch";
  import { t } from "$lib/i18n/index.svelte";
  import type { MoveDirection } from "$lib/list-ops";
  import { cn } from "$lib/utils";

  interface Props {
    /** Position in its list; needed with `onmove`. */
    index?: number | undefined;
    count?: number | undefined;
    onmove?: ((direction: MoveDirection) => void) | undefined;
    onremove?: (() => void) | undefined;
    removeLabel?: string | undefined;
    /** Content opened below the row, such as the voice binding. */
    details?: Snippet | undefined;
    detailsLabel?: string | undefined;
    /** Marks the toggle when the details hold settings. */
    detailsActive?: boolean | undefined;
    expanded?: boolean | undefined;
    /** Whether the entry is drawn on its panel; needs `onshownchange`. */
    shown?: boolean | undefined;
    onshownchange?: ((shown: boolean) => void) | undefined;
    children: Snippet;
  }

  let {
    index = 0,
    count = 1,
    onmove,
    onremove,
    removeLabel,
    details,
    detailsLabel,
    detailsActive = false,
    expanded = $bindable(false),
    shown = true,
    onshownchange,
    children,
  }: Props = $props();

  const detailsId = $props.id();
  const actionClass =
    "border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-primary/50 flex h-8 min-w-8 cursor-pointer items-center justify-center gap-1 rounded-md border px-2 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40";
</script>

<div class="border-border/60 bg-muted/20 rounded-lg border p-2">
  <div class="flex flex-wrap items-center gap-2">
    <div
      class={cn(
        "flex min-w-0 flex-1 flex-wrap items-center gap-2 transition-opacity",
        onshownchange && !shown && "opacity-50",
      )}
    >
      {@render children()}
    </div>
    <div class="flex shrink-0 items-center gap-1">
      {#if onshownchange}
        <label
          class="text-muted-foreground mr-1 flex cursor-pointer items-center gap-1.5 text-xs"
          title={t("monitorUi.showOnPanelHint")}
        >
          <Switch bind:checked={() => shown, (next) => onshownchange(next)} />
          {t("monitorUi.showOnPanel")}
        </label>
      {/if}
      {#if details}
        <button
          type="button"
          class={cn(
            actionClass,
            detailsActive && "border-primary/60 text-primary",
          )}
          aria-expanded={expanded}
          aria-controls={detailsId}
          onclick={() => (expanded = !expanded)}
        >
          {detailsLabel ?? t("monitorUi.voice")}
          <ChevronDownIcon
            class="h-3.5 w-3.5 transition-transform duration-200 {expanded
              ? 'rotate-180'
              : ''}"
            aria-hidden="true"
          />
        </button>
      {/if}
      {#if onmove}
        <button
          type="button"
          class={actionClass}
          aria-label={t("monitorUi.moveUp")}
          title={t("monitorUi.moveUp")}
          disabled={index === 0}
          onclick={() => onmove("up")}
        >
          <ArrowUpIcon class="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          class={actionClass}
          aria-label={t("monitorUi.moveDown")}
          title={t("monitorUi.moveDown")}
          disabled={index >= count - 1}
          onclick={() => onmove("down")}
        >
          <ArrowDownIcon class="h-4 w-4" aria-hidden="true" />
        </button>
      {/if}
      {#if onremove}
        <button
          type="button"
          class={cn(
            actionClass,
            "hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive",
          )}
          aria-label={removeLabel ?? t("monitorUi.remove")}
          title={removeLabel ?? t("monitorUi.remove")}
          onclick={onremove}
        >
          <XIcon class="h-4 w-4" aria-hidden="true" />
        </button>
      {/if}
    </div>
  </div>
  {#if details && expanded}
    <div id={detailsId} class="border-border/40 mt-2 border-t pt-2">
      {@render details()}
    </div>
  {/if}
</div>
