<script lang="ts">
  import SettingsSlider from "./meter-slider.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import SettingsColor from "$lib/components/settings/settings-color.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
</script>

<SettingsCard title={t("themes.table.playerSettings")} collapsible open={false}>
  <div class="space-y-3">
    <p class="text-xs text-muted-foreground">
      {t("themes.table.playerSettingsDescription")}
    </p>
    <div class="mt-2 space-y-2">
      <h4 class="text-sm font-medium text-foreground">
        {t("themes.table.playerRows")}
      </h4>
      <SettingsSlider
        field="playerRowHeight"
        bind:value={SETTINGS.live.tableCustomization.state.playerRowHeight}
        min={0}
        max={100}
        step={1}
        label={t("themes.table.rowHeight")}
        description={t("themes.table.playerRowHeightDescription")}
        unit="px"
      />
      <SettingsSlider
        field="playerFontSize"
        bind:value={SETTINGS.live.tableCustomization.state.playerFontSize}
        min={0}
        max={100}
        step={1}
        label={t("themes.table.fontSize")}
        description={t("themes.table.playerFontSizeDescription")}
        unit="px"
      />
      <SettingsSlider
        field="playerIconSize"
        bind:value={SETTINGS.live.tableCustomization.state.playerIconSize}
        min={0}
        max={100}
        step={1}
        label={t("themes.table.iconSize")}
        description={t("themes.table.iconSizeDescription")}
        unit="px"
      />
    </div>
    <!-- Table Header & Number Styling -->
    <div class="space-y-4 pt-4 border-t border-border/30">
      <!-- Table Header Customization -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.table.headerSettings")}
        </h3>
        <SettingsSwitch
          bind:checked={SETTINGS.live.tableCustomization.state.showTableHeader}
          label={t("themes.table.showHeader")}
          description={t("themes.table.showHeaderDescription")}
        />
        {#if SETTINGS.live.tableCustomization.state.showTableHeader}
          <SettingsSlider
            field="tableHeaderHeight"
            bind:value={
              SETTINGS.live.tableCustomization.state.tableHeaderHeight
            }
            min={0}
            max={100}
            step={1}
            label={t("themes.table.headerHeight")}
            description={t("themes.table.headerHeightDescription")}
            unit="px"
          />
          <SettingsSlider
            field="tableHeaderFontSize"
            bind:value={
              SETTINGS.live.tableCustomization.state.tableHeaderFontSize
            }
            min={0}
            max={100}
            step={1}
            label={t("themes.table.headerFontSize")}
            description={t("themes.table.headerFontSizeDescription")}
            unit="px"
          />
          <SettingsColor
            bind:value={
              SETTINGS.live.tableCustomization.state.tableHeaderTextColor
            }
            label={t("themes.table.headerTextColor")}
            description={t("themes.table.headerTextColorDescription")}
          />
        {/if}
      </div>

      <!-- Abbreviated Numbers -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.table.abbreviatedNumbers")}
        </h3>
        <SettingsSlider
          field="abbreviatedFontSize"
          bind:value={
            SETTINGS.live.tableCustomization.state.abbreviatedFontSize
          }
          min={0}
          max={100}
          step={1}
          label={t("themes.table.suffixFontSize")}
          description={t("themes.table.suffixFontSizeDescription")}
          unit="px"
        />
      </div>
    </div>
  </div>
</SettingsCard>
<!-- Skill Table Settings -->
<SettingsCard title={t("themes.skillTable.settings")} collapsible open={false}>
  <div class="space-y-4">
    <p class="text-xs text-muted-foreground">
      {t("themes.skillTable.description")}
    </p>

    <div class="space-y-2 pt-3 border-t border-border/30">
      <h3 class="text-sm font-semibold text-foreground">
        {t("themes.skillTable.rows")}
      </h3>
      <SettingsSlider
        field="skillRowHeight"
        bind:value={SETTINGS.live.tableCustomization.state.skillRowHeight}
        min={0}
        max={100}
        step={1}
        label={t("themes.skillTable.rowHeight")}
        description={t("themes.skillTable.rowHeightDescription")}
        unit="px"
      />
      <SettingsSlider
        field="skillFontSize"
        bind:value={SETTINGS.live.tableCustomization.state.skillFontSize}
        min={0}
        max={100}
        step={1}
        label={t("themes.skillTable.fontSize")}
        description={t("themes.skillTable.fontSizeDescription")}
        unit="px"
      />
      <SettingsSlider
        field="skillIconSize"
        bind:value={SETTINGS.live.tableCustomization.state.skillIconSize}
        min={0}
        max={100}
        step={1}
        label={t("themes.skillTable.iconSize")}
        description={t("themes.skillTable.iconSizeDescription")}
        unit="px"
      />
    </div>

    <div class="space-y-2 pt-3 border-t border-border/30">
      <h3 class="text-sm font-semibold text-foreground">
        {t("themes.skillTable.header")}
      </h3>
      <SettingsSwitch
        bind:checked={SETTINGS.live.tableCustomization.state.skillShowHeader}
        label={t("themes.skillTable.showHeader")}
        description={t("themes.skillTable.showHeaderDescription")}
      />
      {#if SETTINGS.live.tableCustomization.state.skillShowHeader}
        <SettingsSlider
          field="skillHeaderHeight"
          bind:value={SETTINGS.live.tableCustomization.state.skillHeaderHeight}
          min={0}
          max={100}
          step={1}
          label={t("themes.skillTable.headerHeight")}
          description={t("themes.skillTable.headerHeightDescription")}
          unit="px"
        />
        <SettingsSlider
          field="skillHeaderFontSize"
          bind:value={
            SETTINGS.live.tableCustomization.state.skillHeaderFontSize
          }
          min={0}
          max={100}
          step={1}
          label={t("themes.skillTable.headerFontSize")}
          description={t("themes.skillTable.headerFontSizeDescription")}
          unit="px"
        />
        <SettingsColor
          bind:value={
            SETTINGS.live.tableCustomization.state.skillHeaderTextColor
          }
          label={t("themes.skillTable.headerTextColor")}
          description={t("themes.skillTable.headerTextColorDescription")}
        />
      {/if}
    </div>

    <div class="space-y-2 pt-3 border-t border-border/30">
      <h3 class="text-sm font-semibold text-foreground">
        {t("themes.skillTable.abbreviatedNumbers")}
      </h3>
      <SettingsSlider
        field="skillAbbreviatedFontSize"
        bind:value={
          SETTINGS.live.tableCustomization.state.skillAbbreviatedFontSize
        }
        min={0}
        max={100}
        step={1}
        label={t("themes.skillTable.suffixFontSize")}
        description={t("themes.skillTable.suffixFontSizeDescription")}
        unit="px"
      />
    </div>
  </div>
</SettingsCard>
