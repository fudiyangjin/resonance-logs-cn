<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import TextRowSection from "$lib/components/TextRowSection.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import {
    isMonsterLayoutScaffold,
    monsterStunSections,
    stunPanelStyle,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const sections = $derived(monsterStunSections());
  const style = $derived(stunPanelStyle());
  const panelTarget = monsterPanelTarget("stunPanel");
</script>

{#if sections.length > 0 || scaffold}
  <HudPanel target={panelTarget}>
    <TextRowPanel panel="stun" {style} layout="sections">
      {#each sections as section (section.bossEntityUuid)}
        <TextRowSection
          title={t("monsterOverlay.stunSectionTitle", { title: section.title })}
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
