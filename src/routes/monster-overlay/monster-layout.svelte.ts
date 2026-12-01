import { t, type MessageKey } from "$lib/i18n/index.svelte";
import { resolvePanelTextStyle } from "$lib/hud-text-style-inheritance";
import {
  SETTINGS,
  ensureOverlayTextStyle,
  ensureTeammateCdPanelStyle,
  ensureTeammatePanelStyle,
  type MonsterOverlayPositions,
  type MonsterOverlaySizes,
  type TeammateCdSlotKind,
} from "$lib/settings-store";
import {
  normalizeCustomPanelStyle,
  normalizeRosterPanelStyle,
} from "$lib/skill-monitor-normalize";
import {
  DEFAULT_MONSTER_OVERLAY_POSITIONS,
  DEFAULT_MONSTER_OVERLAY_SIZES,
  DEFAULT_MONSTER_OVERLAY_VISIBILITY,
  MAX_MONSTER_PANEL_SCALE,
  MIN_MONSTER_PANEL_SCALE,
} from "./monster-constants";
import { scaleSize, type HudLayoutTarget } from "../hud-overlay/layout-target";

type Point = { x: number; y: number };

/**
 * Every scalable monster panel: where it is placed, how it is scaled and
 * what the editor calls it. Adding a panel means adding one row here.
 */
export const MONSTER_PANELS = {
  monsterBuffPanel: {
    sizeKey: "monsterBuffPanelScale",
    label: "monsterOverlay.buffGroupTag",
  },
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

const TEAMMATE_CD_SLOT_POSITION_KEYS = {
  five: "teammateCdSlotsFive",
  twenty: "teammateCdSlotsTwenty",
} as const satisfies Record<TeammateCdSlotKind, keyof MonsterOverlayPositions>;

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

/** First row of a teammate CD grid; only set by dragging it in edit mode. */
export function getTeammateCdSlotsPosition(kind: TeammateCdSlotKind) {
  return getMonsterOverlayPositions()[TEAMMATE_CD_SLOT_POSITION_KEYS[kind]];
}

/** The teammate CD grid beside the in-game team panel: move only. */
export function teammateCdSlotsTarget(
  kind: TeammateCdSlotKind,
): HudLayoutTarget {
  const positionKey = TEAMMATE_CD_SLOT_POSITION_KEYS[kind];
  return {
    id: `monster:${positionKey}`,
    layer: "monster",
    get label() {
      return `${t("monsterOverlay.teammateCdGroupTag")} · ${t(
        `monsterOverlay.teammateCd.slotKind.${kind}`,
      )}`;
    },
    get position() {
      return getTeammateCdSlotsPosition(kind);
    },
    size: null,
    move: (position) => setMonsterPosition(positionKey, position),
    resize: () => {},
    reset: () =>
      setMonsterPosition(positionKey, {
        ...DEFAULT_MONSTER_OVERLAY_POSITIONS[positionKey],
      }),
  };
}

/** Default text style the monster panels follow. */
export function monsterHudTextStyle() {
  return ensureOverlayTextStyle(SETTINGS.monsterMonitor.state.hudTextStyle);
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
  return resolvePanelTextStyle(
    normalizeCustomPanelStyle(
      SETTINGS.monsterMonitor.state.monsterSkillPanelStyle ??
        SETTINGS.monsterMonitor.state.panelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function entityDurationPanelStyle() {
  return resolvePanelTextStyle(
    normalizeCustomPanelStyle(
      SETTINGS.monsterMonitor.state.entityDurationPanelStyle ??
        SETTINGS.monsterMonitor.state.panelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function monsterPanelStyle() {
  return resolvePanelTextStyle(
    normalizeCustomPanelStyle(SETTINGS.monsterMonitor.state.panelStyle),
    monsterHudTextStyle(),
  );
}

export function dbmPanelStyle() {
  return resolvePanelTextStyle(
    normalizeCustomPanelStyle(
      SETTINGS.monsterMonitor.state.bossDbmPanelStyle ??
        SETTINGS.monsterMonitor.state.panelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function hatePanelStyle() {
  return resolvePanelTextStyle(
    normalizeCustomPanelStyle(
      SETTINGS.monsterMonitor.state.hatePanelStyle ??
        SETTINGS.monsterMonitor.state.panelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function stunPanelStyle() {
  return resolvePanelTextStyle(
    normalizeCustomPanelStyle(
      SETTINGS.monsterMonitor.state.stunPanelStyle ??
        SETTINGS.monsterMonitor.state.panelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function hpPanelStyle() {
  return resolvePanelTextStyle(
    normalizeCustomPanelStyle(
      SETTINGS.monsterMonitor.state.hpPanelStyle ??
        SETTINGS.monsterMonitor.state.panelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function rosterPanelStyle() {
  return resolvePanelTextStyle(
    normalizeRosterPanelStyle(
      SETTINGS.monsterMonitor.state.rosterPanelStyle ??
        SETTINGS.monsterMonitor.state.hpPanelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function teammatePanelStyle() {
  return resolvePanelTextStyle(
    ensureTeammatePanelStyle(
      SETTINGS.monsterMonitor.state.teammatePanelStyle ??
        SETTINGS.monsterMonitor.state.panelStyle,
    ),
    monsterHudTextStyle(),
  );
}

/** Raw per-column color overrides; validated where they are resolved. */
export function teammateBuffColumnStyles() {
  return SETTINGS.monsterMonitor.state.teammateBuffColumnStyles;
}

export function fantasyPanelStyle() {
  return resolvePanelTextStyle(
    normalizeCustomPanelStyle(
      SETTINGS.monsterMonitor.state.fantasyPanelStyle ??
        SETTINGS.monsterMonitor.state.panelStyle,
    ),
    monsterHudTextStyle(),
  );
}

export function resetMonsterOverlayPositions() {
  SETTINGS.monsterMonitor.state.overlayPositions = {
    ...DEFAULT_MONSTER_OVERLAY_POSITIONS,
  };
}

export function resetMonsterOverlaySizes() {
  SETTINGS.monsterMonitor.state.overlaySizes = {
    ...DEFAULT_MONSTER_OVERLAY_SIZES,
  };
}
