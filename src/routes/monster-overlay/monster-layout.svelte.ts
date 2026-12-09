import {
  initialBuffPanelPosition,
  type MonsterBuffPanel,
} from "$lib/monster-buff-panels";
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import {
  resolveMonsterPanelStyle,
  type MonsterTextPanel,
} from "$lib/monster-panel-styles";
import type { TextRowPanel } from "$lib/hud-text-row";
import { followSharedRowStyle } from "$lib/row-styles.svelte";
import { resolvePanelTextStyle } from "$lib/hud-text-style-inheritance";
import {
  SETTINGS,
  ensureOverlayTextStyle,
  ensureTeammateCdPanelStyle,
  ensureSlotNudge,
  type MonsterOverlayPositions,
  type MonsterOverlaySizes,
  type TeammateCdSlotKind,
} from "$lib/settings-store";
import {
  DEFAULT_MONSTER_OVERLAY_POSITIONS,
  DEFAULT_MONSTER_OVERLAY_SIZES,
  DEFAULT_MONSTER_OVERLAY_VISIBILITY,
  MAX_MONSTER_PANEL_SCALE,
  MIN_MONSTER_PANEL_SCALE,
} from "./monster-constants";
import { scaleSize, type HudLayoutTarget } from "../hud-overlay/layout-target";
import { gameUiScale, type LayoutRect } from "$lib/hud-layout/transform";
import { teamPanelAnchor, teamPanelNudge } from "./team-panel-geometry";

type Point = { x: number; y: number };

/**
 * Every scalable monster panel: where it is placed, how it is scaled and
 * what the editor calls it. Adding a panel means adding one row here.
 */
export const MONSTER_PANELS = {
  teammateBuffPanel: {
    sizeKey: "teammateBuffPanelScale",
    label: "monsterOverlay.teammateGroupTag",
  },
  teammateCdPanel: {
    sizeKey: "teammateCdPanelScale",
    label: "monsterOverlay.teammateCdGroupTag",
  },
  hatePanel: {
    sizeKey: "hatePanelScale",
    label: "monsterOverlay.hateGroupTag",
  },
  stunPanel: {
    sizeKey: "stunPanelScale",
    label: "monsterOverlay.stunGroupTag",
  },
  hpPanel: { sizeKey: "hpPanelScale", label: "monsterOverlay.hpGroupTag" },
  fantasyPanel: {
    sizeKey: "fantasyPanelScale",
    label: "monsterOverlay.fantasyGroupTag",
  },
  bossDbmPanel: {
    sizeKey: "bossDbmPanelScale",
    label: "monsterOverlay.bossDbmGroupTag",
  },
  entityDurationPanel: {
    sizeKey: "entityDurationPanelScale",
    label: "monsterOverlay.entityDurationGroupTag",
  },
  monsterSkillPanel: {
    sizeKey: "monsterSkillPanelScale",
    label: "monsterOverlay.monsterSkillGroupTag",
  },
  rosterPanel: {
    sizeKey: "rosterPanelScale",
    label: "monsterOverlay.rosterGroupTag",
  },
} as const satisfies Record<
  string,
  { sizeKey: keyof MonsterOverlaySizes; label: MessageKey }
>;

export type MonsterPanelKey = keyof typeof MONSTER_PANELS;

function clampPanelScale(value: number) {
  return Math.max(
    MIN_MONSTER_PANEL_SCALE,
    Math.min(MAX_MONSTER_PANEL_SCALE, value),
  );
}

export function getMonsterOverlayPositions(): MonsterOverlayPositions {
  return {
    ...DEFAULT_MONSTER_OVERLAY_POSITIONS,
    ...(SETTINGS.monsterMonitor.state.overlayPositions ?? {}),
  };
}

export function getMonsterOverlaySizes(): MonsterOverlaySizes {
  return {
    ...DEFAULT_MONSTER_OVERLAY_SIZES,
    ...(SETTINGS.monsterMonitor.state.overlaySizes ?? {}),
  };
}

