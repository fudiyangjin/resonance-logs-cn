<script lang="ts">
  /**
   * @file Tool sidebar component for the toolbox layout.
   * Displays the list of available tools in the left panel.
   */
  import { t, getLocale, setLocale } from "$lib/i18n/index.svelte";
  import { page } from "$app/state";
  import { onMount } from "svelte";
  import { TOOL_ROUTES, type ToolRoute } from "./routes.svelte";
  import { hudDomainStatusOf } from "$lib/hud-domain-status.svelte";
  import {
    HUD_STATUS_LABEL_KEYS,
    hudStatusTone,
  } from "$lib/components/page/hud-domain-status-text";
  import { getVersion } from "@tauri-apps/api/app";
  import {
    APP_LOCALES,
    LOCALE_NATIVE_NAMES,
    USER_GUIDE_URLS,
    type AppLocale,
  } from "$lib/i18n/locales";
  import { SETTINGS } from "$lib/settings-store";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import BookOpen from "virtual:icons/lucide/book-open";
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import ExternalLink from "virtual:icons/lucide/external-link";
  import Languages from "virtual:icons/lucide/languages";
  import LayersIcon from "virtual:icons/lucide/layers";
  import SettingsIcon from "virtual:icons/lucide/settings";
  import UpdateIndicator from "$lib/components/UpdateIndicator.svelte";
  import {
    activeLoadout,
    listLoadouts,
    switchLoadout,
  } from "$lib/loadouts.svelte.js";

  // Check if current path matches or starts with the tool path
  function isActiveRoute(toolPath: string): boolean {
    const pathname = page.url.pathname;
    return pathname === toolPath || pathname.startsWith(toolPath + "/");
  }

  function selectLocale(locale: AppLocale) {
    SETTINGS.i18n.state.locale = locale;
    setLocale(locale);
  }

  let appVersion = $state("");
  onMount(() => {
    getVersion()
      .then((v) => (appVersion = v))
      .catch((err) => console.error("Failed to get app version", err));
  });

  const loadouts = $derived(listLoadouts());
  const currentLoadout = $derived(activeLoadout());
  // Opened in the system browser by tauri-plugin-opener's injected handler
  // for target="_blank" links.
  const userGuideUrl = $derived(USER_GUIDE_URLS[getLocale()]);
  const footerLinkClass =
    "inline-flex items-center gap-1 rounded-md border border-border/60 bg-popover/50 px-2 py-0.5 transition-colors hover:bg-muted hover:border-border hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
</script>

{#snippet navItem(route: ToolRoute)}
  {@const active = isActiveRoute(route.href)}
  {@const status = route.hudDomain ? hudDomainStatusOf(route.hudDomain) : null}
  <a
    href={route.href}
    aria-current={active ? "page" : undefined}
    class="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-200 {active
      ? 'bg-muted text-foreground shadow-sm'
      : 'text-muted-foreground hover:text-foreground hover:bg-popover/50'}"
  >
    <route.icon class="w-5 h-5 shrink-0" aria-hidden="true" />
    <span class="min-w-0 flex-1 truncate">{t(route.labelKey)}</span>
    {#if status && status !== "off"}
      {@const tone = hudStatusTone(status)}
      <span
        class="size-2 shrink-0 rounded-full {tone === 'on'
          ? 'bg-emerald-500'
          : 'border-[1.5px] border-amber-500'}"
        role="img"
        title={t(HUD_STATUS_LABEL_KEYS[status])}
        aria-label={t(HUD_STATUS_LABEL_KEYS[status])}
      ></span>
    {/if}
  </a>
{/snippet}

<aside
  class="flex flex-col w-56 shrink-0 bg-card/50 border-r border-border/50 h-full"
