/**
 * @file Where each monster HUD text panel keeps its style, what it falls
 * back to before the player touched it, and how it is normalized. The
 * settings page, the color-scheme actions and the monster overlay all
 * resolve a panel's style here, so they always agree.
 */
import {
  MONSTER_PANEL_STYLE_KEYS,
  type MonsterHudPanel,
} from "./hud-color-schemes";
import {
  ensureTeammatePanelStyle,
  type CustomPanelStyle,
  type RosterPanelStyle,
  type TeammatePanelStyle,
} from "./settings-store";
import type { MonsterDataContent } from "./profile-content";
import {
  normalizeCustomPanelStyle,
  normalizeRosterPanelStyle,
} from "./skill-monitor-normalize";

/** Monster panels drawn with a text panel style (the teammate CD grid has
 * its own kind of style). */
export type MonsterTextPanel = Exclude<MonsterHudPanel, "teammateCd">;

export type MonsterPanelStyleOf<P extends MonsterTextPanel> = P extends "roster"
  ? RosterPanelStyle
  : P extends "teammate"
    ? TeammatePanelStyle
    : CustomPanelStyle;

/** The part of the monster monitor state panel styles are read from. */
export type MonsterStyleSource = Pick<
  MonsterDataContent,
  (typeof MONSTER_PANEL_STYLE_KEYS)[MonsterTextPanel]
>;

function normalizerOf(
  panel: MonsterTextPanel,
): (style: CustomPanelStyle | undefined) => CustomPanelStyle {
  if (panel === "teammate") return ensureTeammatePanelStyle;
  if (panel === "roster") return normalizeRosterPanelStyle;
  return normalizeCustomPanelStyle;
}

/** The style a panel never styled yet starts from: the target buff
 * panel's, except the roster, which grew out of the HP list. */
function fallbackOf(
  state: MonsterStyleSource,
  panel: MonsterTextPanel,
): CustomPanelStyle {
  return panel === "roster" ? state.hpPanelStyle : state.panelStyle;
}

/** `panel`'s style as the HUD draws it (before the default text style). */
export function resolveMonsterPanelStyle<P extends MonsterTextPanel>(
  state: MonsterStyleSource,
  panel: P,
): MonsterPanelStyleOf<P> {
  const own = state[MONSTER_PANEL_STYLE_KEYS[panel]] as
    | CustomPanelStyle
    | undefined;
  return normalizerOf(panel)(
    own ?? fallbackOf(state, panel),
  ) as MonsterPanelStyleOf<P>;
}

/** The state patch that changes `panel`'s style by `patch`. */
export function patchMonsterPanelStyle<P extends MonsterTextPanel>(
  state: MonsterStyleSource,
  panel: P,
  patch: Partial<MonsterPanelStyleOf<P>>,
): Partial<MonsterDataContent> {
  const next = normalizerOf(panel)({
    ...resolveMonsterPanelStyle(state, panel),
    ...patch,
  } as CustomPanelStyle);
  return { [MONSTER_PANEL_STYLE_KEYS[panel]]: next };
}
