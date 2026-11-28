<script lang="ts">
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { skillCdRegionTarget } from "./game-layout-targets";
  import {
    activeBuffIds,
    displayMap,
    getResourceValue,
    isEditing,
    monitoredSkillIds,
    selectedClassKey,
    skillDefinitions,
    skillCdRegions,
  } from "./overlay-state.svelte.js";
  import {
    findActiveSkillDerivation,
    skillBgColour,
  } from "$lib/skill-mappings";
  import SkillCdCell from "./SkillCdCell.svelte";
  import { skillCdBounds, skillCdEntries } from "$lib/skill-cd-layout";

  const editing = $derived(isEditing());
  const skillIds = $derived(monitoredSkillIds());
  const displays = $derived(displayMap());
  const classKey = $derived(selectedClassKey());
  const skills = $derived(skillDefinitions());
  const activeIds = $derived(activeBuffIds());
  const regions = $derived(skillCdRegions());
</script>

{#each regions as region (region.id)}
  {@const entries = skillCdEntries(region, skillIds)}
  {@const bounds = editing ? region : skillCdBounds(region)}
  {#if editing || entries.length > 0}
    <HudPanel target={skillCdRegionTarget(region.id)}>
      <div
        class="skill-cd-grid"
        style:grid-template-columns={`repeat(${bounds.columns}, 52px)`}
        style:grid-template-rows={`repeat(${bounds.rows}, 52px)`}
        style:gap={`${region.gap}px`}
      >
        {#if editing}
          {#each Array(region.rows * region.columns) as _, index (index)}
            <div
              class="empty-slot"
              style:grid-row={Math.floor(index / region.columns) + 1}
              style:grid-column={(index % region.columns) + 1}
              data-hud-scaffold
              aria-hidden="true"
            ></div>
          {/each}
        {/if}
        {#each entries as entry (entry.skillId)}
          {@const skillId = entry.skillId}
          {@const display = displays.get(skillId)}
          {@const skill = skills.get(skillId)}
          {@const derivation = findActiveSkillDerivation(
            classKey,
            skillId,
            activeIds,
          )}
          {@const displaySkill = derivation
            ? {
                name: derivation.derivedName,
                imagePath: derivation.derivedImagePath,
              }
            : skill}
          {@const effectiveDisplay =
            derivation && !derivation.keepCdWhenDerived ? undefined : display}
          {@const resourceAmount = skill?.resourceRequirement
            ? getResourceValue(skill.resourceRequirement.resourceId)
            : null}
          {@const resourceBlocked =
            resourceAmount !== null &&
            resourceAmount < (skill?.resourceRequirement?.amount ?? 0)}

          <div
            class="skill-slot"
            style:grid-row={entry.row + 1}
            style:grid-column={entry.column + 1}
          >
            <SkillCdCell
              {skillId}
              name={displaySkill?.name}
              imagePath={displaySkill?.imagePath}
              bgColour={skillBgColour(derivation?.derivedSkillId ?? skillId)}
              display={effectiveDisplay}
              {resourceBlocked}
              derivedActive={derivation !== undefined}
            />
          </div>
        {/each}
      </div>
    </HudPanel>
  {/if}
{/each}

<style>
  .skill-cd-grid {
    display: grid;
  }

  .empty-slot {
    border: 1px dashed rgba(255, 255, 255, 0.15);
    border-radius: 6px;
    pointer-events: none;
  }

  .skill-slot {
    z-index: 1;
  }
</style>
