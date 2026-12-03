/**
 * @file Edits of the character panel (attribute rows) of a skill-monitor
 * profile: which attributes show, in which order and color, and the panel's
 * text style. Pure `profile -> profile` functions.
 */
import { moveWhere, type MoveDirection } from "./list-ops";
import type { PanelTextStyle, SkillMonitorProfile } from "./settings-store";
import {
  ensureOverlaySizes,
  ensurePanelAreaRowOrder,
  ensurePanelAttrs,
} from "./skill-monitor-normalize";

type Profile = SkillMonitorProfile;

/** The panel's style as one object: sizes plus text style. */
export type PanelAttrStyle = PanelTextStyle & {
  gap: number;
  fontSize: number;
  columnGap: number;
};

export function panelAttrStyle(profile: Profile): PanelAttrStyle {
  const sizes = ensureOverlaySizes(profile);
  return {
    ...sizes.panelAttrTextStyle,
    gap: sizes.panelAttrGap,
    fontSize: sizes.panelAttrFontSize,
    columnGap: sizes.panelAttrColumnGap,
  };
}

export function patchPanelAttrStyle(
  profile: Profile,
  patch: Partial<PanelAttrStyle>,
): Profile {
  const sizes = ensureOverlaySizes(profile);
  const { gap, fontSize, columnGap, ...textStyle } = patch;
  return {
    ...profile,
    overlaySizes: {
      ...sizes,
      ...(gap !== undefined ? { panelAttrGap: gap } : {}),
      ...(fontSize !== undefined ? { panelAttrFontSize: fontSize } : {}),
      ...(columnGap !== undefined ? { panelAttrColumnGap: columnGap } : {}),
      panelAttrTextStyle: { ...sizes.panelAttrTextStyle, ...textStyle },
    },
  };
}

/** Shows or hides an attribute; a shown one joins the end of the rows. */
export function setPanelAttrEnabled(
  profile: Profile,
  attrId: number,
  enabled: boolean,
): Profile {
  const attrs = ensurePanelAttrs(profile).map((attr) =>
    attr.attrId === attrId ? { ...attr, enabled } : attr,
  );
  return {
    ...profile,
    monitoredPanelAttrs: attrs,
    panelAreaRowOrder: ensurePanelAreaRowOrder(profile, attrs),
  };
}

export function setPanelAttrColor(
  profile: Profile,
  attrId: number,
  color: string,
): Profile {
  return {
    ...profile,
    monitoredPanelAttrs: ensurePanelAttrs(profile).map((attr) =>
      attr.attrId === attrId ? { ...attr, color } : attr,
    ),
  };
}

export function movePanelAttr(
  profile: Profile,
  attrId: number,
  direction: MoveDirection,
): Profile {
  return {
    ...profile,
    panelAreaRowOrder: moveWhere(
      ensurePanelAreaRowOrder(profile),
      (row) => row.attrId === attrId,
      direction,
    ),
  };
}
