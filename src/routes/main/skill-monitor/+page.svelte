<script lang="ts">
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { page } from "$app/state";
  import MonitorTabNav, {
    type MonitorTab,
    type MonitorTabGroup,
  } from "$lib/components/monitor-tab-nav.svelte";
  import OverlayTextStyleFields from "$lib/components/hud/overlay-text-style-fields.svelte";
  import PanelVisibilityRow from "$lib/components/hud/PanelVisibilityRow.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import { activeLoadout } from "$lib/loadouts.svelte.js";
  import {
    SETTINGS,
    createDefaultOverlayVisibility,
    ensureOverlayTextStyle,
    type OverlayTextStyle,
    type OverlayVisibility,
  } from "$lib/settings-store";
  import {
    changeSkillCdSelection,
    normalizeSkillCdContent,
    type SkillCdAction,
  } from "$lib/skill-cd-layout";
  import { findAnySkillByBaseId, getSkillsByClass } from "$lib/skill-mappings";
  import {
    activeProfileOrDefault,
    editActiveSkillProfile,
    skillProfileCopyName,
  } from "$lib/skill-monitor-profile.svelte.js";
  import ProfileClassSettings from "./profile-class-settings.svelte";
  import TabBuffCoverage from "./tab-buff-coverage.svelte";
  import TabBuffMonitor from "./tab-buff-monitor.svelte";
  import TabBuffSettings from "./tab-buff-settings.svelte";
  import TabCustomPanel from "./tab-custom-panel.svelte";
  import TabPanelAttr from "./tab-panel-attr.svelte";
  import TabResource from "./tab-resource.svelte";
  import TabShieldDetailStyle from "./tab-shield-detail-style.svelte";
  import TabSkillCd from "./tab-skill-cd.svelte";

  type SkillMonitorTab =
    | "skill-cd"
    | "buff"
    | "panel-attr"
    | "custom-panel"
    | "shield-detail"
    | "buff-coverage"
    | "resource"
    | "buff-settings";

  /** The overlay group each tab draws; the buff tabs' panels have no switch. */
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

  const activeProfile = $derived(activeProfileOrDefault());
  const visibility = $derived<OverlayVisibility>({
    ...createDefaultOverlayVisibility(),
    ...activeProfile.overlayVisibility,
  });
  const overlayTextStyle = $derived(
    ensureOverlayTextStyle(activeProfile.overlayTextStyle),
  );
  const loadout = $derived(activeLoadout());

  let activeTab = $state<SkillMonitorTab>("skill-cd");
  const activeVisibilityKey = $derived(TAB_VISIBILITY_KEYS[activeTab]);

  function tab(
    id: SkillMonitorTab,
    labelKey: MessageKey,
  ): MonitorTab<SkillMonitorTab> {
    const key = TAB_VISIBILITY_KEYS[id];
    return key ? { id, labelKey, shown: visibility[key] } : { id, labelKey };
  }

  const tabGroups = $derived.by((): MonitorTabGroup<SkillMonitorTab>[] => [
    {
      id: "monitor",
      labelKey: "skillMonitor.tabGroups.monitor",
      tabs: [
        tab("skill-cd", "skillMonitor.tabs.skillCd"),
        tab("resource", "skillMonitor.tabs.resource"),
        tab("buff", "skillMonitor.tabs.buff"),
        tab("panel-attr", "skillMonitor.tabs.panelAttr"),
        tab("custom-panel", "skillMonitor.tabs.customPanel"),
        tab("shield-detail", "skillMonitor.tabs.shieldDetail"),
        tab("buff-coverage", "skillMonitor.tabs.buffCoverage"),
      ],
    },
    {
      id: "settings",
      labelKey: "buffSettings.tabGroup",
      tabs: [tab("buff-settings", "buffSettings.tab")],
    },
  ]);

  // Deep links (e.g. from the voice overview) open a given tab. Only the
  // URL is tracked: toggling a group's visibility must not switch tabs.
  $effect(() => {
    const requested = page.url.searchParams.get("tab");
    const known = untrack(() =>
      tabGroups.some((group) =>
        group.tabs.some((item) => item.id === requested),
      ),
    );
    if (known) activeTab = requested as SkillMonitorTab;
  });

  function setTextStyle(patch: Partial<OverlayTextStyle>) {
    editActiveSkillProfile((profile) => ({
      ...profile,
      overlayTextStyle: {
        ...ensureOverlayTextStyle(profile.overlayTextStyle),
        ...patch,
      },
    }));
  }

  /** Applies a cooldown grid edit made for `profileId` / `classKey`; false
   * (with a message) when the grid cannot take it. */
  function changeSkillCd(
    action: SkillCdAction,
    profileId: string,
    classKey: string,
  ): boolean {
    let changed = false;
    editActiveSkillProfile((profile) => {
      if (profile.id !== profileId || profile.selectedClass !== classKey) {
        return profile;
      }
      const result = changeSkillCdSelection(profile, action);
      if (!result.ok) {
        const skills = result.skillIds
          .map(
            (id) =>
              findAnySkillByBaseId(profile.selectedClass, id)?.name || `#${id}`,
          )
          .join(", ");
        toast.error(
          t(`skillMonitor.skillCd.layout.error.${result.reason}`, { skills }),
        );
        return profile;
      }
      changed = true;
      return {
        ...profile,
        monitoredSkillIds: result.monitoredSkillIds,
        skillCdRegions: result.skillCdRegions,
      };
    });
    return changed;
  }
