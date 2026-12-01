<script lang="ts">
  import * as Tabs from "$lib/components/ui/tabs/index.js";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import SettingsSlider from "$lib/components/settings/settings-slider.svelte";
  import SettingsColumnLabel from "$lib/components/settings/settings-column-label.svelte";
  import {
    historyDpsPlayerColumns,
    historyDpsSkillColumns,
    historyHealPlayerColumns,
    historyHealSkillColumns,
    historyTankedPlayerColumns,
    historyTankedSkillColumns,
    deathReplayColumns,
  } from "$lib/column-data";
  import {
    DEFAULT_CURVE_H,
    DEFAULT_LANE_H,
    MAX_CURVE_H,
    MAX_LANE_H,
    MIN_CURVE_H,
    MIN_LANE_H,
  } from "$lib/components/encounter-timeline/timeline-layout";
  import {
    DEFAULT_INSTANT_DPS_WINDOW_SEC,
    MAX_INSTANT_DPS_WINDOW_SEC,
    MIN_INSTANT_DPS_WINDOW_SEC,
  } from "$lib/components/encounter-timeline/timeline-data";
  import {
    SETTINGS,
    DEFAULT_HISTORY_TANKED_STATS,
    DEFAULT_HISTORY_TANKED_SKILL_STATS,
    DEFAULT_DEATH_REPLAY_COLUMNS,
    normalizeDeathReplayColumnOrder,
  } from "$lib/settings-store";
  import { t } from "$lib/i18n/index.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import MeterGeneralFields from "./meter-general-fields.svelte";

  const SETTINGS_CATEGORY = "history";

  // The first section opens by default; the rest stay collapsed.
  let expandedSections = $state({
    general: true,
    dpsPlayers: false,
    dpsSkills: false,
    healPlayers: false,
    healSkills: false,
    tankedPlayers: false,
    tankedSkills: false,
    deathReplay: false,
  });


  const deathReplayColumnOrder = $derived(
    normalizeDeathReplayColumnOrder(
      SETTINGS.live.columnOrder.deathReplay.state.order,
    ),
  );

  $effect(() => {
    SETTINGS.history.general.state.timelineLaneH ??= DEFAULT_LANE_H;
    SETTINGS.history.general.state.timelineCurveH ??= DEFAULT_CURVE_H;
    SETTINGS.history.general.state.instantDpsWindowSec ??=
      DEFAULT_INSTANT_DPS_WINDOW_SEC;
    for (const key of Object.keys(DEFAULT_HISTORY_TANKED_STATS)) {
      const typedKey = key as keyof typeof DEFAULT_HISTORY_TANKED_STATS;
      SETTINGS.history.tanked.players.state[typedKey] ??=
        DEFAULT_HISTORY_TANKED_STATS[typedKey];
    }
    for (const key of Object.keys(DEFAULT_HISTORY_TANKED_SKILL_STATS)) {
      const typedKey = key as keyof typeof DEFAULT_HISTORY_TANKED_SKILL_STATS;
      SETTINGS.history.tanked.skillBreakdown.state[typedKey] ??=
        DEFAULT_HISTORY_TANKED_SKILL_STATS[typedKey];
    }
    for (const key of deathReplayColumnOrder) {
      const typedKey = key as keyof typeof DEFAULT_DEATH_REPLAY_COLUMNS;
      SETTINGS.live.deathReplay.state[typedKey] ??=
        DEFAULT_DEATH_REPLAY_COLUMNS[typedKey];
    }
  });
</script>

