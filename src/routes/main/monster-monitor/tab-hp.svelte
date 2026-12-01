<script lang="ts">
  import PanelStyleSection from "./panel-style-section.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import type { MonsterMonitorEditor } from "./monster-monitor-editor.svelte";

  let { editor }: { editor: MonsterMonitorEditor } = $props();

  const hpPanelStyle = $derived(editor.hpPanelStyle);
  const updateHpPanelStyle = $derived(editor.updateHpPanelStyle);
</script>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.hp.displayTitle")}
    </h2>
    <p class="text-muted-foreground text-sm">
      {t("monsterMonitor.hp.displayDescription")}
    </p>
  </div>
</section>

<PanelStyleSection
  titleKey="monsterMonitor.hp.styleTitle"
  panelStyle={hpPanelStyle}
  updatePanelStyle={updateHpPanelStyle}
  schemePanel="hp"
/>

