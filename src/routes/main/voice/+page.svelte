<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { page } from "$app/state";
  import AudioLinesIcon from "virtual:icons/lucide/audio-lines";
  import BellRingIcon from "virtual:icons/lucide/bell-ring";
  import ListMusicIcon from "virtual:icons/lucide/list-music";
  import MegaphoneIcon from "virtual:icons/lucide/megaphone";
  import Settings2Icon from "virtual:icons/lucide/settings-2";
  import SquareIcon from "virtual:icons/lucide/square";
  import { commands } from "$lib/bindings";
  import * as Tabs from "$lib/components/ui/tabs/index.js";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import {
    VOICE,
    ensureVoiceListeners,
    refreshVoiceStatus,
  } from "$lib/stores/voice-store.svelte";
  import {
    voicePage,
    voiceTabOf,
    type VoiceTab,
  } from "$lib/voice/voice-page.svelte";
  import TabAdvanced from "./tab-advanced.svelte";
  import GenerationProgress from "./generation-progress.svelte";
  import TabAlerts from "./tab-alerts.svelte";
  import TabOverview from "./tab-overview.svelte";
  import TabPhrases from "./tab-phrases.svelte";
  import TabVoices from "./tab-voices.svelte";

  const TABS: {
    id: VoiceTab;
    labelKey: MessageKey;
    icon: typeof Settings2Icon;
  }[] = [
    { id: "overview", labelKey: "voice.tabs.overview", icon: MegaphoneIcon },
    { id: "voices", labelKey: "voice.tabs.voices", icon: AudioLinesIcon },
    { id: "phrases", labelKey: "voice.tabs.phrases", icon: ListMusicIcon },
    { id: "alerts", labelKey: "voice.tabs.alerts", icon: BellRingIcon },
    { id: "advanced", labelKey: "voice.tabs.advanced", icon: Settings2Icon },
  ];

  // Deep links (`?tab=alerts`, or an older id such as `?tab=model`).
  $effect(() => {
    const requested = voiceTabOf(page.url.searchParams.get("tab"));
    untrack(() => {
      if (requested) voicePage.tab = requested;
    });
  });

  onMount(async () => {
    await ensureVoiceListeners();
    if (!VOICE.cloudProgress.active) await refreshVoiceStatus();
  });
</script>

<Tabs.Root bind:value={voicePage.tab} class="gap-5">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <Tabs.List class="w-full sm:w-fit">
      {#each TABS as tab (tab.id)}
        <Tabs.Trigger value={tab.id} class="px-3">
          <tab.icon />
          {t(tab.labelKey)}
        </Tabs.Trigger>
      {/each}
    </Tabs.List>
    <!-- Page-wide: stops whatever is playing, including a preview started on any tab. -->
    <button
      type="button"
      class="border-border/60 hover:bg-muted/40 flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs"
      title={t("voice.overview.stopPlayback.hint")}
      onclick={() => void commands.voiceStopPlayback()}
    >
      <SquareIcon class="h-3.5 w-3.5" />
      {t("voice.overview.stopPlayback")}
    </button>
  </div>

  {#if !VOICE.cloudProgress.active}<GenerationProgress />{/if}
  <Tabs.Content value="overview"><TabOverview /></Tabs.Content>
  <Tabs.Content value="voices"><TabVoices /></Tabs.Content>
  <Tabs.Content value="phrases"><TabPhrases /></Tabs.Content>
  <Tabs.Content value="alerts"><TabAlerts /></Tabs.Content>
  <Tabs.Content value="advanced"><TabAdvanced /></Tabs.Content>
</Tabs.Root>
