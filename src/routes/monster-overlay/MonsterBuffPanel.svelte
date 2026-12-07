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
  import { monsterBuffPanelTarget } from "./monster-layout.svelte.js";

  import type { MonsterBuffPanel } from "$lib/monster-buff-panels";
  let { panel }: { panel: MonsterBuffPanel } = $props();
  const scaffold = $derived(isMonsterLayoutScaffold());
  const sections = $derived(monsterBossSections().get(panel.id) ?? []);
  const style = $derived(monsterPanelStyle(panel));
  const showIcon = $derived(rowIconsOn("monsterBuff", style));
  const panelTarget = $derived(monsterBuffPanelTarget(panel.id));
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