export function getMonsterOverlayVisibility() {
  return {
    ...DEFAULT_MONSTER_OVERLAY_VISIBILITY,
    ...(SETTINGS.monsterMonitor.state.overlayVisibility ?? {}),
  };
}

function setMonsterPosition(key: keyof MonsterOverlayPositions, next: Point) {
  SETTINGS.monsterMonitor.state.overlayPositions = {
    ...getMonsterOverlayPositions(),
    [key]: next,
  };
}

function setMonsterScale(key: keyof MonsterOverlaySizes, value: number) {
  SETTINGS.monsterMonitor.state.overlaySizes = {
    ...getMonsterOverlaySizes(),
    [key]: clampPanelScale(value),
  };
}

export function monsterPanelTarget(key: MonsterPanelKey): HudLayoutTarget {
  const { sizeKey, label } = MONSTER_PANELS[key];
  return {
    id: `monster:${key}`,
    layer: "monster",
    get label() {
      return t(label);
    },
    get position() {
      return getMonsterOverlayPositions()[key];
    },
    get size() {
      return scaleSize(getMonsterOverlaySizes()[sizeKey]);
    },
    move: (position) => setMonsterPosition(key, position),
    resize: (value) => setMonsterScale(sizeKey, value),
    reset: () => {
      setMonsterPosition(key, { ...DEFAULT_MONSTER_OVERLAY_POSITIONS[key] });
      setMonsterScale(sizeKey, DEFAULT_MONSTER_OVERLAY_SIZES[sizeKey]);
    },
  };
}

export function monsterBuffPanelTarget(id: string): HudLayoutTarget {
  const panels = () => SETTINGS.monsterMonitor.state.monsterBuffPanels;
  const panel = () => panels().find((p) => p.id === id);
  const patch = (
    changes: Partial<Pick<MonsterBuffPanel, "position" | "scale">>,
  ) => {
    SETTINGS.monsterMonitor.state.monsterBuffPanels = panels().map((p) =>
      p.id === id ? { ...p, ...changes } : p,
    );
  };
  return {
    id: `monster:buff:${id}`,
    layer: "monster",
    get exists() {
      return !!panel();
    },
    get label() {
      return panel()?.name || t("monsterBuffPanel.default");
    },
    get position() {
      return panel()?.position ?? initialBuffPanelPosition(0);
    },
    get size() {
      return scaleSize(panel()?.scale ?? 1);
    },
    move: (position) => patch({ position }),
    resize: (value) => patch({ scale: clampPanelScale(value) }),
    reset: () =>
      patch({
        position: initialBuffPanelPosition(
          panels().findIndex((p) => p.id === id),
        ),
        scale: 1,
      }),
  };
}

function teammateCdSlotLayout() {
  return ensureTeammateCdPanelStyle(
    SETTINGS.monsterMonitor.state.teammateCdPanelStyle,
  ).slots;
}

/** Sets one grid's fine-tune offset (game UI units). */
function setTeammateCdSlotNudge(kind: TeammateCdSlotKind, nudge: Point) {
  const style = ensureTeammateCdPanelStyle(
    SETTINGS.monsterMonitor.state.teammateCdPanelStyle,
  );
  SETTINGS.monsterMonitor.state.teammateCdPanelStyle =
    ensureTeammateCdPanelStyle({
      ...style,
      slots: {
        ...style.slots,
        [kind]: { ...style.slots[kind], nudge: ensureSlotNudge(nudge) },
      },
    });
}

/**
 * The teammate CD grid on the in-game team panel, against `game` (the game
 * window the layout is lined up with). Its position is the first card's
 * top-left plus the fine-tune offset; moving it changes only that offset.
 */
