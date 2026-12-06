<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import TextRowSection from "$lib/components/TextRowSection.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import {
    hpPanelStyle,
    isMonsterLayoutScaffold,
    monsterHpSections,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const sections = $derived(monsterHpSections());
  const style = $derived(hpPanelStyle());
  const panelTarget = monsterPanelTarget("hpPanel");
</script>

{#if sections.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <TextRowPanel panel="hp" {style} layout="sections">
      {#each sections as section (section.bossEntityUuid)}
        <TextRowSection
          title={t("monsterOverlay.hpSectionTitle", { title: section.title })}
          placeholder={section.isPlaceholder}
        >
          {#each section.rows as row (row.key)}
            <TextBuffRow {row} />
          {/each}
        </TextRowSection>
      {/each}
    </TextRowPanel>
  </HudPanel>
{/if}