</script>

<div class="space-y-6">
  <SettingsCard title={t("skillMonitor.main.general.title")}>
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
        editActiveSkillProfile((profile) => ({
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
          textShadowEnabled={overlayTextStyle.textShadowEnabled}
          backgroundEnabled={overlayTextStyle.backgroundEnabled}
          backgroundOpacity={overlayTextStyle.backgroundOpacity}
          onTextShadowEnabled={(textShadowEnabled) =>
            setTextStyle({ textShadowEnabled })}
          onBackgroundEnabled={(backgroundEnabled) =>
            setTextStyle({ backgroundEnabled })}
          onBackgroundOpacity={(backgroundOpacity) =>
            setTextStyle({
              backgroundOpacity: Math.max(0, Math.min(1, backgroundOpacity)),
            })}
        />
      </div>
    </div>
  </SettingsCard>

  <div class="border-border/60 bg-card/40 rounded-lg border p-2">
    <MonitorTabNav groups={tabGroups} bind:value={activeTab} />
  </div>

  {#if activeVisibilityKey}
    <PanelVisibilityRow
      domain="game"
      shown={visibility[activeVisibilityKey]}
      onchange={(shown) =>
        editActiveSkillProfile((profile) => ({
          ...profile,
          overlayVisibility: {
            ...createDefaultOverlayVisibility(),
            ...profile.overlayVisibility,
            [activeVisibilityKey]: shown,
          },
        }))}
    />
  {/if}

  {#key `${loadout?.id}:${activeProfile.id}`}
    {#if activeTab === "skill-cd"}
      {#key activeProfile.selectedClass}
        <TabSkillCd
          profileId={activeProfile.id}
          skillCdRegions={normalizeSkillCdContent(activeProfile)}
          onSkillCdAction={changeSkillCd}
          selectedClassKey={activeProfile.selectedClass}
          classSkills={getSkillsByClass(activeProfile.selectedClass)}
          monitoredSkillIds={activeProfile.monitoredSkillIds}
        />
      {/key}
    {:else if activeTab === "buff"}
      <TabBuffMonitor />
    {:else if activeTab === "panel-attr"}
      <TabPanelAttr />
    {:else if activeTab === "custom-panel"}
      <TabCustomPanel />
    {:else if activeTab === "shield-detail"}
      <TabShieldDetailStyle />
    {:else if activeTab === "buff-coverage"}
      <TabBuffCoverage />
    {:else if activeTab === "buff-settings"}
      <TabBuffSettings />
    {:else}
      <TabResource />
    {/if}
  {/key}
</div>
