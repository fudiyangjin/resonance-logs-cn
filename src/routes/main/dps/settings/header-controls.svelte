<script lang="ts">
  import SettingsSelect from "$lib/components/settings/settings-select.svelte";
  import SettingsSlider from "./meter-slider.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import HeaderLayoutEditor from "./header-layout-editor.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import {
    HEADER_COMPONENT_VISIBILITY_KEYS,
    HEADER_SCALE_MAX,
    HEADER_SCALE_MIN,
    hasHeaderVisibilityKey,
    type HeaderLayoutComponentId,
    type HeaderVisibilityComponentId,
  } from "$lib/live-header-layout";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  // Header: one overall size; the per-item sizes stay behind a switch.
  let showHeaderDetails = $state(false);
  // Header layout chips: hidden when their show setting is off; the button
  // group when every button is off; the dummy status only shows mid-run.
  function isHeaderComponentHidden(componentId: HeaderLayoutComponentId) {
    const header = SETTINGS.live.headerCustomization.state;
    if (hasHeaderVisibilityKey(componentId)) {
      return !header[HEADER_COMPONENT_VISIBILITY_KEYS[componentId]];
    }
    if (componentId === "controlButtons") {
      return !(
        header.showHistoryButton ||
        header.showHeaderControl ||
        header.showResetButton ||
        header.showPauseButton ||
        header.showSettingsButton ||
        header.showMinimizeButton
      );
    }
    return false;
  }

  function toggleHeaderComponent(componentId: HeaderVisibilityComponentId) {
    const header = SETTINGS.live.headerCustomization.state;
    const key = HEADER_COMPONENT_VISIBILITY_KEYS[componentId];
    header[key] = !header[key];
  }
</script>

<SettingsCard title={t("themes.liveDisplay.title")} collapsible open={false}>
  <div class="space-y-2">
    <SettingsSwitch
      bind:checked={SETTINGS.accessibility.state.clickthrough}
      label={t("themes.liveDisplay.clickthrough")}
      description={SETTINGS.accessibility.state.clickthrough
        ? t("themes.liveDisplay.clickthroughEnabled")
        : t("themes.liveDisplay.clickthroughDisabled")}
    />
  </div>
</SettingsCard>