export function teammateCdSlotsTarget(
  kind: TeammateCdSlotKind,
  game: () => LayoutRect,
): HudLayoutTarget {
  return {
    id: `monster:teammateCdSlots:${kind}`,
    layer: "monster",
    get label() {
      return `${t("monsterOverlay.teammateCdGroupTag")} · ${t(
        `monsterOverlay.teammateCd.slotKind.${kind}`,
      )}`;
    },
    get position() {
      return teamPanelAnchor(game(), kind, teammateCdSlotLayout()[kind].nudge);
    },
    get offset() {
      const { nudge } = teammateCdSlotLayout()[kind];
      const s = gameUiScale(game());
      return { x: nudge.x * s, y: nudge.y * s };
    },
    size: null,
    attached: true,
    move: (position) =>
      setTeammateCdSlotNudge(kind, teamPanelNudge(game(), kind, position)),
    resize: () => {},
    reset: () => setTeammateCdSlotNudge(kind, { x: 0, y: 0 }),
  };
}

/** Default text style the monster panels follow. */
export function monsterHudTextStyle() {
  return ensureOverlayTextStyle(SETTINGS.monsterMonitor.state.hudTextStyle);
}

/** A text-row panel's style as drawn: its own (or the one it falls back
 * to), the shared style's sizes while it follows one, then the default text
 * style while it follows that. */
function textRowPanelStyle(panel: TextRowPanel & MonsterTextPanel) {
  return resolvePanelTextStyle(
    followSharedRowStyle(
      resolveMonsterPanelStyle(SETTINGS.monsterMonitor.state, panel),
    ),
    monsterHudTextStyle(),
  );
}

export function teammateCdPanelStyle() {
  return resolvePanelTextStyle(
    ensureTeammateCdPanelStyle(
      SETTINGS.monsterMonitor.state.teammateCdPanelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function monsterSkillPanelStyle() {
  return textRowPanelStyle("monsterSkill");
}

export function entityDurationPanelStyle() {
  return textRowPanelStyle("entityDuration");
}

export function monsterPanelStyle(panel: MonsterBuffPanel) {
  return resolvePanelTextStyle(
    followSharedRowStyle(panel.style),
    monsterHudTextStyle(),
  );
}

export function dbmPanelStyle() {
  return textRowPanelStyle("bossDbm");
}

export function hatePanelStyle() {
  return textRowPanelStyle("hate");
}

export function stunPanelStyle() {
  return textRowPanelStyle("stun");
}

export function hpPanelStyle() {
  return textRowPanelStyle("hp");
}

export function rosterPanelStyle() {
  return textRowPanelStyle("roster");
}

export function teammatePanelStyle() {
  return resolvePanelTextStyle(
    resolveMonsterPanelStyle(SETTINGS.monsterMonitor.state, "teammate"),
    monsterHudTextStyle(),
  );
}

/** Raw per-column color overrides; validated where they are resolved. */
export function teammateBuffColumnStyles() {
  return SETTINGS.monsterMonitor.state.teammateBuffColumnStyles;
}

export function fantasyPanelStyle() {
  return resolvePanelTextStyle(
    resolveMonsterPanelStyle(SETTINGS.monsterMonitor.state, "fantasy"),
    monsterHudTextStyle(),
  );
}

export function resetMonsterOverlayPositions() {
  const state = SETTINGS.monsterMonitor.state;
  state.monsterBuffPanels = state.monsterBuffPanels.map((p, i) => ({
    ...p,
    position: initialBuffPanelPosition(i),
  }));
  SETTINGS.monsterMonitor.state.overlayPositions = {
    ...DEFAULT_MONSTER_OVERLAY_POSITIONS,
  };
  setTeammateCdSlotNudge("five", { x: 0, y: 0 });
  setTeammateCdSlotNudge("twenty", { x: 0, y: 0 });
}

export function resetMonsterOverlaySizes() {
  const state = SETTINGS.monsterMonitor.state;
  state.monsterBuffPanels = state.monsterBuffPanels.map((p) => ({
    ...p,
    scale: 1,
  }));
  SETTINGS.monsterMonitor.state.overlaySizes = {
    ...DEFAULT_MONSTER_OVERLAY_SIZES,
  };
}
