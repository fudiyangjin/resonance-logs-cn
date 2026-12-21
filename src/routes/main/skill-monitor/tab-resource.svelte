<!--
  Resource bar tab: which of the class's resource sections are drawn, and
  the bar's number style. Reads and writes the active profile directly.
-->
<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import type { ResourceTextStyle } from "$lib/settings-store";
  import ColorField from "$lib/components/ColorField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import {
    ensureResourceSections,
    setResourceSectionVisible,
  } from "$lib/resource-sections";
  import { ensureResourceTextStyle } from "$lib/skill-monitor-normalize";
  import {
    activeProfileOrDefault,
    updateActiveProfile,
  } from "$lib/skill-monitor-profile.svelte.js";
  import ClassContextLink from "./class-context-link.svelte";

  const profile = $derived(activeProfileOrDefault());
  const sections = $derived(ensureResourceSections(profile));
  const textStyle = $derived(ensureResourceTextStyle(profile));

  function update(updater: Parameters<typeof updateActiveProfile>[0]) {
    updateActiveProfile(updater, { createDefaultIfEmpty: true });
  }

  function setSectionVisible(key: string, visible: boolean) {
    update((current) => setResourceSectionVisible(current, key, visible));
  }

  function setTextStyle(patch: Partial<ResourceTextStyle>) {
    update((current) => ({
      ...current,
      resourceTextStyle: ensureResourceTextStyle({
        resourceTextStyle: { ...ensureResourceTextStyle(current), ...patch },
      }),
    }));
  }
</script>

<div class="space-y-3">
  <ClassContextLink classKey={profile.selectedClass} resource />

  {#if sections.length > 0}
    <SettingsCard
      title={t("skillMonitor.overlay.resourceSections")}
      description={t("skillMonitor.overlay.resourceSectionsHelp")}
    >
      <div class="grid gap-1 md:grid-cols-2">
        {#each sections as section (section.key)}
          <SettingsSwitch
            checked={section.layout.visible}
            onCheckedChange={(visible) =>
              setSectionVisible(section.key, visible)}
            label={section.label}
          />
        {/each}
      </div>
    </SettingsCard>
  {/if}

  <SettingsCard
    title={t("skillMonitor.overlay.resourceTextStyle")}
    description={t("skillMonitor.overlay.resourceTextStyleHelp")}
  >
    <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
      <RangeField
        label={t("panelStyle.fontSize")}
        value={textStyle.fontSize}
        min={10}
        max={36}
        onchange={(fontSize) => setTextStyle({ fontSize })}
      />
      <ColorField
        label={t("skillMonitor.style.valueColor")}
        value={textStyle.color}
        onchange={(color) => setTextStyle({ color })}
      />
    </div>
  </SettingsCard>
</div>
