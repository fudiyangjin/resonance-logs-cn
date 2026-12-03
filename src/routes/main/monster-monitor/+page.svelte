<script lang="ts">
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import MonitorTabNav, {
    type MonitorTabGroup,
  } from "$lib/components/monitor-tab-nav.svelte";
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
  import TabBuffSettings from "./tab-buff-settings.svelte";
  import { untrack } from "svelte";
  import { page } from "$app/state";
  import { t } from "$lib/i18n/index.svelte";
  import {
    SETTINGS,
    createDefaultMonsterOverlayVisibility,
    ensureOverlayTextStyle,
    type MonsterOverlayVisibility,
    type OverlayTextStyle,
  } from "$lib/settings-store";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";

  const visibility = $derived<MonsterOverlayVisibility>({
    ...createDefaultMonsterOverlayVisibility(),
    ...SETTINGS.monsterMonitor.state.overlayVisibility,
  });

  function setVisibility(key: keyof MonsterOverlayVisibility, shown: boolean) {
    updateMonsterMonitor((state) => ({
      overlayVisibility: {
        ...createDefaultMonsterOverlayVisibility(),
        ...state.overlayVisibility,
        [key]: shown,
      },
    }));
  }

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
    | "entityDuration"
    | "buffSettings";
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
            shown: visibility.showMonsterBuffPanel,
          },
          {
            id: "hate",
            labelKey: "monsterMonitor.tabs.hate",
            shown: visibility.showHatePanel,
          },
          {
            id: "stun",
            labelKey: "monsterMonitor.tabs.stun",
            shown: visibility.showStunPanel,
          },
          {
            id: "hp",
            labelKey: "monsterMonitor.tabs.hp",
            shown: visibility.showHpPanel,
          },
          {
            id: "roster",
            labelKey: "monsterMonitor.tabs.roster",
            shown: visibility.showRosterPanel,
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
            shown: visibility.showTeammateBuffPanel,
          },
          {
            id: "teammateCd",
            labelKey: "monsterMonitor.tabs.teammateCd",
            shown: visibility.showTeammateCdPanel,
          },
          {
            id: "fantasy",
            labelKey: "monsterMonitor.tabs.fantasy",
            shown: visibility.showFantasyPanel,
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
            shown: visibility.showBossDbmPanel,
          },
          {
            id: "monsterSkill",
            labelKey: "monsterMonitor.tabs.monsterSkill",
            shown: visibility.showMonsterSkillPanel,
          },
          {
            id: "entityDuration",
            labelKey: "monsterMonitor.tabs.entityDuration",
            shown: visibility.showEntityDurationPanel,
          },
        ],
      },
      {
        id: "settings",
        labelKey: "buffSettings.tabGroup",
        tabs: [{ id: "buffSettings", labelKey: "buffSettings.tab" }],
      },
    ],
  );

  /** The overlay panel each tab draws; the buff settings tab draws none. */
  const TAB_VISIBILITY_KEYS: Partial<
    Record<MonsterMonitorTab, keyof MonsterOverlayVisibility>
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
  /** Tabs whose voice does not depend on the panel being shown. */
  const VOICED_TABS: ReadonlySet<MonsterMonitorTab> = new Set([
    "roster",
    "bossDbm",
    "monsterSkill",
    "entityDuration",
  ]);

  // Deep links (e.g. from the voice bindings overview) open a given tab.
  // Only the URL is tracked: toggling a panel's visibility must not switch
  // tabs.
  $effect(() => {
    const requested = page.url.searchParams.get("tab");
    const known = untrack(() =>
      tabGroups.some((group) => group.tabs.some((tab) => tab.id === requested)),
    );
    if (known) activeTab = requested as MonsterMonitorTab;
  });
</script>

<div class="space-y-6">
  <SettingsCard title={t("skillMonitor.main.general.title")}>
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

  {#if activeVisibilityKey}
    <PanelVisibilityRow
      domain="monster"
      shown={visibility[activeVisibilityKey]}
      onchange={(shown) =>
        setVisibility(activeVisibilityKey, shown)}
      hint={VOICED_TABS.has(activeTab)
        ? t("hudPanel.showOnOverlayVoiceHint")
        : undefined}
    />
  {/if}

  {#if activeTab === "buff"}
    <TabMonsterBuff />
  {:else if activeTab === "teammate"}
    <TabTeammateBuff />
  {:else if activeTab === "hate"}
    <TabHate />
  {:else if activeTab === "stun"}
    <TabStun />
  {:else if activeTab === "hp"}
    <TabHp />
  {:else if activeTab === "fantasy"}
    <TabFantasy />
  {:else if activeTab === "bossDbm"}
    <TabBossDbm />
  {:else if activeTab === "teammateCd"}
    <TabTeammateCd />
  {:else if activeTab === "roster"}
    <TabMonsterRoster />
  {:else if activeTab === "monsterSkill"}
    <TabMonsterSkill />
  {:else if activeTab === "entityDuration"}
    <TabEntityDuration />
  {:else if activeTab === "buffSettings"}
    <TabBuffSettings />
  {/if}
</div>

