<script lang="ts">
  import PageHeader from "$lib/components/page/PageHeader.svelte";
  /**
   * @file Application-level settings (network / shortcuts / diagnostics /
   * language / what history records). These are global — they don't travel
   * with a loadout and aren't exported. DPS-specific display settings (live /
   * history) live under the DPS tool's own settings tab.
   */
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import * as Tabs from "$lib/components/ui/tabs/index.js";
  import NetworkSettings from "../dps/settings/network.svelte";
  import ShortcutsSettings from "../dps/settings/shortcuts.svelte";
  import DebugSettings from "../dps/settings/debug.svelte";
  import LanguageSettings from "./language.svelte";
  import BehaviorSettings from "./behavior.svelte";
  import AppearanceSettings from "./appearance.svelte";
  import HistoryRetentionSettings from "./history-retention.svelte";
  import HistoryRecordingSettings from "./history-recording.svelte";
  import TeamShareSettings from "./team-share.svelte";
  import HpReportSettings from "./hp-report.svelte";
  import AuthorCredentialSettings from "./author-credential.svelte";
  import AboutProject from "./about-project.svelte";
  import CogIcon from "virtual:icons/lucide/cog";

  const settingsTabs = [
    { id: "general", labelKey: "appSettings.tabs.general" },
    { id: "history", labelKey: "appSettings.tabs.history" },
    { id: "appearance", labelKey: "appSettings.tabs.appearance" },
    { id: "network", labelKey: "appSettings.tabs.network" },
    { id: "shortcuts", labelKey: "appSettings.tabs.shortcuts" },
    { id: "diagnostics", labelKey: "appSettings.tabs.diagnostics" },
    { id: "about", labelKey: "appSettings.tabs.about" },
  ] satisfies Array<{ id: string; labelKey: MessageKey }>;

  function getActiveTab() {
    const requested = page.url.searchParams.get("tab");
    return settingsTabs.find((tab) => tab.id === requested)?.id ?? "general";
  }

  function selectTab(tab: string) {
    const url = new URL(page.url);
    url.searchParams.set("tab", tab);
    void goto(url, { replaceState: true, keepFocus: true, noScroll: true });
  }
</script>

<div class="space-y-6">
  <PageHeader
    icon={CogIcon}
    title={t("appSettings.title")}
    description={t("appSettings.description")}
  />

  <Tabs.Root bind:value={getActiveTab, selectTab}>
    <Tabs.List class="h-auto max-w-full flex-wrap justify-start">
      {#each settingsTabs as tab (tab.id)}
        <Tabs.Trigger value={tab.id} class="h-8 flex-none">{t(tab.labelKey)}</Tabs.Trigger>
      {/each}
    </Tabs.List>

    <Tabs.Content value="general">
      <div class="space-y-3">
        <LanguageSettings />
        <BehaviorSettings />
        <TeamShareSettings />
        <HpReportSettings />
        <AuthorCredentialSettings />
      </div>
    </Tabs.Content>

    <Tabs.Content value="history">
      <div class="space-y-3">
        <HistoryRecordingSettings />
        <HistoryRetentionSettings />
      </div>
    </Tabs.Content>

    <Tabs.Content value="appearance">
      <AppearanceSettings />
    </Tabs.Content>

    <Tabs.Content value="network">
      <NetworkSettings />
    </Tabs.Content>

    <ShortcutsSettings />

    <Tabs.Content value="diagnostics">
      <DebugSettings />
    </Tabs.Content>

    <Tabs.Content value="about">
      <AboutProject />
    </Tabs.Content>
  </Tabs.Root>
</div>
