<script lang="ts">
  import { page } from "$app/state";
  import { SETTINGS } from "$lib/settings-store";
  import { t } from "$lib/i18n/index.svelte";
  import { meterTables } from "$lib/meter-display-settings";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSlider from "../meter-slider.svelte";
  import MeterGeneralFields from "../meter-general-fields.svelte";
  import ColumnEditor from "../column-editor.svelte";
  import Preview from "../meter-preview.svelte";
  import {
    MAX_CURVE_H,
    MAX_LANE_H,
    MIN_CURVE_H,
    MIN_LANE_H,
  } from "$lib/components/encounter-timeline/timeline-layout";
  import {
    MAX_INSTANT_DPS_WINDOW_SEC,
    MIN_INSTANT_DPS_WINDOW_SEC,
  } from "$lib/components/encounter-timeline/timeline-data";
</script>

<SettingsCard title={t("settings.common.general")}>
  <Preview window="history" />
  <MeterGeneralFields bind:general={SETTINGS.history.general.state} />
</SettingsCard>
{#each meterTables as table}<ColumnEditor
    window="history"
    {table}
    expanded={table === "dpsPlayers" || table === "dpsSkills"}
  />{/each}
<section id="death-columns">
  <ColumnEditor
    window="history"
    table="deathReplay"
    expanded={page.url.hash === "#death-columns"}
  />
</section>
<SettingsCard title={t("settings.group.timeline")} collapsible open={false}>
  <SettingsSlider
    field="timelineLaneH"
    bind:value={SETTINGS.history.general.state.timelineLaneH}
    label={t("settings.history.timeline.laneH")}
    description={t("settings.history.timeline.laneHDescription")}
    min={MIN_LANE_H}
    max={MAX_LANE_H}
    step={2}
    unit="px"
  />
  <SettingsSlider
    field="timelineCurveH"
    bind:value={SETTINGS.history.general.state.timelineCurveH}
    label={t("settings.history.timeline.curveH")}
    description={t("settings.history.timeline.curveHDescription")}
    min={MIN_CURVE_H}
    max={MAX_CURVE_H}
    step={10}
    unit="px"
  />
  <SettingsSlider
    field="instantDpsWindowSec"
    bind:value={SETTINGS.history.general.state.instantDpsWindowSec}
    label={t("settings.history.timeline.instantWindow")}
    description={t("settings.history.timeline.instantWindowDescription")}
    min={MIN_INSTANT_DPS_WINDOW_SEC}
    max={MAX_INSTANT_DPS_WINDOW_SEC}
    step={1}
    unit="s"
  />
</SettingsCard>
