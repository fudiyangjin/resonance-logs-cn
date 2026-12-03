<!--
  The HP / shield panel: which bars it draws, and its look.
-->
<script lang="ts">
  import ColorField from "$lib/components/ColorField.svelte";
  import PanelStyleSection from "$lib/components/hud/PanelStyleSection.svelte";
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import {
    ensureOverlayTextStyle,
    type ShieldDetailStyle,
  } from "$lib/settings-store";
  import { ensureShieldDetailStyle } from "$lib/skill-monitor-normalize";
  import {
    activeProfileOrDefault,
    editActiveSkillProfile,
  } from "$lib/skill-monitor-profile.svelte.js";

  const profile = $derived(activeProfileOrDefault());
  const style = $derived(ensureShieldDetailStyle(profile));
  const base = $derived(ensureOverlayTextStyle(profile.overlayTextStyle));

  const BARS: readonly {
    key: "showHpBar" | "showTotalShieldBar" | "showShieldEntries";
    label: MessageKey;
  }[] = [
    { key: "showHpBar", label: "skillMonitor.shieldDetail.showHpBar" },
    {
      key: "showTotalShieldBar",
      label: "skillMonitor.shieldDetail.showTotalShieldBar",
    },
    {
      key: "showShieldEntries",
      label: "skillMonitor.shieldDetail.showShieldEntries",
    },
  ];
  const COLORS: readonly {
    key: "hpColor" | "shieldColor" | "healShieldColor";
    label: MessageKey;
  }[] = [
    { key: "hpColor", label: "skillMonitor.shieldDetail.hpColor" },
    { key: "shieldColor", label: "skillMonitor.shieldDetail.shieldColor" },
    {
      key: "healShieldColor",
      label: "skillMonitor.shieldDetail.healShieldColor",
    },
  ];

  function setStyle(patch: Partial<ShieldDetailStyle>) {
    editActiveSkillProfile((current) => ({
      ...current,
      shieldDetailStyle: { ...ensureShieldDetailStyle(current), ...patch },
    }));
  }
</script>

<SettingsCard
  title={t("skillMonitor.shieldDetail.title")}
  description={t("skillMonitor.shieldDetail.description")}
>
  <div class="grid gap-1 md:grid-cols-2">
    {#each BARS as bar (bar.key)}
      <SettingsSwitch
        label={t(bar.label)}
        checked={style[bar.key]}
        onCheckedChange={(checked) => setStyle({ [bar.key]: checked })}
      />
    {/each}
  </div>
</SettingsCard>

<PanelStyleSection
  {style}
  {base}
  onchange={setStyle}
  fields={["fontSize", "gap"]}
  fontSizeMin={8}
  showColors={false}
>
  {#snippet extraFields()}
    <RangeField
      label={t("shieldDetail.barWidth")}
      value={style.barWidth}
      min={60}
      max={400}
      onchange={(barWidth) => setStyle({ barWidth })}
    />
  {/snippet}
  {#snippet footer()}
    <div class="grid grid-cols-1 gap-x-4 gap-y-0.5 md:grid-cols-2">
      {#each COLORS as color (color.key)}
        <ColorField
          label={t(color.label)}
          value={style[color.key]}
          onchange={(hex) => setStyle({ [color.key]: hex })}
        />
      {/each}
    </div>
  {/snippet}
</PanelStyleSection>
