/**
 * @file The text-row panel styles a profile stores, walked with the panel
 * each belongs to: for the shared row styles they may follow (`rowStyleId`:
 * counting a style's panels, turning references into plain values when
 * exporting or deleting a style) and for migrating their sizes.
 *
 * Only stored styles are walked: a monster panel without a style of its own
 * draws the monster buff panel's, reference included.
 */
import { MONSTER_PANEL_STYLE_KEYS } from "./hud-color-schemes";
import {
  adoptRowWidthFromGap,
  detachRowStyle,
  type RowStyle,
  type TextRowPanel,
} from "./hud-text-row";
import type { CustomPanelStyle } from "./settings-store";
import type {
  MonsterDataContent,
  SkillProfileContent,
} from "./profile-content";

/** A change of one panel style that keeps its exact type. */
export type RowStyleMap = <T extends CustomPanelStyle>(
  style: T,
  panel: TextRowPanel,
) => T;

/** The monster text-row panels, each with where it keeps its style. */
const MONSTER_ROW_PANELS = [
  "monsterBuff",
  "bossDbm",
  "entityDuration",
  "monsterSkill",
  "hate",
  "hp",
  "stun",
  "roster",
] as const satisfies readonly TextRowPanel[];
const MONSTER_ROW_STYLE_KEYS = MONSTER_ROW_PANELS.map(
  (panel) => [panel, MONSTER_PANEL_STYLE_KEYS[panel]] as const,
);

type SkillRowStyles = Pick<
  SkillProfileContent,
  "customPanelGroups" | "textBuffPanelStyle"
>;
type MonsterRowStyles = Partial<
  Pick<
    MonsterDataContent,
    | "monsterBuffPanels"
    | (typeof MONSTER_PANEL_STYLE_KEYS)[(typeof MONSTER_ROW_PANELS)[number]]
  >
>;

/** `profile` with `map` applied to each text-row panel style it stores. */
export function mapSkillRowStyles<P extends SkillRowStyles>(
  profile: P,
  map: RowStyleMap,
): P {
  const next = { ...profile };
  if (profile.customPanelGroups) {
    // Raw data may predate group styles (`customPanelStyle` fallback).
    next.customPanelGroups = profile.customPanelGroups.map((group) => {
      if (!group.style) return group;
      const style = map(group.style, "customGroup");
      // A ring's label size stays local even when exporting a shared row style.
      return {
        ...group,
        style:
          group.appearance === "ring"
            ? { ...style, fontSize: group.style.fontSize }
            : style,
      };
    });
  }
  if (profile.textBuffPanelStyle) {
    next.textBuffPanelStyle = map(profile.textBuffPanelStyle, "textBuff");
  }
  return next;
}

/** Only the monster text-row panel styles of `data`, for a state patch. */
export function pickMonsterRowStyles(data: MonsterRowStyles): MonsterRowStyles {
  const result: MonsterRowStyles = {};
  if (data.monsterBuffPanels) result.monsterBuffPanels = data.monsterBuffPanels;
  for (const [, key] of MONSTER_ROW_STYLE_KEYS) {
    if (data[key]) result[key] = data[key];
  }
  return result;
}

/** `data` with `map` applied to each monster text-row panel style. */
export function mapMonsterRowStyles<D extends MonsterRowStyles>(
  data: D,
  map: RowStyleMap,
): D {
  const next: MonsterRowStyles = { ...data };
  if (data.monsterBuffPanels)
    next.monsterBuffPanels = data.monsterBuffPanels.map((p) => ({
      ...p,
      style: map(p.style, "monsterBuff"),
    }));
  for (const [panel, key] of MONSTER_ROW_STYLE_KEYS) {
    const style = next[key];
    if (style) next[key] = map(style, panel);
  }
  return next as D;
}

/** The shared style each stored panel style follows, one entry per panel. */
export function rowStyleRefsOf(
  skill: SkillRowStyles | null,
  monster: MonsterRowStyles | null,
): string[] {
  const ids: string[] = [];
  const collect: RowStyleMap = (style) => {
    if (style.rowStyleId) ids.push(style.rowStyleId);
    return style;
  };
  if (skill) mapSkillRowStyles(skill, collect);
  if (monster) {
    const source = { ...monster };
    if (source.monsterBuffPanels) delete source.panelStyle;
    mapMonsterRowStyles(source, collect);
  }
  return ids;
}

/** A map that makes the panels following `id` (every shared style when
 * `id` is omitted) keep their look on their own. */
export function detachRowStyles(
  styles: readonly RowStyle[],
  id?: string,
): RowStyleMap {
  return (style) =>
    style.rowStyleId !== undefined &&
    (id === undefined || style.rowStyleId === id)
      ? detachRowStyle(style, styles)
      : style;
}

/** Panels widened by a large name–value gap before panels had a width get
 * that width (`adoptRowWidthFromGap`). */
export const adoptRowWidthsFromGaps: RowStyleMap = (style, panel) =>
  adoptRowWidthFromGap(style, panel);
