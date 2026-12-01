<script lang="ts">
  /**
   * @file Layout for the DPS detection tool: header with the DPS window's
   * state and its one toggle, then the route tabs.
   */
  import { page } from "$app/state";
  import { t } from "$lib/i18n/index.svelte";
  import { DPS_SUB_ROUTES } from "../routes.svelte";
  import ActivityIcon from "virtual:icons/lucide/activity";
  import EyeIcon from "virtual:icons/lucide/eye";
  import EyeOffIcon from "virtual:icons/lucide/eye-off";
  import {
    isOverlayWindowVisible,
    toggleOverlayWindow,
  } from "$lib/overlay-window-visibility.svelte";
  import PageHeader from "$lib/components/page/PageHeader.svelte";
  import StatusBadge from "$lib/components/page/StatusBadge.svelte";
  import { Button } from "$lib/components/ui/button";
  import {
    TABS_LIST_CLASS,
    TABS_TRIGGER_CLASS,
  } from "$lib/components/ui/tabs/tabs-styles";
  import { cn } from "$lib/utils";
  import LiveProfileSwitcher from "./profile-switcher.svelte";

  let { children } = $props();

  const liveVisible = $derived(isOverlayWindowVisible("live"));

  function isActiveTab(tabPath: string): boolean {
    const pathname = page.url.pathname;
    return pathname === tabPath || pathname.startsWith(tabPath + "/");
  }

  // Settings / themes / challenge all edit the active live profile.
  const editsLiveProfile = $derived(
    isActiveTab("/main/dps/settings") ||
      isActiveTab("/main/dps/themes") ||
      isActiveTab("/main/dps/challenge"),
  );
</script>

<div class="space-y-6">
  <PageHeader
    icon={ActivityIcon}
    title={t("dps.title")}
    description={t("dps.description")}
  >
    {#snippet status()}
      <StatusBadge
        tone={liveVisible ? "on" : "off"}
        text={t(liveVisible ? "dps.live.status.on" : "dps.live.status.off")}
      />
    {/snippet}
    {#snippet actions()}
      <Button
        variant={liveVisible ? "outline" : "default"}
        aria-pressed={liveVisible}
        onclick={() => toggleOverlayWindow("live")}
      >
        {#if liveVisible}
          <EyeOffIcon aria-hidden="true" />
          {t("dps.live.hide")}
        {:else}
          <EyeIcon aria-hidden="true" />
          {t("dps.live.show")}
        {/if}
      </Button>
    {/snippet}
  </PageHeader>

  <div class="flex flex-wrap items-center justify-between gap-3">
    <nav class={TABS_LIST_CLASS} aria-label={t("dps.title")}>
      {#each Object.entries(DPS_SUB_ROUTES) as [href, route] (href)}
        {@const active = isActiveTab(href)}
        <a
          {href}
          data-state={active ? "active" : "inactive"}
          aria-current={active ? "page" : undefined}
          class={cn(TABS_TRIGGER_CLASS, "px-3")}
        >
          <route.icon aria-hidden="true" />
          {t(route.labelKey)}
        </a>
      {/each}
    </nav>
    {#if editsLiveProfile}
      <LiveProfileSwitcher />
    {/if}
  </div>

  <div class="min-h-0">
    {@render children()}
  </div>
</div>
