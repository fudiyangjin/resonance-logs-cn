<script lang="ts">
  import { specShortLabel } from "$lib/class-labels";
  import { gameUiScale, type LayoutRect } from "$lib/hud-layout/transform";
  import type { TeammateCdSlotKind } from "$lib/settings-store";
  import { getClassConfigs } from "$lib/skill-mappings";
  import {
    liveMonsterStore,
    liveTeamStore,
  } from "$lib/stores/live-topics.svelte";
  import { overlayNow } from "../game-overlay/overlay-clock.svelte.js";
  import { computeDisplay } from "../game-overlay/overlay-utils";
  import SkillCdCell from "../game-overlay/SkillCdCell.svelte";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import {
    isMonsterEditing,
    teammateCdPanelStyle,
    teammateCdSlotsTarget,
  } from "./monster-state.svelte.js";
  import {
    buildTeammateCdSlots,
    teammateCdGridSlots,
    teammateCdSkillInfo,
  } from "./monster-teammate-cd";
  import { loadTeamPanelGame, teamPanelGame } from "./team-panel-frame.svelte";
  import {
    SPEC_LABEL_FONT,
    relativeCardRect,
    slotIconRow,
    slotSide,
    specLabelCentre,
  } from "./team-panel-geometry";

  /** Empty icons per editor placeholder, enough to line a row up. */
  const PLACEHOLDER_CELLS = [0, 1, 2];
  /** Stands in while the panel unmounts after the game window is lost. */
  const NO_GAME: LayoutRect = { left: 0, top: 0, width: 1920, height: 1080 };

  const editing = $derived(isMonsterEditing());
  const slotLayout = $derived(teammateCdPanelStyle().slots);
  const team = $derived(liveTeamStore.data);
  // The editor shows the grid picked in the settings tab; otherwise the
  // current team decides which panel the game draws.
  const kind = $derived<TeammateCdSlotKind>(
    editing
      ? slotLayout.previewKind
      : (team?.layout?.kind ?? slotLayout.previewKind),
  );
  const layout = $derived(team?.layout?.kind === kind ? team.layout : null);
  const game = $derived(teamPanelGame());
  const scale = $derived(game ? gameUiScale(game) : 1);
  const classKeyById = $derived(
    new Map(
      getClassConfigs().map((config) => [config.classId, config.classKey]),
    ),
  );
  const dead = $derived(new Set(liveMonsterStore.data?.deadTeammates ?? []));

  // The game window is read once when the grid is first needed and edit
  // mode has never recorded one.
  $effect(() => {
    if (game || !(editing || layout)) return;
    void loadTeamPanelGame();
  });

  const slots = $derived.by(() =>
    buildTeammateCdSlots({
      teammates: team?.teammates ?? [],
      linkOnline: team?.linkOnline ?? false,
      layout,
      classKeyOf: (classId) => classKeyById.get(classId),
      skillInfo: teammateCdSkillInfo,
      dead,
      now: overlayNow(),
      display: computeDisplay,
      specLabel: slotLayout.showSpec ? (id) => specShortLabel(id) : undefined,
    }),
  );

  const iconSize = $derived(Math.round(slotLayout.iconSize * scale));
  const iconGap = $derived(slotLayout.iconGap * scale);
  const sides = $derived({
    five: slotLayout.five.side,
    left: slotLayout.twenty.leftSide,
    right: slotLayout.twenty.rightSide,
  });

  /** A card relative to the panel's anchor (the first card). */
  function cardOf(group: number, row: number): LayoutRect | null {
    return game ? relativeCardRect(game, kind, group, row) : null;
  }

  const occupied = $derived(
    new Set(
      slots
        .filter((slot) => slot.cells.length > 0)
        .map((slot) => `${slot.group}:${slot.row}`),
    ),
  );
  const gridSlots = $derived(editing ? teammateCdGridSlots(kind) : []);
  // Cards and icon counts decide the grid's extent; the panel root has no
  // box of its own, so the HUD is told when they change.
  const gridShape = $derived(
    [
      game ? `${game.left},${game.top},${game.width},${game.height}` : "",
      JSON.stringify(slotLayout),
      ...slots.map(
        (slot) =>
          `${slot.group}:${slot.row}:${slot.cells.length}:${slot.specLabel ?? ""}`,
      ),
      ...gridSlots.map((slot) => `p${slot.number}`),
    ].join("|"),
  );
