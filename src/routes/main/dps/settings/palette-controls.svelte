<script lang="ts">
  import SettingsColorAlpha from "$lib/components/settings/settings-color-alpha.svelte";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import {
    SETTINGS,
    DEFAULT_CLASS_COLORS,
    DEFAULT_CLASS_SPEC_COLORS,
    CLASS_SPEC_NAMES,
    DEFAULT_CUSTOM_THEME_COLORS,
    CUSTOM_THEME_COLOR_LABELS,
    type CustomThemeColors,
  } from "$lib/settings-store";
  import { CLASS_NAMES, getClassColorRaw } from "$lib/utils.svelte";
  import ColorField from "$lib/components/ColorField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  const LOADOUT_IRRELEVANT_COLOR_KEYS = new Set<keyof CustomThemeColors>([
    "backgroundMain",
  ]);
  const colorMode = $derived(
    SETTINGS.live.appearance.state.useClassSpecColors ? "spec" : "class",
  );

  function setColorMode(mode: "class" | "spec") {
    SETTINGS.live.appearance.state.useClassSpecColors = mode === "spec";
  }

  // Group custom theme colors by category
  const colorCategories = $derived.by(() => {
    const categories: Record<
      string,
      Array<keyof typeof DEFAULT_CUSTOM_THEME_COLORS>
    > = {};
    for (const [key, info] of Object.entries(CUSTOM_THEME_COLOR_LABELS)) {
      if (LOADOUT_IRRELEVANT_COLOR_KEYS.has(key as keyof CustomThemeColors))
        continue;
      if (!categories[info.category]) {
        categories[info.category] = [];
      }
      categories[info.category]!.push(
        key as keyof typeof DEFAULT_CUSTOM_THEME_COLORS,
      );
    }
    return categories;
  });

  // Category order for display
  const categoryOrder = [
    "Base",
    "Surfaces",
    "Tooltip",
    "Accents",
    "Tables",
    "Utility",
  ];

  function colorCategoryLabel(category: string) {
    return t(`themes.colors.category.${category}` as MessageKey);
  }

  function customThemeColorLabel(
    colorKey: keyof typeof DEFAULT_CUSTOM_THEME_COLORS,
  ) {
    return t(`themes.colors.${colorKey}.label` as MessageKey);
  }

  function customThemeColorDescription(
    colorKey: keyof typeof DEFAULT_CUSTOM_THEME_COLORS,
  ) {
    return t(`themes.colors.${colorKey}.description` as MessageKey);
  }

  function updateClassColor(className: string, color: string) {
    SETTINGS.live.appearance.state.classColors = {
      ...SETTINGS.live.appearance.state.classColors,
      [className]: color,
    };
  }

  function updateClassSpecColor(specName: string, color: string) {
    SETTINGS.live.appearance.state.classSpecColors = {
      ...SETTINGS.live.appearance.state.classSpecColors,
      [specName]: color,
    };
  }

  function resetClassColors() {
    SETTINGS.live.appearance.state.classColors = { ...DEFAULT_CLASS_COLORS };
  }

  function resetClassSpecColors() {
    SETTINGS.live.appearance.state.classSpecColors = {
      ...DEFAULT_CLASS_SPEC_COLORS,
    };
  }

  function updateCustomThemeColor(
    key: keyof typeof DEFAULT_CUSTOM_THEME_COLORS,
    value: string,
  ) {
    SETTINGS.live.appearance.state.themeColors = {
      ...SETTINGS.live.appearance.state.themeColors,
      [key]: value,
    };
  }

  function resetCustomThemeColors() {
    SETTINGS.live.appearance.state.themeColors = {
      ...DEFAULT_CUSTOM_THEME_COLORS,
    };
  }
</script>