<Tabs.Content value={SETTINGS_CATEGORY}>
  <div class="space-y-3">
    <SettingsCard
      title={t("settings.common.general")}
      collapsible
      bind:open={expandedSections.general}
    >
      <div class="space-y-4">
        <MeterGeneralFields bind:general={SETTINGS.history.general.state} />
        <section class="space-y-1">
          <h3 class="text-muted-foreground px-3 text-xs font-medium">
            {t("settings.group.timeline")}
          </h3>
        <SettingsSlider
          bind:value={SETTINGS.history.general.state.timelineLaneH}
          label={t("settings.history.timeline.laneH")}
          description={t("settings.history.timeline.laneHDescription")}
          min={MIN_LANE_H}
          max={MAX_LANE_H}
          step={2}
          unit="px"
        />
        <SettingsSlider
          bind:value={SETTINGS.history.general.state.timelineCurveH}
          label={t("settings.history.timeline.curveH")}
          description={t("settings.history.timeline.curveHDescription")}
          min={MIN_CURVE_H}
          max={MAX_CURVE_H}
          step={10}
          unit="px"
        />
        <SettingsSlider
          bind:value={SETTINGS.history.general.state.instantDpsWindowSec}
          label={t("settings.history.timeline.instantWindow")}
          description={t(
            "settings.history.timeline.instantWindowDescription",
          )}
          min={MIN_INSTANT_DPS_WINDOW_SEC}
          max={MAX_INSTANT_DPS_WINDOW_SEC}
          step={1}
          unit="s"
        />
        </section>
      </div>
    </SettingsCard>

    <!-- DPS - Player Settings -->
    <SettingsCard
      title={t("settings.common.columns.dpsPlayers")}
      collapsible
      bind:open={expandedSections.dpsPlayers}
    >
      <div class="space-y-1">
        <div
          class="border-border/30 bg-muted/20 flex items-center gap-3 rounded border px-3 py-2"
        >
          <div class="min-w-0 flex-1">
            <div class="text-foreground text-sm font-medium">
              {t("settings.common.columns.first.player")}
            </div>
            <div class="text-muted-foreground mt-0.5 text-xs">
              {t("settings.common.columns.customNameHint")}
            </div>
          </div>
          <SettingsColumnLabel
            bind:value={
              SETTINGS.live.columnLabels.state.history.players.first
            }
            placeholder={t("history.detail.table.player")}
            ariaLabel={t("settings.common.columns.customNameAriaLabel", {
              column: t("history.detail.table.player"),
            })}
            resetLabel={t("settings.common.columns.resetName")}
          />
        </div>
        {#each historyDpsPlayerColumns as col (col.key)}
          <div
            class="border-border/30 bg-muted/20 flex items-center gap-3 rounded border px-2 py-1"
          >
            <div class="min-w-0 flex-1">
              <SettingsSwitch
                bind:checked={SETTINGS.history.dps.players.state[col.key]}
                label={col.label}
                description={col.description}
              />
            </div>
            <SettingsColumnLabel
              bind:value={
                SETTINGS.live.columnLabels.state.history.players.columns[
                  col.key
                ]
              }
              placeholder={col.header}
              ariaLabel={t("settings.common.columns.customNameAriaLabel", {
                column: col.label,
              })}
              resetLabel={t("settings.common.columns.resetName")}
            />
          </div>
        {/each}
      </div>
    </SettingsCard>

    <!-- DPS - Skill Breakdown Settings -->
    <SettingsCard
      title={t("settings.common.columns.dpsSkills")}
      collapsible
      bind:open={expandedSections.dpsSkills}
    >
      <div class="space-y-1">
        <div
          class="border-border/30 bg-muted/20 flex items-center gap-3 rounded border px-3 py-2"
        >
          <div class="min-w-0 flex-1">
            <div class="text-foreground text-sm font-medium">
              {t("settings.common.columns.first.skill")}
            </div>
            <div class="text-muted-foreground mt-0.5 text-xs">
              {t("settings.common.columns.customNameHint")}
            </div>
          </div>
          <SettingsColumnLabel
            bind:value={SETTINGS.live.columnLabels.state.history.skills.first}
            placeholder={t("history.detail.table.skill")}
            ariaLabel={t("settings.common.columns.customNameAriaLabel", {
              column: t("history.detail.table.skill"),
            })}
            resetLabel={t("settings.common.columns.resetName")}
          />
        </div>
        {#each historyDpsSkillColumns as col (col.key)}
          <div
            class="border-border/30 bg-muted/20 flex items-center gap-3 rounded border px-2 py-1"
          >
            <div class="min-w-0 flex-1">
              <SettingsSwitch
                bind:checked={
                  SETTINGS.history.dps.skillBreakdown.state[col.key]
                }
                label={col.label}
                description={col.description}
              />
            </div>
            <SettingsColumnLabel
              bind:value={
                SETTINGS.live.columnLabels.state.history.skills.columns[
                  col.key
                ]
              }
              placeholder={col.header}
              ariaLabel={t("settings.common.columns.customNameAriaLabel", {
                column: col.label,
              })}
              resetLabel={t("settings.common.columns.resetName")}
            />
          </div>
        {/each}
      </div>
    </SettingsCard>

    <!-- Heal - Player Settings -->
    <SettingsCard
      title={t("settings.common.columns.healPlayers")}
      collapsible
      bind:open={expandedSections.healPlayers}
    >
      <div class="space-y-1">
        {#each historyHealPlayerColumns as col (col.key)}
          <SettingsSwitch
            bind:checked={SETTINGS.history.heal.players.state[col.key]}
            label={col.label}
            description={col.description}
          />
        {/each}
      </div>
    </SettingsCard>

    <!-- Heal - Skill Breakdown Settings -->
    <SettingsCard
      title={t("settings.common.columns.healSkills")}
      collapsible
      bind:open={expandedSections.healSkills}
    >
      <div class="space-y-1">
        {#each historyHealSkillColumns as col (col.key)}
          <SettingsSwitch
            bind:checked={SETTINGS.history.heal.skillBreakdown.state[col.key]}
            label={col.label}
            description={col.description}
          />
        {/each}
      </div>
    </SettingsCard>

    <!-- Tanked - Player Settings -->
    <SettingsCard
      title={t("settings.common.columns.tankedPlayers")}
      collapsible
      bind:open={expandedSections.tankedPlayers}
    >
      <div class="space-y-1">
        {#each historyTankedPlayerColumns as col (col.key)}
          {@const key = col.key as keyof typeof DEFAULT_HISTORY_TANKED_STATS}
          <SettingsSwitch
            bind:checked={SETTINGS.history.tanked.players.state[key]}
            label={col.label}
            description={col.description}
          />
        {/each}
      </div>
    </SettingsCard>

    <!-- Tanked - Skill Breakdown Settings -->
    <SettingsCard
      title={t("settings.common.columns.tankedSkills")}
      collapsible
      bind:open={expandedSections.tankedSkills}
    >
      <div class="space-y-1">
        {#each historyTankedSkillColumns as col (col.key)}
          {@const key =
            col.key as keyof typeof DEFAULT_HISTORY_TANKED_SKILL_STATS}
          <SettingsSwitch
            bind:checked={SETTINGS.history.tanked.skillBreakdown.state[key]}
            label={col.label}
            description={col.description}
          />
        {/each}
      </div>
    </SettingsCard>

    <!-- Death Replay Columns (shared with live) -->
    <SettingsCard
      title={t("settings.common.columns.deathReplay")}
      collapsible
      bind:open={expandedSections.deathReplay}
    >
      <div class="space-y-1">
        <p class="text-muted-foreground mb-2 text-xs">
          {t("settings.common.columns.orderHint")}
        </p>
        <p class="text-muted-foreground mb-2 text-xs">
          {t("settings.common.columns.deathReplaySharedHint")}
        </p>
        {#each deathReplayColumnOrder as colKey, idx (colKey)}
          {@const col = deathReplayColumns.find((c) => c.key === colKey)}
          {#if col}
            {@const key =
              col.key as keyof typeof DEFAULT_DEATH_REPLAY_COLUMNS}
            <div
              class="bg-muted/20 border-border/30 flex items-center gap-2 rounded border px-2 py-1"
            >
              <div class="flex flex-col">
                <button
                  type="button"
                  class="hover:bg-muted/50 rounded px-1 text-xs disabled:opacity-30"
                  disabled={idx === 0}
                  onclick={() => {
                    const arr = [...deathReplayColumnOrder];
                    const prev = arr[idx - 1];
                    const curr = arr[idx];
                    if (prev !== undefined && curr !== undefined) {
                      arr.splice(idx - 1, 2, curr, prev);
                      SETTINGS.live.columnOrder.deathReplay.state.order = arr;
                    }
                  }}>▲</button
                >
                <button
                  type="button"
                  class="hover:bg-muted/50 rounded px-1 text-xs disabled:opacity-30"
                  disabled={idx === deathReplayColumnOrder.length - 1}
                  onclick={() => {
                    const arr = [...deathReplayColumnOrder];
                    const curr = arr[idx];
                    const next = arr[idx + 1];
                    if (curr !== undefined && next !== undefined) {
                      arr.splice(idx, 2, next, curr);
                      SETTINGS.live.columnOrder.deathReplay.state.order = arr;
                    }
                  }}>▼</button
                >
              </div>
              <SettingsSwitch
                bind:checked={SETTINGS.live.deathReplay.state[key]}
                label={col.label}
                description={col.description}
              />
            </div>
          {/if}
        {/each}
      </div>
    </SettingsCard>
  </div>
</Tabs.Content>
