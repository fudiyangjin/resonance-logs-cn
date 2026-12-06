<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import TextRowSection from "$lib/components/TextRowSection.svelte";
  import { rowIconsOn } from "$lib/hud-text-row";
  import {
    isMonsterLayoutScaffold,
    monsterBossSections,
    monsterPanelStyle,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const sections = $derived(monsterBossSections());
  const style = $derived(monsterPanelStyle());
  const showIcon = $derived(rowIconsOn("monsterBuff", style));
  const panelTarget = monsterPanelTarget("monsterBuffPanel");
</script>

{#if sections.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <TextRowPanel panel="monsterBuff" {style} layout="sections">
      {#each sections as section (section.bossEntityUuid)}
        <TextRowSection
          title={section.title}
          placeholder={section.isPlaceholder}
        >
          {#each section.rows as row (row.key)}
            <TextBuffRow {row} {showIcon} />
          {/each}
        </TextRowSection>
      {/each}
    </TextRowPanel>
  </HudPanel>
{/if}