<SettingsCard title={t("themes.section.colorThemes")} collapsible open={false}>
  <div class="space-y-3">
    <div class="mt-3 pt-3 border-t border-border/50">
      <div class="flex items-center justify-between mb-3">
        <div>
          <h3 class="text-sm font-semibold text-foreground">
            {t("themes.section.customColorTheme")}
          </h3>
          <p class="text-xs text-muted-foreground mt-0.5">
            {t("themes.section.customColorThemeDescription")}
          </p>
        </div>
        <button
          onclick={resetCustomThemeColors}
          class="px-3 py-1.5 text-xs font-medium rounded-md bg-muted hover:bg-muted/80 text-muted-foreground transition-colors"
          >{t("themes.action.reset")}</button
        >
      </div>

      {#each categoryOrder as category}
        {#if colorCategories[category]}
          <div class="mb-4">
            <h4
              class="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 px-1"
            >
              {colorCategoryLabel(category)}
            </h4>
            <div class="space-y-1">
              {#each colorCategories[category] ?? [] as colorKey}
                {@const colorInfo = CUSTOM_THEME_COLOR_LABELS[colorKey]}
                {#if colorInfo}
                  <SettingsColorAlpha
                    label={customThemeColorLabel(colorKey)}
                    description={customThemeColorDescription(colorKey)}
                    value={SETTINGS.live.appearance.state.themeColors?.[
                      colorKey
                    ] ??
                      DEFAULT_CUSTOM_THEME_COLORS[colorKey] ??
                      "rgba(128, 128, 128, 1)"}
                    oninput={(value: string) =>
                      updateCustomThemeColor(colorKey, value)}
                  />
                {/if}
              {/each}
            </div>
          </div>
        {/if}
      {/each}
    </div>
  </div>
</SettingsCard>

<!-- Class & Spec Colors Section -->
<SettingsCard
  title={t("themes.section.classSpecColors")}
  description={t("dps.config.shared")}
  collapsible
  open={false}
>
  <div class="space-y-3">
    <p class="text-xs text-muted-foreground">
      {t("themes.classSpec.description")}
    </p>

    <!-- Tab buttons for Class/Spec -->
    <div
      class="flex items-center border border-border rounded-lg overflow-hidden bg-popover/30 w-fit"
    >
      <button
        type="button"
        class="px-4 py-2 text-sm font-medium transition-colors {colorMode ===
        'class'
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:text-foreground hover:bg-popover/60'}"
        onclick={() => setColorMode("class")}
      >
        {t("themes.classSpec.classColors")}
      </button>
      <button
        type="button"
        class="px-4 py-2 text-sm font-medium transition-colors border-l border-border {colorMode ===
        'spec'
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:text-foreground hover:bg-popover/60'}"
        onclick={() => setColorMode("spec")}
      >
        {t("themes.classSpec.specColors")}
      </button>
    </div>

    {#if colorMode === "class"}
      <div class="flex items-center justify-between">
        <p class="text-xs text-muted-foreground">
          {t("themes.classSpec.classDescription")}
        </p>
        <button
          onclick={resetClassColors}
          class="px-3 py-1.5 text-xs font-medium rounded-md bg-muted hover:bg-muted/80 text-muted-foreground transition-colors"
          >{t("themes.action.reset")}</button
        >
      </div>
      <div class="grid grid-cols-2 gap-2 mt-2">
        {#each CLASS_NAMES as className}
          <div
            class="flex items-center gap-3 py-2 px-3 rounded-md hover:bg-popover/50 transition-colors"
          >
            <ColorField
              value={getClassColorRaw(className)}
              ariaLabel={className}
              onchange={(hex) => updateClassColor(className, hex)}
            />
            <span class="text-sm font-medium text-foreground">{className}</span>
          </div>
        {/each}
      </div>
    {:else}
      <div class="flex items-center justify-between">
        <p class="text-xs text-muted-foreground">
          {t("themes.classSpec.specDescription")}
        </p>
        <button
          onclick={resetClassSpecColors}
          class="px-3 py-1.5 text-xs font-medium rounded-md bg-muted hover:bg-muted/80 text-muted-foreground transition-colors"
          >{t("themes.action.reset")}</button
        >
      </div>
      <div class="grid grid-cols-2 gap-2 mt-2">
        {#each CLASS_SPEC_NAMES as specName}
          <div
            class="flex items-center gap-3 py-2 px-3 rounded-md hover:bg-popover/50 transition-colors"
          >
            <ColorField
              value={getClassColorRaw("", specName)}
              ariaLabel={specName}
              onchange={(hex) => updateClassSpecColor(specName, hex)}
            />
            <span class="text-sm font-medium text-foreground">{specName}</span>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</SettingsCard>
