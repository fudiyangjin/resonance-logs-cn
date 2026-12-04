<script lang="ts">
  import type { BuffUsageLabel } from "$lib/components/buff-settings/BuffSettingsEntry.svelte";
  import BuffSettingsHub, {
    type BuffSettingsRow,
  } from "$lib/components/buff-settings/BuffSettingsHub.svelte";
  import { skillBuffSettings } from "$lib/buff-settings.svelte";
  import {
    getBuffCategoryLabel,
    normalizeBuffCategoryKeys,
  } from "$lib/config/buff-name-table";
  import { t } from "$lib/i18n/index.svelte";
  import { unique } from "$lib/list-ops";
  import {
    ensureBuffAlerts,
    ensureBuffVoiceConfigs,
  } from "$lib/settings-store";
  import { skillBuffUsages, type BuffUsage } from "$lib/buff-usages";
  import { activeProfileOrDefault } from "$lib/skill-monitor-profile.svelte.js";

  const profile = $derived(activeProfileOrDefault());

  function usageLabel(usage: BuffUsage): BuffUsageLabel {
    switch (usage.kind) {
      case "icon":
        return { label: t("buffSettings.usage.icon"), muted: !usage.active };
      case "group":
        return {
          label: t("buffSettings.usage.group", {
            name:
              usage.name.trim() ||
              t("skillMonitor.defaults.buffGroupName", {
                index: usage.index + 1,
              }),
          }),
          muted: !usage.active,
        };
      case "panel":
        return {
          label: t("buffSettings.usage.panel", {
            name:
              usage.name.trim() ||
              t("skillMonitor.defaults.customPanelGroupName", {
                index: usage.index + 1,
              }),
          }),
        };
      case "coverage":
        return { label: t("buffSettings.usage.coverage") };
      case "resource":
        return { label: t("buffSettings.usage.resource") };
      case "pinned":
        return { label: t("buffSettings.usage.pinned") };
    }
  }

  /** Buffs listed anywhere, then those that only carry a rule or binding
   * (members of a monitored category). */
  const rows = $derived.by((): BuffSettingsRow[] => {
    const usages = skillBuffUsages(profile);
    const ids = unique([
      ...usages.keys(),
      ...Object.keys(ensureBuffAlerts(profile.buffAlerts)).map(Number),
      ...Object.keys(ensureBuffVoiceConfigs(profile.buffVoiceConfigs)).map(
        Number,
      ),
    ]);
    return ids.map((buffId) => ({
      buffId,
      usages: (usages.get(buffId) ?? []).map(usageLabel),
    }));
  });

  const categoryNote = $derived.by(() => {
    const categories = normalizeBuffCategoryKeys(
      profile.monitoredBuffCategories,
    );
    return categories.length === 0
      ? undefined
      : t("buffSettings.categories", {
          names: categories.map(getBuffCategoryLabel).join("、"),
        });
  });
</script>

<BuffSettingsHub
  page={skillBuffSettings}
  title={t("buffSettings.title")}
  description={t("buffSettings.description")}
  {rows}
  note={categoryNote}
  composites
/>
