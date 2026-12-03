<script lang="ts">
  import BuffSettingsHub, {
    type BuffSettingsRow,
  } from "$lib/components/buff-settings/BuffSettingsHub.svelte";
  import { monsterBuffUsages, type MonsterBuffUsage } from "$lib/buff-usages";
  import { monsterBuffSettings } from "$lib/buff-settings.svelte";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import { unique } from "$lib/list-ops";
  import {
    SETTINGS,
    ensureBuffAlerts,
    ensureBuffVoiceConfigs,
  } from "$lib/settings-store";

  const monster = $derived(SETTINGS.monsterMonitor.state);

  const USAGE_LABELS: Record<MonsterBuffUsage, MessageKey> = {
    self: "buffSettings.usage.self",
    global: "buffSettings.usage.global",
    teammate: "buffSettings.usage.teammate",
    pinned: "buffSettings.usage.pinned",
  };

  /** Listed buffs, then those that only carry a rule or binding (any of
   * mine while "all buffs I apply" is on). */
  const rows = $derived.by((): BuffSettingsRow[] => {
    const usages = monsterBuffUsages(monster);
    const ids = unique([
      ...usages.keys(),
      ...Object.keys(ensureBuffAlerts(monster.buffAlerts)).map(Number),
      ...Object.keys(
        ensureBuffVoiceConfigs(monster.monsterBuffVoiceConfigs),
      ).map(Number),
    ]);
    return ids.map((buffId) => ({
      buffId,
      usages: (usages.get(buffId) ?? []).map((usage) => ({
        label: t(USAGE_LABELS[usage]),
      })),
    }));
  });
</script>

<BuffSettingsHub
  page={monsterBuffSettings}
  title={t("buffSettings.title")}
  description={t("buffSettings.monsterDescription")}
  {rows}
  note={monster.selfAppliedMonitorAll
    ? t("buffSettings.monsterAllSelf")
    : undefined}
/>
