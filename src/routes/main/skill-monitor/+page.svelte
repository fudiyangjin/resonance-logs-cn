<script lang="ts">
  import { untrack } from "svelte";
  import { page } from "$app/state";
  import MonitorTabNav, {
    type MonitorTabGroup,
  } from "$lib/components/monitor-tab-nav.svelte";
  import OverlayTextStyleFields from "$lib/components/hud/overlay-text-style-fields.svelte";
  import PanelVisibilityRow from "$lib/components/hud/PanelVisibilityRow.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import SharePageButton from "$lib/components/share/SharePageButton.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { activeLoadout } from "$lib/loadouts.svelte.js";
  import {
    SETTINGS,
    createDefaultOverlayVisibility,
    type OverlayVisibility,
  } from "$lib/settings-store";
  import { skillProfileCopyName } from "$lib/skill-monitor-profile.svelte.js";
  import ProfileClassSettings from "./profile-class-settings.svelte";
  import { createSkillMonitorEditor } from "./skill-monitor-editor.svelte";
  import TabBuffCoverage from "./tab-buff-coverage.svelte";
  import TabBuffMonitor from "./tab-buff-monitor.svelte";
  import TabCustomPanel from "./tab-custom-panel.svelte";
  import TabPanelAttr from "./tab-panel-attr.svelte";
  import TabResource from "./tab-resource.svelte";
  import TabShieldDetailStyle from "./tab-shield-detail-style.svelte";
  import TabSkillCd from "./tab-skill-cd.svelte";

  const editor = createSkillMonitorEditor();
  const activeProfile = $derived(editor.activeProfile);

  type SkillMonitorTab =
    | "skill-cd"
    | "buff"
    | "panel-attr"
    | "custom-panel"
    | "shield-detail"
    | "buff-coverage"
    | "resource";

  let activeTab = $state<SkillMonitorTab>("skill-cd");

  const tabGroups = $derived.by((): MonitorTabGroup<SkillMonitorTab>[] => [
    {
      id: "monitor",
      labelKey: "skillMonitor.tabGroups.monitor",
      tabs: [
        {
          id: "skill-cd",
          labelKey: "skillMonitor.tabs.skillCd",
          shown: editor.showSkillCdGroup,
        },
        {
          id: "resource",
          labelKey: "skillMonitor.tabs.resource",
          shown: editor.showResourceGroup,
        },
        { id: "buff", labelKey: "skillMonitor.tabs.buff" },
        {
          id: "panel-attr",
          labelKey: "skillMonitor.tabs.panelAttr",
          shown: editor.showPanelAttrGroup,
        },
        {
          id: "custom-panel",
          labelKey: "skillMonitor.tabs.customPanel",
          shown: editor.showCustomPanelGroup,
        },
        {
          id: "shield-detail",
          labelKey: "skillMonitor.tabs.shieldDetail",
          shown: editor.showShieldDetailGroup,
        },
        {
          id: "buff-coverage",
          labelKey: "skillMonitor.tabs.buffCoverage",
          shown: editor.showBuffCoverageGroup,
        },
      ],
    },
  ]);

  const loadout = $derived(activeLoadout());

  /** The overlay group each tab draws; the buff tab's panels have no switch. */
  const TAB_VISIBILITY_KEYS: Partial<
    Record<SkillMonitorTab, keyof OverlayVisibility>
  > = {
    "skill-cd": "showSkillCdGroup",
    resource: "showResourceGroup",
    "panel-attr": "showPanelAttrGroup",
    "custom-panel": "showCustomPanelGroup",
    "shield-detail": "showShieldDetailGroup",
    "buff-coverage": "showBuffCoverageGroup",
  };
  const DEFAULT_VISIBILITY = createDefaultOverlayVisibility();
  const activeVisibilityKey = $derived(TAB_VISIBILITY_KEYS[activeTab]);

  // Deep links (e.g. from the history burst review) open a given tab. Only
  // the URL is tracked: toggling a group's visibility must not switch tabs.
  $effect(() => {
    const requested = page.url.searchParams.get("tab");
    const known = untrack(() =>
      tabGroups.some((group) => group.tabs.some((tab) => tab.id === requested)),
    );
    if (known) activeTab = requested as SkillMonitorTab;
  });
</script>

<div class="space-y-6">
  <SettingsCard title={t("skillMonitor.main.general.title")}>
    {#snippet actions()}
      <SharePageButton domains={["skill"]} />
    {/snippet}
    {#if loadout}
      {#key `${loadout.id}:${activeProfile.id}`}
        <ProfileClassSettings
          profile={activeProfile}
          {loadout}
          copyName={skillProfileCopyName(
            activeProfile,
            SETTINGS.skillMonitor.state.profiles,
          )}
        />
      {/key}
    {/if}
    <SettingsSwitch
      checked={activeProfile.autoHideInDailyScenes ?? false}
      onCheckedChange={(value) =>
        editor.updateActiveProfile((profile) => ({
          ...profile,
          autoHideInDailyScenes: value,
        }))}
      label={t("skillMonitor.main.autoHideInDailyScenes.label")}
      description={t("skillMonitor.main.autoHideInDailyScenes.description")}
    />
    <div class="border-border/40 space-y-2 border-t pt-3">
      <div>
        <h3 class="text-foreground text-sm font-medium">
          {t("hudTextStyle.base.title")}
        </h3>
        <p class="text-muted-foreground text-xs">
          {t("hudTextStyle.base.skillDescription")}
        </p>
      </div>
      <div class="max-w-md">
        <OverlayTextStyleFields
          textShadowEnabled={editor.overlayTextStyle.textShadowEnabled}
          backgroundEnabled={editor.overlayTextStyle.backgroundEnabled}
          backgroundOpacity={editor.overlayTextStyle.backgroundOpacity}
          onTextShadowEnabled={editor.setOverlayTextShadowEnabled}
          onBackgroundEnabled={editor.setOverlayBackgroundEnabled}
          onBackgroundOpacity={editor.setOverlayBackgroundOpacity}
        />
      </div>
    </div>
  </SettingsCard>

  <div
    class="border-border/60 bg-card/40 rounded-lg border p-2 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <MonitorTabNav groups={tabGroups} bind:value={activeTab} />
  </div>

  {#if activeVisibilityKey}
    <PanelVisibilityRow
      domain="game"
      shown={activeProfile.overlayVisibility?.[activeVisibilityKey] ??
        DEFAULT_VISIBILITY[activeVisibilityKey]}
      onchange={(shown) =>
        editor.setOverlaySectionVisibility(activeVisibilityKey, shown)}
    />
  {/if}

  {#if activeTab === "skill-cd"}
    {#key `${activeProfile.id}:${editor.selectedClassKey}`}
      <TabSkillCd
        profileId={activeProfile.id}
        skillCdRegions={editor.skillCdRegions}
        onSkillCdAction={editor.changeSkillCd}
        selectedClassKey={editor.selectedClassKey}
        classSkills={editor.classSkills}
        monitoredSkillIds={editor.monitoredSkillIds}
      />
    {/key}
  {:else if activeTab === "buff"}
    {#key editor.activeProfileIndex}
      <TabBuffMonitor {editor} />
    {/key}
  {:else if activeTab === "panel-attr"}
    <TabPanelAttr {editor} />
  {:else if activeTab === "custom-panel"}
    <TabCustomPanel {editor} />
  {:else if activeTab === "shield-detail"}
    <TabShieldDetailStyle {editor} />
  {:else if activeTab === "buff-coverage"}
    <TabBuffCoverage {editor} />
  {:else}
    {#key activeProfile.id}
      <TabResource />
    {/key}
  {/if}
</div>
