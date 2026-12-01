<script lang="ts">
  import PanelStyleSection from "./panel-style-section.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import type { MonsterMonitorEditor } from "./monster-monitor-editor.svelte";

  let { editor }: { editor: MonsterMonitorEditor } = $props();

  const hatePanelStyle = $derived(editor.hatePanelStyle);
  const monsterMonitor = $derived(editor.monsterMonitor);
  const updateHatePanelStyle = $derived(editor.updateHatePanelStyle);
</script>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.hate.displayTitle")}
    </h2>
    <p class="text-muted-foreground text-sm">
      {t("monsterMonitor.hate.displayDescription")}
    </p>
  </div>

  <div class="grid gap-4 lg:grid-cols-3">
    <label class="style-field">
      <span>{t("monsterMonitor.hate.maxDisplay")}</span>
      <input
        type="range"
        min="5"
        max="20"
        step="1"
        value={monsterMonitor.hateListMaxDisplay ?? 5}
        oninput={(event) =>
          updateMonsterMonitor((state) => ({
            ...state,
            hateListMaxDisplay: Number.parseInt(
              (event.currentTarget as HTMLInputElement).value,
              10,
            ),
          }))}
      />
      <strong>{monsterMonitor.hateListMaxDisplay ?? 5}</strong>
    </label>
  </div>
</section>

<PanelStyleSection
  titleKey="monsterMonitor.hate.styleTitle"
  panelStyle={hatePanelStyle}
  updatePanelStyle={updateHatePanelStyle}
  schemePanel="hate"
/>


<style>
  .style-field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: 12px;
    border: 1px solid color-mix(in oklch, var(--border) 70%, transparent);
    background: color-mix(in oklch, var(--muted) 40%, transparent);
    font-size: 13px;
    color: var(--foreground, #fff);
  }
  .style-field strong {
    font-size: 12px;
    color: var(--muted-foreground, rgba(255, 255, 255, 0.72));
  }
</style>
