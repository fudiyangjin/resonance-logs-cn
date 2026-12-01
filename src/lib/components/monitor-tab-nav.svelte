<script lang="ts" module>
  import type { MessageKey } from "$lib/i18n/index.svelte";

  export type MonitorTab<T extends string> = {
    id: T;
    labelKey: MessageKey;
    /** Whether the tab's overlay area is shown; omit for tabs without one. */
    shown?: boolean;
  };

  export type MonitorTabGroup<T extends string> = {
    id: string;
    labelKey: MessageKey;
    tabs: MonitorTab<T>[];
  };
</script>

<script lang="ts" generics="T extends string">
  import { t } from "$lib/i18n/index.svelte";
  import { cn } from "$lib/utils";
  import {
    TABS_LIST_CLASS,
    TABS_TRIGGER_CLASS,
  } from "$lib/components/ui/tabs/tabs-styles";

  interface Props {
    groups: MonitorTabGroup<T>[];
    value: T;
  }

  let { groups, value = $bindable() }: Props = $props();
</script>

<!--
  Groups wrap as a whole: a group moves to the next line when it does not fit
  beside the previous one, and only wraps inside itself when it is wider than
  the bar on its own. Same look as the bits-ui tabs elsewhere.
-->
<div class="flex flex-wrap items-center gap-x-5 gap-y-2">
  {#each groups as group (group.id)}
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-muted-foreground px-1 text-xs font-medium">
        {t(group.labelKey)}
      </span>
      <div
        class={cn(TABS_LIST_CLASS, "h-auto flex-wrap")}
        role="tablist"
        aria-label={t(group.labelKey)}
      >
        {#each group.tabs as tab (tab.id)}
          <button
            type="button"
            role="tab"
            aria-selected={value === tab.id}
            data-state={value === tab.id ? "active" : "inactive"}
            class={cn(TABS_TRIGGER_CLASS, "h-7 flex-none px-3")}
            onclick={() => {
              value = tab.id;
            }}
          >
            {t(tab.labelKey)}
            {#if tab.shown}
              <span
                class="size-1.5 shrink-0 rounded-full bg-emerald-500"
                title={t("components.monitorTabNav.panelShown")}
                aria-label={t("components.monitorTabNav.panelShown")}
                role="img"
              ></span>
            {/if}
          </button>
        {/each}
      </div>
    </div>
  {/each}
</div>
