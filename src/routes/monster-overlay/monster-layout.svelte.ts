import { initialBuffPanelPosition } from "$lib/monster-buff-panels";
import type { MonsterBuffContent } from "$lib/profile-content";
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import {
  resolveMonsterPanelStyle,
  type MonsterTextPanel,
} from "$lib/monster-panel-styles";
import type { TextRowPanel } from "$lib/hud-text-row";
import { panelRowStyle } from "$lib/row-styles.svelte";
import {
  clearPanel,
  patchPanel,
  readPanel,
  resetLayer,
} from "$lib/hud-layout/layouts.svelte";
import { resolvePanelTextStyle } from "$lib/hud-text-style-inheritance";
import {
  SETTINGS,
  ensureOverlayTextStyle,
  ensureTeammateCdPanelStyle,
  ensureSlotNudge,
  TEAMMATE_CD_SLOT_KINDS,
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
import {
  GAME_UI_HEIGHT,
  GAME_UI_WIDTH,
  gameUiScale,
  type LayoutRect,
} from "$lib/hud-layout/transform";
import { teamPanelGame } from "./team-panel-frame.svelte";
import { teamPanelAnchor, teamPanelNudge } from "./team-panel-geometry";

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

export function getMonsterOverlayVisibility() {
  return {
    ...DEFAULT_MONSTER_OVERLAY_VISIBILITY,
    ...(SETTINGS.monsterMonitor.state.overlayVisibility ?? {}),
  };
}

export function monsterPanelTarget(key: MonsterPanelKey): HudLayoutTarget {
  const { sizeKey, label } = MONSTER_PANELS[key];
  const id = `monster:${key}`;
  return {
    id,
    layer: "monster",
    get label() {
      return t(label);
    },
    get position() {
      return readPanel(id).position ?? DEFAULT_MONSTER_OVERLAY_POSITIONS[key];
    },
    get size() {
      return scaleSize(
        readPanel(id).scale ?? DEFAULT_MONSTER_OVERLAY_SIZES[sizeKey],
      );
    },
    move: (position) => patchPanel(id, { position }),
    resize: (value) => patchPanel(id, { scale: clampPanelScale(value) }),
    reset: () => clearPanel(id),
  };
}

export function monsterBuffPanelTarget(panelId: string): HudLayoutTarget {
  const id = `monster:buff:${panelId}`;
  const panels = () => SETTINGS.monsterMonitor.state.monsterBuffPanels;
  const index = () => panels().findIndex((p) => p.id === panelId);
  return {
    id,
    layer: "monster",
    get label() {
      return panels()[index()]?.name || t("monsterBuffPanel.default");
    },
    get position() {
      return (
        readPanel(id).position ?? initialBuffPanelPosition(Math.max(0, index()))
      );
    },
    get size() {
      return scaleSize(readPanel(id).scale ?? 1);
    },
    move: (position) => patchPanel(id, { position }),
    resize: (value) => patchPanel(id, { scale: clampPanelScale(value) }),
    reset: () => clearPanel(id),
  };
}

const NO_GAME: LayoutRect = {
  left: 0,
  top: 0,
  width: GAME_UI_WIDTH,
  height: GAME_UI_HEIGHT,
};

/**
 * The teammate CD grid on the in-game team panel, against `game` (the game
 * window the layout is lined up with). Its position is the first card's
 * top-left plus the fine-tune offset; moving it changes only that offset.
 */
export function teammateCdSlotsTarget(
  kind: TeammateCdSlotKind,
  game: () => LayoutRect = () => teamPanelGame() ?? NO_GAME,
): HudLayoutTarget {
  const id = `monster:teammateCdSlots:${kind}`;
  const nudge = () => ensureSlotNudge(readPanel(id).nudge);
  return {
    id,
    layer: "monster",
    get label() {
      return `${t("monsterOverlay.teammateCdGroupTag")} · ${t(
        `monsterOverlay.teammateCd.slotKind.${kind}`,
      )}`;
    },
    get position() {
      return teamPanelAnchor(game(), kind, nudge());
    },
    get offset() {
      const { x, y } = nudge();
      const s = gameUiScale(game());
      return { x: x * s, y: y * s };
    },
    size: null,
    attached: true,
    move: (position) =>
      patchPanel(id, {
        nudge: ensureSlotNudge(teamPanelNudge(game(), kind, position)),
      }),
    resize: () => {},
    reset: () => clearPanel(id),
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
    panelRowStyle(
      resolveMonsterPanelStyle(SETTINGS.monsterMonitor.state, panel),
      `monster:${panel}Panel`,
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

export function monsterPanelStyle(panel: MonsterBuffContent) {
  return resolvePanelTextStyle(
    panelRowStyle(panel.style, `monster:buff:${panel.id}`),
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

/** Include disabled panels so they stay aligned when enabled again. */
export function monsterLayoutTargets(): HudLayoutTarget[] {
  return [
    ...(Object.keys(MONSTER_PANELS) as MonsterPanelKey[]).map(
      monsterPanelTarget,
    ),
    ...SETTINGS.monsterMonitor.state.monsterBuffPanels.map((panel) =>
      monsterBuffPanelTarget(panel.id),
    ),
    ...TEAMMATE_CD_SLOT_KINDS.map((kind) => teammateCdSlotsTarget(kind)),
  ];
}

export function resetMonsterOverlayPositions() {
  resetLayer("monster", "position");
}

export function resetMonsterOverlaySizes() {
  resetLayer("monster", "size");
}
