<script lang="ts">
  import { page } from "$app/state";
  import { SETTINGS } from "$lib/settings-store";
  import { t } from "$lib/i18n/index.svelte";
  import { meterTables } from "$lib/meter-display-settings";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import Mode from "../compact-mode.svelte";
  import Sizing from "../table-sizing.svelte";
  import Header from "../header-controls.svelte";
  import Preview from "../meter-preview.svelte";
  import ColumnEditor from "../column-editor.svelte";
  import MeterGeneralFields from "../meter-general-fields.svelte";
  const tableSettings = $derived(SETTINGS.live.tableCustomization.state);
</script>

<Mode><Preview window="live" /></Mode>
<SettingsCard title={t("settings.common.general")} collapsible open={false}
  ><MeterGeneralFields
    bind:general={SETTINGS.live.general.state}
  /></SettingsCard
>
{#each meterTables as table}
  {#if !tableSettings.compactMode || (table.endsWith("Skills") && !tableSettings.compactIncludeDetails)}
    <ColumnEditor window="live" {table} />
  {/if}
{/each}
<section id="death-columns">
  <ColumnEditor
    window="live"
    table="deathReplay"
    expanded={page.url.hash === "#death-columns"}
  />
</section>
<Sizing /><Header />
