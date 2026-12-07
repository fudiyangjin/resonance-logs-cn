<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import { COLOR_PRESETS } from "$lib/theme-color-presets";
  import * as Tabs from "$lib/components/ui/tabs";
  import { Button } from "$lib/components/ui/button";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import Check from "virtual:icons/lucide/check";
  import Preview from "./meter-preview.svelte";
  import Palette from "./palette-controls.svelte";
  import Bars from "./row-colors.svelte";
  import { activeLoadout } from "$lib/loadouts.svelte.js";
  import {
    applyReferenceStyleToActiveLiveProfile,
    recommendedMeterStyle,
  } from "$lib/live-meter-profile.svelte.js";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import {
    SIZE_PRESETS,
    applyColorPreset,
    applySizePreset,
  } from "$lib/meter-presets";
  const reference = $derived(
    recommendedMeterStyle(SETTINGS.live.tableCustomization.state.compactDpsKey),
  );
  function matches<T extends object>(values: T, preset: Partial<T>) {
    return (Object.keys(preset) as (keyof T)[]).every(
      (key) => values[key] === preset[key],
    );
  }
  const activeColor = $derived(
    Object.values(COLOR_PRESETS).find(
      (preset) =>
        preset.vars &&
        matches(SETTINGS.live.appearance.state.themeColors, preset.vars),
    ),
  );
  const activeSize = $derived(
    Object.values(SIZE_PRESETS).find(
      (preset) =>
        matches(SETTINGS.live.tableCustomization.state, preset.table) &&
        matches(SETTINGS.live.headerCustomization.state, preset.header),
    ),
  );
  const choiceClass =
    "h-auto min-w-0 justify-start whitespace-normal break-words py-2 text-left aria-pressed:border-primary aria-pressed:bg-muted/60";

  let referenceConfirmOpen = $state(false);
  const referenceSharedLoadoutNames = $derived.by(() => {
    const liveProfileId = activeLoadout()?.liveProfileId;
    if (!liveProfileId) return [];
    return SETTINGS.loadouts.state.items
      .filter((item) => item.liveProfileId === liveProfileId)
      .map((item) => item.name);
  });
  const referenceConfirmDescription = $derived(
    referenceSharedLoadoutNames.length > 1
      ? `${t("themes.presets.reference.confirmDescription")}\n${t(
          "themes.presets.reference.shared",
          { names: referenceSharedLoadoutNames.join(" / ") },
        )}`
      : t("themes.presets.reference.confirmDescription"),
  );
</script>

<Tabs.Root value="reference" class="space-y-3">
  <SettingsCard>
    <Tabs.List aria-label={t("dps.config.appearance")}>
      <Tabs.Trigger value="reference"
        >{t("themes.presets.reference.title")}</Tabs.Trigger
      >
      <Tabs.Trigger value="colors"
        >{t("themes.presets.colorTitle")}</Tabs.Trigger
      >
      <Tabs.Trigger value="sizes">{t("themes.presets.sizeTitle")}</Tabs.Trigger>
    </Tabs.List>
    <Tabs.Content value="reference" class="space-y-3">
      <Preview
        window="live"
        style={reference}
        title={t("dps.config.presetPreview", {
          name: t("themes.presets.reference.title"),
        })}
      />
      <div
        class="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3"
      >
        <p class="text-muted-foreground text-xs">
          {t("themes.presets.reference.description")}
        </p>
        <Button size="sm" onclick={() => (referenceConfirmOpen = true)}
          >{t("dps.config.applyRecommended")}</Button
        >
      </div>
    </Tabs.Content>
    <Tabs.Content value="colors" class="space-y-3">
      <div class="grid grid-cols-2 gap-2 lg:grid-cols-3">
        {#each Object.entries(COLOR_PRESETS) as [key, preset] (key)}
          <Button
            variant="outline"
            class={choiceClass}
            aria-pressed={activeColor === preset}
            title={t(preset.descriptionKey)}
            onclick={() => applyColorPreset(key)}
          >
            <span
              class="flex shrink-0 overflow-hidden rounded border border-border"
              aria-hidden="true"
            >
              {#each [preset.preview.bg, preset.preview.primary, preset.preview.accent] as color}<span
                  class="h-4 w-2"
                  style:background={color}
                ></span>{/each}
            </span>
            <span class="min-w-0 flex-1">{t(preset.nameKey)}</span
            >{#if activeColor === preset}<Check
                aria-hidden="true"
                class="size-4"
              />{/if}
          </Button>
        {/each}
      </div>
      <Preview
        window="live"
        title={t("dps.config.presetPreview", {
          name: activeColor
            ? t(activeColor.nameKey)
            : t("themes.section.customColorTheme"),
        })}
      />
      <Palette />
      <Bars />
    </Tabs.Content>
    <Tabs.Content value="sizes" class="space-y-3">
      <div class="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {#each Object.entries(SIZE_PRESETS) as [key, preset] (key)}
          <Button
            variant="outline"
            class={choiceClass}
            aria-pressed={activeSize === preset}
            title={t(preset.descriptionKey)}
            onclick={() => applySizePreset(key)}
          >
            <span class="min-w-0 flex-1">{t(preset.nameKey)}</span
            >{#if activeSize === preset}<Check
                aria-hidden="true"
                class="size-4"
              />{/if}
          </Button>
        {/each}
      </div>
      <Preview
        window="live"
        title={t("dps.config.presetPreview", {
          name: activeSize
            ? t(activeSize.nameKey)
            : t("dps.config.currentSize"),
        })}
      />
    </Tabs.Content>
  </SettingsCard>
</Tabs.Root>
<ConfirmDialog
  bind:open={referenceConfirmOpen}
  title={t("themes.presets.reference.confirmTitle")}
  description={referenceConfirmDescription}
  confirmText={t("common.confirm")}
  cancelText={t("common.cancel")}
  onconfirm={applyReferenceStyleToActiveLiveProfile}
  variant="default"
/>
