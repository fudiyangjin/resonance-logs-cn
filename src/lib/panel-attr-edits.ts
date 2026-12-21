import type { SkillProfileContent } from "$lib/profile-content";
/**
 * @file Edits of the character panel (attribute rows) of a skill-monitor
 * profile: which attributes show, in which order and color, and the panel's
 * text style. Pure `profile -> profile` functions.
 */
import { moveWhere } from "./list-ops";
import type { PanelTextStyle } from "./settings-store";
import {
  DEFAULT_OVERLAY_SIZES,
  ensureAttributeStyle,
  ensurePanelAreaRowOrder,
  ensurePanelAttrs,
} from "./skill-monitor-normalize";

type Profile = SkillProfileContent;

/** The panel's style as one object: sizes plus text style. */
export type PanelAttrStyle = PanelTextStyle & {
  gap: number;
  fontSize: number;
  columnGap: number;
};

export function panelAttrStyle(profile: Profile | null): PanelAttrStyle {
  const sizes = profile
    ? ensureAttributeStyle(profile.overlaySizes)
    : DEFAULT_OVERLAY_SIZES;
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
  const sizes = ensureAttributeStyle(profile.overlaySizes);
  const { gap, fontSize, columnGap, ...textStyle } = patch;
  return {
    ...profile,
    overlaySizes: {
      ...profile.overlaySizes,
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
  to: number,
): Profile {
  return {
    ...profile,
    panelAreaRowOrder: moveWhere(
      ensurePanelAreaRowOrder(profile),
      (row) => row.attrId === attrId,
      to,
    ),
  };
}
