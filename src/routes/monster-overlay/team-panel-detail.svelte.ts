import { gameUiScale, type LayoutRect } from "$lib/hud-layout/transform";
import type {
  TeammateCdSlotKind,
  TeammateCdSlotLayout,
} from "$lib/settings-store";
import { liveTeamStore } from "$lib/stores/live-topics.svelte";
import { panelPlacement } from "../hud-overlay/hud-placement";
import { hudViewport } from "../hud-overlay/hud-viewport.svelte";
import {
  teammateCdPanelStyle,
  teammateCdSlotsTarget,
} from "./monster-layout.svelte";
import { teammateCdGridSlots } from "./monster-teammate-cd";
import { teamPanelGame } from "./team-panel-frame.svelte";
import {
  TEAM_DETAIL_SIZE,
  centeredDetailPlacement,
  relativeCardRect,
  slotColumn,
  slotIconRow,
  specLabelCentre,
  teammateDetailPlacement,
} from "./team-panel-geometry";

/** Shared by the visible grid and the virtual one used without teammate CDs. */
export function teamPanelGrid(
  game: LayoutRect,
  kind: TeammateCdSlotKind,
  slots: TeammateCdSlotLayout,
) {
  const scale = gameUiScale(game);
  const size = Math.round(slots.iconSize * scale);
  return teammateCdGridSlots(kind).map(({ group, row, number }) => {
    const card = relativeCardRect(game, kind, group, row)!;
    return {
      group,
      row,
      number,
      key: `${group}:${row}`,
      card,
      iconRow: slotIconRow(card, slotColumn(kind, group, slots), size, scale),
      centre: specLabelCentre(card, scale),
    };
  });
}

// Read the live grid lazily, so no CD tick publishes a position to the HUD.
type Measure = (height: number) => ReturnType<typeof teammateDetailPlacement>;
let measurePanel = $state.raw<Measure | null>(null);

export function registerTeamPanelDetail(measure: Measure) {
  measurePanel = measure;
  return () => {
    measurePanel = null;
  };
}

export function hudBuildPlacement(height: number = TEAM_DETAIL_SIZE.height) {
  const live = measurePanel?.(height);
  if (live) return live;
  const game = teamPanelGame();
  const slots = teammateCdPanelStyle().slots;
  if (game && !measurePanel) {
    const kind = liveTeamStore.data?.layout?.kind ?? slots.previewKind;
    const { screen, position } = panelPlacement(
      teammateCdSlotsTarget(kind, () => game),
    );
    if (screen) {
      const placement = teammateDetailPlacement(
        screen.canvas,
        position,
        teamPanelGrid(game, kind, slots),
        () => 0,
        gameUiScale(game),
        slots.detailScalePercent,
        height,
      );
      if (placement) return placement;
    }
  }
  return centeredDetailPlacement(
    hudViewport.base,
    slots.detailScalePercent,
    height,
  );
}
