<script lang="ts">
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import MonitorTabNav, {
    type MonitorTabGroup,
  } from "$lib/components/monitor-tab-nav.svelte";
  import SharePageButton from "$lib/components/share/SharePageButton.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import PanelVisibilityRow from "$lib/components/hud/PanelVisibilityRow.svelte";
  import OverlayTextStyleFields from "$lib/components/hud/overlay-text-style-fields.svelte";
  import TabEntityDuration from "./tab-entity-duration.svelte";
  import TabMonsterRoster from "./tab-monster-roster.svelte";
  import TabMonsterSkill from "./tab-monster-skill.svelte";
  import TabTeammateCd from "./tab-teammate-cd.svelte";
  import TabMonsterBuff from "./tab-monster-buff.svelte";
  import TabTeammateBuff from "./tab-teammate-buff.svelte";
  import TabHate from "./tab-hate.svelte";
  import TabStun from "./tab-stun.svelte";
  import TabHp from "./tab-hp.svelte";
  import TabFantasy from "./tab-fantasy.svelte";
  import TabBossDbm from "./tab-boss-dbm.svelte";
  import { page } from "$app/state";
  import { t } from "$lib/i18n/index.svelte";
  import {
    SETTINGS,
    ensureOverlayTextStyle,
    type MonsterOverlayVisibility,
    type OverlayTextStyle,
  } from "$lib/settings-store";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import {
    addRosterSkillEntry,
    moveRosterSkillEntry,
    patchRosterSkillEntry,
    removeRosterSkillEntry,
    type RosterSkillEntryPatch,
  } from "$lib/roster-skill-entries";
  import {
    blockRosterMonster,
    unblockRosterMonster,
  } from "$lib/monster-roster-settings";
  import { createMonsterMonitorEditor } from "./monster-monitor-editor.svelte";

  const editor = createMonsterMonitorEditor();

  /** Default text style of the monster panels that follow it. */
  const baseTextStyle = $derived(
    ensureOverlayTextStyle(SETTINGS.monsterMonitor.state.hudTextStyle),
  );

  function setBaseTextStyle(patch: Partial<OverlayTextStyle>) {
    updateMonsterMonitor((state) => ({
      hudTextStyle: { ...ensureOverlayTextStyle(state.hudTextStyle), ...patch },
    }));
  }

  type MonsterMonitorTab =
    | "buff"
    | "teammate"
    | "teammateCd"
    | "hate"
    | "stun"
    | "hp"
    | "roster"
    | "fantasy"
    | "bossDbm"
    | "monsterSkill"
    | "entityDuration";
  let activeTab = $state<MonsterMonitorTab>("buff");

  const tabGroups = $derived.by(
    (): MonitorTabGroup<MonsterMonitorTab>[] => [
      {
        id: "target",
        labelKey: "monsterMonitor.tabGroups.target",
        tabs: [
          {
            id: "buff",
            labelKey: "monsterMonitor.tabs.buff",
            shown: editor.overlayVisibility.showMonsterBuffPanel,
          },
          {
            id: "hate",
            labelKey: "monsterMonitor.tabs.hate",
            shown: editor.overlayVisibility.showHatePanel,
          },
          {
            id: "stun",
            labelKey: "monsterMonitor.tabs.stun",
            shown: editor.overlayVisibility.showStunPanel,
          },
          {
            id: "hp",
            labelKey: "monsterMonitor.tabs.hp",
            shown: editor.overlayVisibility.showHpPanel,
          },
          {
            id: "roster",
            labelKey: "monsterMonitor.tabs.roster",
            shown: editor.overlayVisibility.showRosterPanel,
          },
        ],
      },
      {
        id: "team",
        labelKey: "monsterMonitor.tabGroups.team",
        tabs: [
          {
            id: "teammate",
            labelKey: "monsterMonitor.tabs.teammate",
            shown: editor.overlayVisibility.showTeammateBuffPanel,
          },
          {
            id: "teammateCd",
            labelKey: "monsterMonitor.tabs.teammateCd",
            shown: editor.overlayVisibility.showTeammateCdPanel,
          },
          {
            id: "fantasy",
            labelKey: "monsterMonitor.tabs.fantasy",
            shown: editor.overlayVisibility.showFantasyPanel,
          },
        ],
      },
      {
        id: "alert",
        labelKey: "monsterMonitor.tabGroups.alert",
        tabs: [
          {
            id: "bossDbm",
            labelKey: "monsterMonitor.tabs.bossDbm",
            shown: editor.overlayVisibility.showBossDbmPanel,
          },
          {
            id: "monsterSkill",
            labelKey: "monsterMonitor.tabs.monsterSkill",
            shown: editor.overlayVisibility.showMonsterSkillPanel,
          },
          {
            id: "entityDuration",
            labelKey: "monsterMonitor.tabs.entityDuration",
            shown: editor.overlayVisibility.showEntityDurationPanel,
          },
        ],
      },
    ],
  );

  /** The overlay panel each tab draws. */
  const TAB_VISIBILITY_KEYS: Record<
    MonsterMonitorTab,
    keyof MonsterOverlayVisibility
  > = {
    buff: "showMonsterBuffPanel",
    teammate: "showTeammateBuffPanel",
    teammateCd: "showTeammateCdPanel",
    hate: "showHatePanel",
    stun: "showStunPanel",
    hp: "showHpPanel",
    roster: "showRosterPanel",
    fantasy: "showFantasyPanel",
    bossDbm: "showBossDbmPanel",
    monsterSkill: "showMonsterSkillPanel",
    entityDuration: "showEntityDurationPanel",
  };
  const activeVisibilityKey = $derived(TAB_VISIBILITY_KEYS[activeTab]);

  // Deep links (e.g. from the voice bindings overview) open a given tab.
  $effect(() => {
    const requested = page.url.searchParams.get("tab");
    if (
      tabGroups.some((group) => group.tabs.some((tab) => tab.id === requested))
    ) {
      activeTab = requested as MonsterMonitorTab;
    }
  });