<!-- Header Settings -->
<SettingsCard title={t("themes.header.title")} collapsible open={false}>
  <div class="space-y-4">
    <!-- Custom Header Settings -->
    <div class="space-y-4 pt-2 border-t border-border/50">
      <!-- Overall size -->
      <div class="space-y-2">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.overall")}
        </h3>
        <SettingsSlider
          field="headerScale"
          bind:value={SETTINGS.live.headerCustomization.state.headerScale}
          min={HEADER_SCALE_MIN}
          max={HEADER_SCALE_MAX}
          step={5}
          label={t("themes.header.scale")}
          description={t("themes.header.scaleDescription")}
          unit="%"
        />
        <div class="grid grid-cols-2 gap-2">
          <SettingsSlider
            field="controlButtonSize"
            bind:value={
              SETTINGS.live.headerCustomization.state.controlButtonSize
            }
            min={12}
            max={32}
            step={1}
            label={t("themes.header.buttonSize")}
            unit="px"
          />
          <SettingsSlider
            field="controlButtonPadding"
            bind:value={
              SETTINGS.live.headerCustomization.state.controlButtonPadding
            }
            min={2}
            max={16}
            step={1}
            label={t("themes.header.buttonPadding")}
            unit="px"
          />
        </div>
        <SettingsSwitch
          bind:checked={showHeaderDetails}
          label={t("themes.header.showDetails")}
          description={t("themes.header.showDetailsDescription")}
        />
      </div>

      <!-- Layout & Padding -->
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-semibold text-foreground">
            {t("themes.header.layoutPadding")}
          </h3>
        </div>
        {#if showHeaderDetails}
          <SettingsSlider
            field="windowPadding"
            bind:value={SETTINGS.live.headerCustomization.state.windowPadding}
            min={0}
            max={24}
            step={1}
            label={t("themes.header.windowPadding")}
            description={t("themes.header.windowPaddingDescription")}
            unit="px"
          />
          <SettingsSlider
            field="headerPadding"
            bind:value={SETTINGS.live.headerCustomization.state.headerPadding}
            min={0}
            max={16}
            step={1}
            label={t("themes.header.headerPadding")}
            description={t("themes.header.headerPaddingDescription")}
            unit="px"
          />
        {/if}
      </div>

      <!-- Header Layout -->
      <div class="space-y-3 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.layout")}
        </h3>
        <HeaderLayoutEditor
          bind:layout={
            SETTINGS.live.headerCustomization.state.headerCustomLayout
          }
          isHidden={isHeaderComponentHidden}
          ontogglevisible={toggleHeaderComponent}
        />
      </div>

      <!-- Timer Settings -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.timer")}
        </h3>
        <SettingsSwitch
          bind:checked={SETTINGS.live.headerCustomization.state.showTimer}
          label={t("themes.header.showTimer")}
          description={t("themes.header.showTimerDescription")}
        />
        {#if SETTINGS.live.headerCustomization.state.showTimer}
          <SettingsSwitch
            bind:checked={
              SETTINGS.live.headerCustomization.state.showActiveTimer
            }
            label={t("themes.header.showActiveTimer")}
            description={t("themes.header.showActiveTimerDescription")}
          />
          {#if showHeaderDetails}
            <SettingsSlider
              field="timerLabelFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.timerLabelFontSize
              }
              min={0}
              max={20}
              step={1}
              label={t("themes.header.labelFontSize")}
              description={t("themes.header.timerLabelFontSizeDescription")}
              unit="px"
            />
            <SettingsSlider
              field="timerFontSize"
              bind:value={SETTINGS.live.headerCustomization.state.timerFontSize}
              min={10}
              max={32}
              step={1}
              label={t("themes.header.timerFontSize")}
              description={t("themes.header.timerFontSizeDescription")}
              unit="px"
            />
          {/if}
          {#if SETTINGS.live.headerCustomization.state.showActiveTimer}
            {#if showHeaderDetails}
              <SettingsSlider
                field="activeTimerFontSize"
                bind:value={
                  SETTINGS.live.headerCustomization.state.activeTimerFontSize
                }
                min={10}
                max={32}
                step={1}
                label={t("themes.header.activeTimerFontSize")}
                description={t("themes.header.activeTimerFontSizeDescription")}
                unit="px"
              />
            {/if}
          {/if}
        {/if}
      </div>

      <!-- Scene Name -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.sceneName")}
        </h3>
        <SettingsSwitch
          bind:checked={SETTINGS.live.headerCustomization.state.showSceneName}
          label={t("themes.header.showSceneName")}
          description={t("themes.header.showSceneNameDescription")}
        />
        {#if SETTINGS.live.headerCustomization.state.showSceneName}
          {#if showHeaderDetails}
            <SettingsSlider
              field="sceneNameFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.sceneNameFontSize
              }
              min={10}
              max={24}
              step={1}
              label={t("themes.header.sceneNameFontSize")}
              description={t("themes.header.sceneNameFontSizeDescription")}
              unit="px"
            />
          {/if}
        {/if}
      </div>

      <!-- Control Buttons -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.controlButtons")}
        </h3>

        <!-- History Button -->
        <SettingsSwitch
          bind:checked={
            SETTINGS.live.headerCustomization.state.showHistoryButton
          }
          label={t("themes.header.showHistoryButton")}
          description={t("themes.header.showHistoryButtonDescription")}
        />

        <!-- Reset Button -->
        <SettingsSwitch
          bind:checked={SETTINGS.live.headerCustomization.state.showResetButton}
          label={t("themes.header.showResetButton")}
          description={t("themes.header.showResetButtonDescription")}
        />

        <!-- Pause Button -->
        <SettingsSwitch
          bind:checked={SETTINGS.live.headerCustomization.state.showPauseButton}
          label={t("themes.header.showPauseButton")}
          description={t("themes.header.showPauseButtonDescription")}
        />

        <SettingsSwitch
          bind:checked={
            SETTINGS.live.headerCustomization.state.showHeaderControl
          }
          label={t("themes.header.showHeaderControl")}
          description={t("themes.header.showHeaderControlDescription")}
        />

        <!-- Settings Button -->
        <SettingsSwitch
          bind:checked={
            SETTINGS.live.headerCustomization.state.showSettingsButton
          }
          label={t("themes.header.showSettingsButton")}
          description={t("themes.header.showSettingsButtonDescription")}
        />

        <!-- Minimize Button -->
        <SettingsSwitch
          bind:checked={
            SETTINGS.live.headerCustomization.state.showMinimizeButton
          }
          label={t("themes.header.showMinimizeButton")}
          description={t("themes.header.showMinimizeButtonDescription")}
        />
      </div>

      <!-- Total Damage -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.totalDamage")}
        </h3>
        <SettingsSwitch
          bind:checked={SETTINGS.live.headerCustomization.state.showTotalDamage}
          label={t("themes.header.showTotalDamage")}
          description={t("themes.header.showTotalDamageDescription")}
        />
        {#if SETTINGS.live.headerCustomization.state.showTotalDamage}
          {#if showHeaderDetails}
            <SettingsSlider
              field="totalDamageLabelFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.totalDamageLabelFontSize
              }
              min={8}
              max={20}
              step={1}
              label={t("themes.header.labelFontSize")}
              description={t("themes.header.totalDamageLabelDescription")}
              unit="px"
            />
            <SettingsSlider
              field="totalDamageValueFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.totalDamageValueFontSize
              }
              min={10}
              max={32}
              step={1}
              label={t("themes.header.valueFontSize")}
              description={t("themes.header.damageValueFontSizeDescription")}
              unit="px"
            />
          {/if}
        {/if}
      </div>

      <!-- Total DPS -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.totalDps")}
        </h3>
        <SettingsSwitch
          bind:checked={SETTINGS.live.headerCustomization.state.showTotalDps}
          label={t("themes.header.showTotalDps")}
          description={t("themes.header.showTotalDpsDescription")}
        />
        {#if SETTINGS.live.headerCustomization.state.showTotalDps}
          {#if showHeaderDetails}
            <SettingsSlider
              field="totalDpsLabelFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.totalDpsLabelFontSize
              }
              min={8}
              max={20}
              step={1}
              label={t("themes.header.labelFontSize")}
              description={t("themes.header.totalDpsLabelDescription")}
              unit="px"
            />
            <SettingsSlider
              field="totalDpsValueFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.totalDpsValueFontSize
              }
              min={10}
              max={32}
              step={1}
              label={t("themes.header.valueFontSize")}
              description={t("themes.header.dpsValueFontSizeDescription")}
              unit="px"
            />
          {/if}
        {/if}
      </div>

      <!-- Boss Health -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.bossHealth")}
        </h3>
        <SettingsSwitch
          bind:checked={SETTINGS.live.headerCustomization.state.showBossHealth}
          label={t("themes.header.showBossHealth")}
          description={t("themes.header.showBossHealthDescription")}
        />
        {#if SETTINGS.live.headerCustomization.state.showBossHealth}
          <SettingsSelect
            bind:selected={
              SETTINGS.live.headerCustomization.state.bossHealthLayout
            }
            label={t("themes.header.bossHealthLayout")}
            description={t("themes.header.bossHealthLayoutDescription")}
            values={[
              {
                label: t("themes.header.bossHealthLayout.vertical"),
                value: "vertical",
              },
              {
                label: t("themes.header.bossHealthLayout.horizontal"),
                value: "horizontal",
              },
            ]}
          />
          {#if showHeaderDetails}
            <SettingsSlider
              field="bossHealthLabelFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.bossHealthLabelFontSize
              }
              min={0}
              max={20}
              step={1}
              label={t("themes.header.labelFontSize")}
              description={t("themes.header.bossHealthLabelDescription")}
              unit="px"
            />
            <SettingsSlider
              field="bossHealthNameFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.bossHealthNameFontSize
              }
              min={0}
              max={24}
              step={1}
              label={t("themes.header.bossNameFontSize")}
              description={t("themes.header.bossNameFontSizeDescription")}
              unit="px"
            />
            <SettingsSlider
              field="bossHealthValueFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.bossHealthValueFontSize
              }
              min={0}
              max={24}
              step={1}
              label={t("themes.header.bossHealthValueFontSize")}
              description={t(
                "themes.header.bossHealthValueFontSizeDescription",
              )}
              unit="px"
            />
            <SettingsSlider
              field="bossHealthPercentFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state
                  .bossHealthPercentFontSize
              }
              min={0}
              max={24}
              step={1}
              label={t("themes.header.percentFontSize")}
              description={t("themes.header.percentFontSizeDescription")}
              unit="px"
            />
          {/if}
        {/if}
      </div>

      <!-- Navigation Tabs -->
      <div class="space-y-2 pt-3 border-t border-border/30">
        <h3 class="text-sm font-semibold text-foreground">
          {t("themes.header.navigationTabs")}
        </h3>
        <SettingsSwitch
          bind:checked={
            SETTINGS.live.headerCustomization.state.showNavigationTabs
          }
          label={t("themes.header.showNavigationTabs")}
          description={t("themes.header.showNavigationTabsDescription")}
        />
        {#if SETTINGS.live.headerCustomization.state.showNavigationTabs}
          <SettingsSwitch
            bind:checked={SETTINGS.live.headerCustomization.state.showDeathTab}
            label={t("themes.header.showDeathTab")}
            description={t("themes.header.showDeathTabDescription")}
          />
          {#if showHeaderDetails}
            <SettingsSlider
              field="navTabFontSize"
              bind:value={
                SETTINGS.live.headerCustomization.state.navTabFontSize
              }
              min={8}
              max={18}
              step={1}
              label={t("themes.header.tabFontSize")}
              description={t("themes.header.tabFontSizeDescription")}
              unit="px"
            />
            <SettingsSlider
              field="navTabPaddingX"
              bind:value={
                SETTINGS.live.headerCustomization.state.navTabPaddingX
              }
              min={4}
              max={24}
              step={1}
              label={t("themes.header.paddingX")}
              description={t("themes.header.paddingXDescription")}
              unit="px"
            />
            <SettingsSlider
              field="navTabPaddingY"
              bind:value={
                SETTINGS.live.headerCustomization.state.navTabPaddingY
              }
              min={2}
              max={16}
              step={1}
              label={t("themes.header.paddingY")}
              description={t("themes.header.paddingYDescription")}
              unit="px"
            />
          {/if}
        {/if}
      </div>
    </div>
  </div>
</SettingsCard>
