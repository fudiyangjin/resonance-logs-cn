<script lang="ts">
  import { onMount } from "svelte";
  import type { TeammateDetail } from "$lib/bindings";
  import { specShortLabel } from "$lib/class-labels";
  import { gameUiScale, type LayoutPoint } from "$lib/hud-layout/transform";
  import {
    SETTINGS,
    teammateInspectionKey,
    type TeammateCdSlotKind,
  } from "$lib/settings-store";
  import { getClassConfigs } from "$lib/skill-mappings";
  import {
    liveMonsterStore,
    liveTeamStore,
  } from "$lib/stores/live-topics.svelte";
  import { hudOverlaySession } from "$lib/stores/live-window-sessions.svelte";
  import { overlayNow } from "../game-overlay/overlay-clock.svelte.js";
  import { computeDisplay } from "../game-overlay/overlay-utils";
  import SkillCdCell from "../game-overlay/SkillCdCell.svelte";
  import HudBuildCard from "../hud-overlay/HudBuildCard.svelte";
  import HudPanel from "../hud-overlay/HudPanel.svelte";
  import { hudBuild } from "../hud-overlay/hud-build.svelte";
  import { panelPlacement } from "../hud-overlay/hud-placement";
  import { hudViewport } from "../hud-overlay/hud-viewport.svelte";
  import {
    isMonsterEditing,
    teammateCdPanelStyle,
    teammateCdSlotsTarget,
  } from "./monster-state.svelte.js";
  import {
    buildTeammateCdSlots,
    teammateCdSkillInfo,
  } from "./monster-teammate-cd";
  import {
    registerTeamPanelDetail,
    teamPanelGrid,
  } from "./team-panel-detail.svelte";
  import { loadTeamPanelGame, teamPanelGame } from "./team-panel-frame.svelte";
  import {
    SPEC_LABEL_FONT,
    teammateAtCursor,
    teammateDetailPlacement,
  } from "./team-panel-geometry";
  import {
    readTeammateDetail,
    watchTeammateCursor,
  } from "./teammate-inspection";

  /** Empty icons per editor placeholder, enough to line a row up. */
  const PLACEHOLDER_CELLS = [0, 1, 2];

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
  const target = $derived(teammateCdSlotsTarget(kind));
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
  // This geometry has no cooldown-clock dependency. Live icons and editor
  // placeholders use the same row, anchored to the same edge.
  const gridSlots = $derived(game ? teamPanelGrid(game, kind, slotLayout) : []);
  const slotsByPosition = $derived(
    new Map(slots.map((slot) => [`${slot.group}:${slot.row}`, slot])),
  );
  // The panel root has no box of its own. Remeasure only when the grid or
  // visible content changes shape.
  const layoutShape = $derived(
    JSON.stringify([game, kind, slotLayout, editing]),
  );
  const gridShape = $derived(
    [
      layoutShape,
      ...slots.map(
        (slot) =>
          `${slot.group}:${slot.row}:${slot.cells.length}:${slot.specLabel ?? ""}`,
      ),
    ].join("|"),
  );

  // Releasing the current hold on a scene reset also covers re-entering the
  // same dungeon without any roster change. CD ticks never restart a hold.
  const session = $derived(
    !editing &&
      !hudBuild.target &&
      game &&
      hudOverlaySession.active &&
      layout?.slots.some((slot) => !slot.isSelf)
      ? layout.resetRevision
      : undefined,
  );
  let cursor = $state.raw<LayoutPoint | null>(null);
  $effect(() => {
    if (session === undefined || !teammateInspectionKey()) return;
    return watchTeammateCursor(
      SETTINGS.shortcuts.state.inspectTeammateMode,
      (point) => (cursor = point),
    );
  });

  const placement = $derived(panelPlacement(target));
  const uuid = $derived(
    session !== undefined && cursor && layout && hudViewport.layout
      ? teammateAtCursor(
          cursor,
          hudViewport.layout,
          placement.position,
          gridSlots,
          layout.slots,
        )
      : null,
  );
  const hoveredSlot = $derived(
    uuid ? layout?.slots.find((slot) => slot.uuid === uuid) : undefined,
  );
  const schoolId = $derived(hoveredSlot?.schoolId);
  const dutyId = $derived(hoveredSlot?.dutyId ?? null);
  let detail = $state.raw<TeammateDetail | null>();
  $effect(() => {
    detail = undefined;
    if (!uuid) return;
    // A respec changes the build. Duty-only updates already arrive with the slot.
    void schoolId;
    return readTeammateDetail(uuid, (value) => (detail = value));
  });
  const displayedDetail = $derived(
    detail && detail.dutyId !== dutyId ? { ...detail, dutyId } : detail,
  );

  function measureDetail(height: number) {
    if (!game || !placement.screen) return null;
    return teammateDetailPlacement(
      placement.screen.canvas,
      placement.position,
      gridSlots,
      (key) => {
        const count = slotsByPosition.get(key)?.cells.length ?? 0;
        return count ? count * iconSize + (count - 1) * iconGap : 0;
      },
      scale,
      slotLayout.detailScalePercent,
      height,
    );
  }
  onMount(() => registerTeamPanelDetail(measureDetail));
</script>

{#if game && (slots.length > 0 || editing)}
  <!-- One panel per grid kind, so the editor tracks the grid it shows. -->
  {#key kind}
    <HudPanel
      {target}
      frame={false}
      contentKey={editing ? gridShape : undefined}
    >
      <!-- Everything is placed around the panel's anchor: the first card. -->
      <div class="teammate-cd-slots" style:--icon-gap={`${iconGap}px`}>
        {#each gridSlots as { number, key, card, iconRow, centre } (number)}
          {@const slot = slotsByPosition.get(key)}
          {#if editing}
            <div
              class="card-outline"
              style:left={`${card.left}px`}
              style:top={`${card.top}px`}
              style:width={`${card.width}px`}
              style:height={`${card.height}px`}
            >
              <span class="slot-number">{number}</span>
            </div>
          {/if}
          {#if slot?.cells.length || editing}
            <div
              class="slot-row"
              class:left={iconRow.side === "left"}
              class:placeholder={!slot?.cells.length}
              class:stale={slot?.cells.length && slot.isStale}
              class:dead={slot?.cells.length && slot.isDead}
              style:left={`${iconRow.x}px`}
              style:top={`${iconRow.top}px`}
            >
              {#if slot?.cells.length}
                {#key slot.teammateEntityUuid}
                  {#each slot.cells as cell (cell.skillId)}
                    <SkillCdCell
                      skillId={cell.skillId}
                      name={cell.name}
                      imagePath={cell.imagePath}
                      display={cell.display}
                      size={iconSize}
                    />
                  {/each}
                {/key}
              {:else}
                {#each PLACEHOLDER_CELLS as cell (cell)}
                  <SkillCdCell size={iconSize} />
                {/each}
              {/if}
            </div>
          {/if}
          {#if slot?.specLabel}
            <span
              class="spec-label"
              style:left={`${centre.x}px`}
              style:top={`${centre.y}px`}
              style:font-size={`${SPEC_LABEL_FONT * scale}px`}
            >
              {slot.specLabel}
            </span>
          {/if}
        {/each}
      </div>
    </HudPanel>
  {/key}
{/if}

{#if uuid}
  <HudBuildCard snapshot={displayedDetail} />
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