</script>

<div class="space-y-6">
  <SettingsCard title={t("skillMonitor.main.general.title")}>
    {#snippet actions()}
      <SharePageButton domains={["monster"]} />
    {/snippet}
    <SettingsSwitch
      label={t("monsterMonitor.autoHideInDailyScenes.label")}
      description={t("monsterMonitor.autoHideInDailyScenes.description")}
      bind:checked={SETTINGS.monsterMonitor.state.autoHideInDailyScenes}
    />
    <div class="border-border/40 space-y-2 border-t pt-3">
      <div>
        <h3 class="text-foreground text-sm font-medium">
          {t("hudTextStyle.base.title")}
        </h3>
        <p class="text-muted-foreground text-xs">
          {t("hudTextStyle.base.monsterDescription")}
        </p>
      </div>
      <div class="max-w-md">
        <OverlayTextStyleFields
          textShadowEnabled={baseTextStyle.textShadowEnabled}
          backgroundEnabled={baseTextStyle.backgroundEnabled}
          backgroundOpacity={baseTextStyle.backgroundOpacity}
          onTextShadowEnabled={(value) =>
            setBaseTextStyle({ textShadowEnabled: value })}
          onBackgroundEnabled={(value) =>
            setBaseTextStyle({ backgroundEnabled: value })}
          onBackgroundOpacity={(value) =>
            setBaseTextStyle({ backgroundOpacity: value })}
        />
      </div>
    </div>
  </SettingsCard>

  <section class="border-border/60 bg-card/40 rounded-lg border p-2">
    <MonitorTabNav groups={tabGroups} bind:value={activeTab} />
  </section>

  <PanelVisibilityRow
    domain="monster"
    shown={editor.overlayVisibility[activeVisibilityKey]}
    onchange={(shown) => editor.setOverlayVisibility(activeVisibilityKey, shown)}
  />

  {#if activeTab === "buff"}
    <TabMonsterBuff {editor} />
  {:else if activeTab === "teammate"}
    <TabTeammateBuff {editor} />
  {:else if activeTab === "hate"}
    <TabHate {editor} />
  {:else if activeTab === "stun"}
    <TabStun {editor} />
  {:else if activeTab === "hp"}
    <TabHp {editor} />
  {:else if activeTab === "fantasy"}
    <TabFantasy {editor} />
  {:else if activeTab === "bossDbm"}
    <TabBossDbm {editor} />
  {:else if activeTab === "teammateCd"}
    <TabTeammateCd />
  {:else if activeTab === "roster"}
    <TabMonsterRoster
      options={editor.rosterOptions}
      updateOptions={editor.updateRosterOptions}
      panelStyle={editor.rosterPanelStyle}
      updatePanelStyle={editor.updateRosterPanelStyle}
      blockedIds={editor.rosterBlockedIds}
      onBlock={(monsterId) =>
        editor.updateRosterBlockedIds((ids) => blockRosterMonster(ids, monsterId))}
      onUnblock={(monsterId) =>
        editor.updateRosterBlockedIds((ids) => unblockRosterMonster(ids, monsterId))}
      skillEntries={editor.rosterSkillEntries}
      onAddSkill={(skillId) =>
        editor.updateRosterSkillEntries((entries) =>
          addRosterSkillEntry(entries, skillId),
        )}
      onUpdateSkill={(skillId, patch: RosterSkillEntryPatch) =>
        editor.updateRosterSkillEntries((entries) =>
          patchRosterSkillEntry(entries, skillId, patch),
        )}
      onMoveSkill={(skillId, direction) =>
        editor.updateRosterSkillEntries((entries) =>
          moveRosterSkillEntry(entries, skillId, direction),
        )}
      onRemoveSkill={(skillId) =>
        editor.updateRosterSkillEntries((entries) =>
          removeRosterSkillEntry(entries, skillId),
        )}
    />
  {:else if activeTab === "monsterSkill"}
    <TabMonsterSkill
      monitorAll={editor.monsterMonitor.monsterSkillMonitorAll === true}
      onMonitorAllChange={(checked) =>
        updateMonsterMonitor(() => ({ monsterSkillMonitorAll: checked }))}
      entries={editor.monsterSkillEntries}
      panelStyle={editor.monsterSkillPanelStyle}
      addEntry={editor.addMonsterSkill}
      updateEntry={editor.updateMonsterSkill}
      moveEntry={editor.moveMonsterSkill}
      removeEntry={editor.removeMonsterSkill}
      updatePanelStyle={editor.updateMonsterSkillPanelStyle}
    />
  {:else if activeTab === "entityDuration"}
    <TabEntityDuration
      monitorAll={editor.monsterMonitor.entityDurationMonitorAll === true}
      onMonitorAllChange={(checked) =>
        updateMonsterMonitor(() => ({ entityDurationMonitorAll: checked }))}
      entries={editor.entityDurationEntries}
      presets={editor.entityDurationPresets}
      panelStyle={editor.entityDurationPanelStyle}
      addPreset={editor.addEntityDurationPreset}
      addEntry={editor.addEntityDurationEntry}
      updateEntry={editor.updateEntityDurationEntry}
      moveEntry={editor.moveEntityDurationEntryById}
      removeEntry={editor.removeEntityDurationEntry}
      updatePanelStyle={editor.updateEntityDurationPanelStyle}
    />
  {/if}
</div>

