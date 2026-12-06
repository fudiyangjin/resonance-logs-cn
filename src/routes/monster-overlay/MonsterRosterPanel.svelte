<script lang="ts">
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import {
    isMonsterLayoutScaffold,
    monsterRosterPanelData,
    rosterPanelStyle,
  } from "./monster-state.svelte.js";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { monsterPanelTarget } from "./monster-layout.svelte.js";
  import RosterRow from "./RosterRow.svelte";
  import RosterSkillChip from "./RosterSkillChip.svelte";

  const scaffold = $derived(isMonsterLayoutScaffold());
  const roster = $derived(monsterRosterPanelData());
  const style = $derived(rosterPanelStyle());
  const smallFontSize = $derived(Math.max(10, style.fontSize - 2));
  // The skill column exists only while some row has watched skills, so HP
  // bars keep their full width otherwise.
  const hasSkills = $derived(
    roster?.rows.some((row) => row.skills.length > 0) ?? false,
  );
  const panelTarget = monsterPanelTarget("rosterPanel");
</script>

{#if roster || scaffold}
  <HudPanel target={panelTarget}>
    <TextRowPanel panel="roster" {style} layout="custom">
      <div class="roster-area">
        {#if roster}
          <div class="roster" class:placeholder={roster.isPlaceholder}>
            <div class="roster-header" style:font-size={`${smallFontSize}px`}>
              <span
                >{t("monsterOverlay.roster.count", {
                  count: roster.count,
                })}</span
              >
              {#if roster.tankMode}
                <span class:loose={roster.looseCount > 0}>
                  · {t("monsterOverlay.roster.looseCount", {
                    count: roster.looseCount,
                  })}{#if roster.looseSummary}{t(
                      "monsterOverlay.roster.looseDetail",
                      {
                        summary: roster.looseSummary,
                      },
                    )}{/if}
                </span>
              {/if}
            </div>

            <div class="roster-rows" class:with-skills={hasSkills}>
              {#each roster.rows as row (row.uuid)}
                <RosterRow {row} />
                {#if hasSkills}
                  <div class="roster-skills">
                    {#each row.skills as chip (chip.skillId)}
                      <RosterSkillChip {chip} fontSize={smallFontSize} />
                    {/each}
                  </div>
                {/if}
              {/each}
            </div>

            {#if roster.strip.length > 0}
              <div
                class="roster-strip"
                style:font-size={`${smallFontSize}px`}
                style:color={style.valueColor}
              >
                <span class="strip-label">
                  {t("monsterOverlay.roster.more", {
                    count: roster.strip.length,
                  })}
                </span>
                <span class="strip-bars">
                  {#each roster.strip as bar (bar.uuid)}
                    <span class="strip-bar">
                      <span
                        class="strip-bar-fill"
                        style:background={style.progressColor}
                        style:transform={`scaleY(${bar.ratio})`}
                      ></span>
                    </span>
                  {/each}
                </span>
                {#if roster.strip.length === 1}
                  <span class="strip-range">{roster.stripLowestText}</span>
                {:else if roster.stripHighestText && roster.stripLowestText}
                  <span class="strip-range">
                    {t("monsterOverlay.roster.stripRange", {
                      highest: roster.stripHighestText,
                      lowest: roster.stripLowestText,
                    })}
                  </span>
                {/if}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    </TextRowPanel>
  </HudPanel>
{/if}

<style>
  /* The HP column has the row width (`--row-width`); only the skill column
     grows, with the watched skills of the monsters shown. */
  .roster-area {
    min-width: var(--row-width, 240px);
  }

  /* Room to grab an empty roster in edit mode. */
  :global(.hud-panel.editing) .roster-area {
    min-height: 40px;
  }

  .roster {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .roster.placeholder {
    opacity: 0.7;
  }

  /* `contain: inline-size`: the header and the strip take the rows' width
     instead of widening the panel past the configured width. */
  .roster-header {
    contain: inline-size;
    font-weight: 700;
    color: rgba(255, 255, 255, 0.92);
    text-shadow: var(--overlay-text-shadow, 0 0 4px rgba(0, 0, 0, 0.9));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .roster-header .loose {
    color: #f87171;
  }

  /* One grid for all rows, so every HP bar and skill column lines up. */
  .roster-rows {
    display: grid;
    grid-template-columns: var(--row-width, 240px);
    gap: var(--row-gap, 6px) 6px;
  }

  .roster-rows.with-skills {
    grid-template-columns: var(--row-width, 240px) max-content;
  }

  .roster-skills {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  /* Wrap the summary and mini bars when narrow so no monsters are hidden. */
  .roster-strip {
    contain: inline-size;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 6px;
    row-gap: 2px;
    min-width: 0;
    text-shadow: var(--overlay-text-shadow, 0 0 3px rgba(0, 0, 0, 1));
    white-space: nowrap;
  }

  .strip-bars {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 2px;
    flex: 1 1 0;
    min-width: 32px;
    max-width: 100%;
    min-height: 16px;
  }

  .strip-bar {
    position: relative;
    flex: 1 0 2px;
    min-width: 2px;
    max-width: 6px;
    height: 16px;
    background: var(--row-track, rgba(255, 255, 255, 0.16));
    border-radius: 1px;
    overflow: hidden;
  }

  .strip-bar-fill {
    position: absolute;
    inset: 0;
    transform-origin: bottom center;
  }

  .strip-label,
  .strip-range {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .strip-range {
    font-variant-numeric: tabular-nums;
  }
</style>
