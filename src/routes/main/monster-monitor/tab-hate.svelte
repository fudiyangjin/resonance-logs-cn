<script lang="ts">
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import { SETTINGS } from "$lib/settings-store";
  import MonsterPanelStyle from "./monster-panel-style.svelte";
</script>

<SettingsCard
  title={t("monsterMonitor.hate.displayTitle")}
  description={t("monsterMonitor.hate.displayDescription")}
>
  <div class="max-w-xs">
    <RangeField
      label={t("monsterMonitor.hate.maxDisplay")}
      value={SETTINGS.monsterMonitor.state.hateListMaxDisplay ?? 5}
      min={5}
      max={20}
      unit=""
      onchange={(value) =>
        updateMonsterMonitor(() => ({ hateListMaxDisplay: value }))}
    />
  </div>
</SettingsCard>

<MonsterPanelStyle panel="hate" />
