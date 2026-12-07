<script lang="ts">
  import { page } from "$app/state";
  import { t } from "$lib/i18n/index.svelte";
  import {
    TABS_LIST_CLASS,
    TABS_TRIGGER_CLASS,
  } from "$lib/components/ui/tabs/tabs-styles";
  import { cn } from "$lib/utils";
  import { activeLiveProfileId } from "$lib/live-meter-profile.svelte";
  import { initMeterDrafts } from "$lib/meter-drafts.svelte";
  initMeterDrafts();
  let { children } = $props();
  const sections = ["rules", "live", "history", "appearance"] as const;
</script>

<nav
  aria-label={t("routes.dps.settings")}
  class={cn(TABS_LIST_CLASS, "mb-4 h-auto max-w-full flex-wrap")}
>
  {#each sections as section}
    {@const href = "/main/dps/settings/" + section}
    {@const active = page.url.pathname === href}
    <a
      {href}
      aria-current={active ? "page" : undefined}
      data-state={active ? "active" : "inactive"}
      class={TABS_TRIGGER_CLASS}>{t(`dps.config.${section}` as const)}</a
    >
  {/each}
</nav>
{#key activeLiveProfileId()}
  <div class="space-y-3">{@render children()}</div>
{/key}