</script>

{#if game && (slots.length > 0 || editing)}
  <!-- One panel per grid kind, so the editor tracks the grid it shows. -->
  {#key kind}
    <HudPanel
      target={teammateCdSlotsTarget(kind, () => game ?? NO_GAME)}
      frame={false}
      contentKey={gridShape}
    >
      <!-- Everything is placed around the panel's anchor: the first card. -->
      <div class="teammate-cd-slots" style:--icon-gap={`${iconGap}px`}>
        {#each gridSlots as slot (slot.number)}
          {@const card = cardOf(slot.group, slot.row)}
          {#if card}
            {@const iconRow = slotIconRow(
              card,
              slotSide(kind, slot.group, sides),
              iconSize,
              iconGap,
            )}
            <div
              class="card-outline"
              style:left={`${card.left}px`}
              style:top={`${card.top}px`}
              style:width={`${card.width}px`}
              style:height={`${card.height}px`}
            >
              <span class="slot-number">{slot.number}</span>
            </div>
            {#if !occupied.has(`${slot.group}:${slot.row}`)}
              <div
                class="slot-row placeholder"
                class:left={iconRow.side === "left"}
                style:left={`${iconRow.x}px`}
                style:top={`${iconRow.top}px`}
              >
                {#each PLACEHOLDER_CELLS as cell (cell)}
                  <SkillCdCell size={iconSize} />
                {/each}
              </div>
            {/if}
          {/if}
        {/each}

        {#each slots as slot (slot.teammateEntityUuid)}
          {@const card = cardOf(slot.group, slot.row)}
          {#if card}
            {#if slot.cells.length > 0}
              {@const iconRow = slotIconRow(
                card,
                slotSide(kind, slot.group, sides),
                iconSize,
                iconGap,
              )}
              <div
                class="slot-row"
                class:left={iconRow.side === "left"}
                class:stale={slot.isStale}
                class:dead={slot.isDead}
                style:left={`${iconRow.x}px`}
                style:top={`${iconRow.top}px`}
              >
                {#each slot.cells as cell (cell.skillId)}
                  <SkillCdCell
                    skillId={cell.skillId}
                    name={cell.name}
                    imagePath={cell.imagePath}
                    display={cell.display}
                    size={iconSize}
                  />
                {/each}
              </div>
            {/if}
            {#if slot.specLabel}
              {@const centre = specLabelCentre(card, scale)}
              <span
                class="spec-label"
                style:left={`${centre.x}px`}
                style:top={`${centre.y}px`}
                style:font-size={`${SPEC_LABEL_FONT * scale}px`}
              >
                {slot.specLabel}
              </span>
            {/if}
          {/if}
        {/each}
      </div>
    </HudPanel>
  {/key}
{/if}

<style>
  .slot-row {
    position: absolute;
    display: flex;
    gap: var(--icon-gap);
  }

  /* Grows away from the team panel, first skill nearest to it. */
  .slot-row.left {
    flex-direction: row-reverse;
    transform: translateX(-100%);
  }

  .slot-row.stale,
  .slot-row.placeholder {
    opacity: 0.55;
  }

  .slot-row.dead {
    opacity: 0.35;
  }

  .slot-row.placeholder {
    outline: 1px dashed var(--overlay-edit-panel-border);
    outline-offset: 1px;
  }

  /* Where the game draws the member card, to check against it. */
  .card-outline {
    position: absolute;
    box-sizing: border-box;
    border: 1px dashed var(--overlay-edit-panel-border);
    border-radius: 3px;
  }

  .slot-number {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    color: #fff;
    font-size: 12px;
    font-weight: 700;
    text-shadow:
      0 0 3px rgba(0, 0, 0, 1),
      0 1px 2px rgba(0, 0, 0, 0.9);
    pointer-events: none;
  }

  /* Over the game's level number below the class icon. */
  .spec-label {
    position: absolute;
    transform: translate(-50%, -50%);
    padding: 0 0.25em;
    border-radius: 0.3em;
    background: rgba(0, 0, 0, 0.72);
    color: #fff;
    font-weight: 700;
    line-height: 1.25;
    white-space: nowrap;
    text-shadow: 0 0 2px rgba(0, 0, 0, 0.9);
    pointer-events: none;
  }
</style>
