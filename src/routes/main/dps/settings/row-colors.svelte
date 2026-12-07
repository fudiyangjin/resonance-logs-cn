<script lang="ts">
  import SettingsSlider from "./meter-slider.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
</script>

<SettingsCard
  title={t("dps.config.bars")}
  description={t("dps.config.shared")}
  collapsible
  open={false}
>
  <h3>{t("themes.table.playerSettings")}</h3>
  <div class="flex items-center gap-2">
    <span class="text-sm text-muted-foreground">{t("themes.table.mode")}</span>
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="px-2 py-1 text-xs rounded {SETTINGS.live.tableCustomization.state
          .rowGlowMode === 'gradient-underline'
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-popover/30'}"
        onclick={() =>
          (SETTINGS.live.tableCustomization.state.rowGlowMode =
            "gradient-underline")}
        >{t("themes.table.glow.gradientUnderline")}</button
      >
      <button
        type="button"
        class="px-2 py-1 text-xs rounded {SETTINGS.live.tableCustomization.state
          .rowGlowMode === 'gradient'
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-popover/30'}"
        onclick={() =>
          (SETTINGS.live.tableCustomization.state.rowGlowMode = "gradient")}
        >{t("themes.table.glow.gradient")}</button
      >
      <button
        type="button"
        class="px-2 py-1 text-xs rounded {SETTINGS.live.tableCustomization.state
          .rowGlowMode === 'solid'
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-popover/30'}"
        onclick={() =>
          (SETTINGS.live.tableCustomization.state.rowGlowMode = "solid")}
        >{t("themes.table.glow.solid")}</button
      >
    </div>
  </div>

  <SettingsSlider
    field="rowGlowOpacity"
    bind:value={SETTINGS.live.tableCustomization.state.rowGlowOpacity}
    min={0}
    max={1}
    step={0.01}
    label={t("themes.table.rowGlowOpacity")}
    description={t("themes.table.rowGlowOpacityDescription")}
  />

  <SettingsSlider
    field="rowBorderRadius"
    bind:value={SETTINGS.live.tableCustomization.state.rowBorderRadius}
    min={0}
    max={24}
    step={1}
    label={t("themes.table.rowBorderRadius")}
    description={t("themes.table.rowBorderRadiusDescription")}
    unit="px"
  />
  <h3>{t("themes.skillTable.settings")}</h3>
  <div class="flex items-center gap-2 mt-2">
    <span class="text-sm text-muted-foreground">{t("themes.table.mode")}</span>
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="px-2 py-1 text-xs rounded {SETTINGS.live.tableCustomization.state
          .skillRowGlowMode === 'gradient-underline'
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-popover/30'}"
        onclick={() =>
          (SETTINGS.live.tableCustomization.state.skillRowGlowMode =
            "gradient-underline")}
        >{t("themes.table.glow.gradientUnderline")}</button
      >
      <button
        type="button"
        class="px-2 py-1 text-xs rounded {SETTINGS.live.tableCustomization.state
          .skillRowGlowMode === 'gradient'
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-popover/30'}"
        onclick={() =>
          (SETTINGS.live.tableCustomization.state.skillRowGlowMode =
            "gradient")}>{t("themes.table.glow.gradient")}</button
      >
      <button
        type="button"
        class="px-2 py-1 text-xs rounded {SETTINGS.live.tableCustomization.state
          .skillRowGlowMode === 'solid'
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-popover/30'}"
        onclick={() =>
          (SETTINGS.live.tableCustomization.state.skillRowGlowMode = "solid")}
        >{t("themes.table.glow.solid")}</button
      >
    </div>
  </div>

  <SettingsSlider
    field="skillRowGlowOpacity"
    bind:value={SETTINGS.live.tableCustomization.state.skillRowGlowOpacity}
    min={0}
    max={1}
    step={0.01}
    label={t("themes.skillTable.rowGlowOpacity")}
    description={t("themes.skillTable.rowGlowOpacityDescription")}
  />

  <SettingsSlider
    field="skillRowBorderRadius"
    bind:value={SETTINGS.live.tableCustomization.state.skillRowBorderRadius}
    min={0}
    max={24}
    step={1}
    label={t("themes.skillTable.rowBorderRadius")}
    description={t("themes.skillTable.rowBorderRadiusDescription")}
    unit="px"
  />
</SettingsCard>