>
  <!-- Header with logo -->
  <div class="px-4 py-4 border-b border-border/50">
    <h1 class="text-lg font-bold text-foreground tracking-tight">
      {t("app.name")}
    </h1>
    <p class="text-xs text-muted-foreground mt-0.5">{t("toolbox.subtitle")}</p>
  </div>

  <!-- Global loadout switcher -->
  <div class="px-3 py-3 border-b border-border/50">
    <p
      class="px-1 pb-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider"
    >
      {t("loadout.sidebar.label")}
    </p>
    <div class="flex items-center gap-1.5">
      <Popover.Root>
        <Popover.Trigger
          class="group flex-1 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-border/60 bg-muted/30 text-sm text-foreground cursor-pointer transition-colors hover:bg-muted hover:border-border focus:outline-none focus:ring-2 focus:ring-primary/40 min-w-0"
        >
          <span class="flex items-center gap-2 min-w-0">
            <LayersIcon class="w-3.5 h-3.5 opacity-70 shrink-0" />
            <span class="truncate">
              {currentLoadout?.name || t("loadout.sidebar.empty")}
            </span>
          </span>
          <ChevronDown
            class="w-3 h-3 opacity-60 transition-transform duration-200 group-data-[state=open]:rotate-180 shrink-0"
          />
        </Popover.Trigger>
        <Popover.Content
          class="w-52 p-1"
          align="start"
          side="bottom"
          sideOffset={6}
        >
          {#each loadouts as loadout (loadout.id)}
            <button
              type="button"
              onclick={() => switchLoadout(loadout.id)}
              class="w-full text-left px-2 py-1.5 rounded text-xs transition-colors truncate {currentLoadout?.id ===
              loadout.id
                ? 'bg-muted text-foreground font-medium'
                : 'text-muted-foreground hover:bg-popover/70 hover:text-foreground'}"
            >
              {loadout.name}
            </button>
          {/each}
        </Popover.Content>
      </Popover.Root>
      <a
        href="/main/loadouts"
        title={t("loadout.sidebar.manage")}
        class="shrink-0 flex items-center justify-center w-8 h-8 rounded-lg border border-border/60 bg-muted/30 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
      >
        <SettingsIcon class="w-3.5 h-3.5" />
      </a>
    </div>
  </div>

  <!-- Tool list -->
  <nav class="flex-1 p-3 space-y-1 overflow-y-auto">
    <p
      class="px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider"
    >
      {t("toolbox.section.tools")}
    </p>
    {#each TOOL_ROUTES as route (route.href)}
      {@render navItem(route)}
    {/each}
  </nav>

  <!-- Project links, version, and language -->
  <div class="p-3 border-t border-border/50">
    <div
      class="flex flex-col items-center gap-1.5 text-xs text-muted-foreground"
    >
      <div class="flex items-center justify-center gap-1.5">
        <a href={userGuideUrl} target="_blank" rel="noreferrer" class={footerLinkClass}>
          <BookOpen class="size-3.5 opacity-70" aria-hidden="true" />
          {t("toolbox.userGuide")}
          <ExternalLink class="size-3 opacity-60" aria-hidden="true" />
        </a>
        <a href="/main/app-settings?tab=about" class={footerLinkClass}>
          {t("appSettings.tabs.about")}
        </a>
      </div>
      <div class="flex w-full items-center justify-center gap-1.5">
        <span class="shrink-0"
          >v{appVersion || t("toolbox.versionLoading")}</span
        >
        <UpdateIndicator />
      </div>
      <div class="flex items-center gap-1.5">
        <span class="opacity-60">language:</span>
        <Popover.Root>
          <Popover.Trigger
            class="group inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border/60 bg-popover/50 cursor-pointer transition-colors hover:bg-muted hover:border-border hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <Languages class="w-3.5 h-3.5 opacity-70" />
            {LOCALE_NATIVE_NAMES[SETTINGS.i18n.state.locale]}
            <ChevronDown
              class="w-3 h-3 opacity-60 transition-transform duration-200 group-data-[state=open]:rotate-180"
            />
          </Popover.Trigger>
          <Popover.Content
            class="w-36 p-1"
            align="center"
            side="top"
            sideOffset={6}
          >
            {#each APP_LOCALES as locale (locale)}
              <button
                type="button"
                onclick={() => selectLocale(locale)}
                class="w-full text-left px-2 py-1.5 rounded text-xs transition-colors {SETTINGS
                  .i18n.state.locale === locale
                  ? 'bg-muted text-foreground font-medium'
                  : 'text-muted-foreground hover:bg-popover/70 hover:text-foreground'}"
              >
                {LOCALE_NATIVE_NAMES[locale]}
              </button>
            {/each}
          </Popover.Content>
        </Popover.Root>
      </div>
    </div>
  </div>
</aside>
