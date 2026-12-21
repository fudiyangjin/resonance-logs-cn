/**
 * @file The HUD text panels' shadow / background can follow their page's
 * default text style (`followBase`). The skill panels follow the profile's
 * `overlayTextStyle`; the monster panels follow `hudTextStyle`.
 *
 * `followBase` is written explicitly where data enters the store (the
 * schema-v10 migration and every import): a panel follows exactly when its
 * own values already equal the default, so adopting never changes what the
 * HUD draws. At runtime a missing flag means "keeps its own style".
 */
import type { OverlayTextStyle, PanelTextStyle } from "$lib/settings-store";
import type {
  MonsterDataContent,
  SkillProfileContent,
} from "./profile-content";

const DEFAULT_TEXT_STYLE: OverlayTextStyle = {
  textShadowEnabled: true,
  backgroundEnabled: false,
  backgroundOpacity: 0.76,
};

type TextStyleLike = Partial<PanelTextStyle> | null | undefined;

function textOf(style: TextStyleLike): OverlayTextStyle {
  return {
    textShadowEnabled:
      style?.textShadowEnabled ?? DEFAULT_TEXT_STYLE.textShadowEnabled,
    backgroundEnabled:
      style?.backgroundEnabled ?? DEFAULT_TEXT_STYLE.backgroundEnabled,
    backgroundOpacity: Number(
      style?.backgroundOpacity ?? DEFAULT_TEXT_STYLE.backgroundOpacity,
    ),
  };
}

export function sameTextStyle(a: TextStyleLike, b: TextStyleLike): boolean {
  const left = textOf(a);
  const right = textOf(b);
  return (
    left.textShadowEnabled === right.textShadowEnabled &&
    left.backgroundEnabled === right.backgroundEnabled &&
    Math.abs(left.backgroundOpacity - right.backgroundOpacity) < 1e-9
  );
}

/** What a panel draws: its own style, or the default while following. */
export function resolvePanelTextStyle<T extends PanelTextStyle>(
  style: T,
  base: OverlayTextStyle,
): T {
  if (!style.followBase) return style;
  return {
    ...style,
    textShadowEnabled: base.textShadowEnabled,
    backgroundEnabled: base.backgroundEnabled,
    backgroundOpacity: base.backgroundOpacity,
  };
}

/** Sets a missing `followBase`: follow when the panel already looks like `base`. */
function adopt<T extends TextStyleLike>(style: T, base: OverlayTextStyle): T {
  if (!style || typeof style.followBase === "boolean") return style;
  return { ...style, followBase: sameTextStyle(style, base) };
}

/** The most common text style among `styles` (ties: first seen). */
export function mostCommonTextStyle(
  styles: readonly TextStyleLike[],
): OverlayTextStyle {
  const counts: { style: OverlayTextStyle; count: number }[] = [];
  for (const style of styles) {
    if (!style) continue;
    const entry = counts.find((item) => sameTextStyle(item.style, style));
    if (entry) entry.count += 1;
    else counts.push({ style: textOf(style), count: 1 });
  }
  let best: { style: OverlayTextStyle; count: number } | undefined;
  for (const entry of counts) {
    if (!best || entry.count > best.count) best = entry;
  }
  return best ? best.style : { ...DEFAULT_TEXT_STYLE };
}

type SkillTextPanels = Pick<
  SkillProfileContent,
  | "overlayTextStyle"
  | "textBuffPanelStyle"
  | "buffCoverageStyle"
  | "shieldDetailStyle"
  | "overlaySizes"
  | "customPanelGroups"
>;

/** Writes `followBase` on a skill profile's text panels that lack it. */
export function adoptSkillTextStyles<T extends Partial<SkillTextPanels>>(
  profile: T,
): T {
  const base = textOf(profile.overlayTextStyle);
  const next: T = { ...profile };
  if (profile.textBuffPanelStyle) {
    next.textBuffPanelStyle = adopt(profile.textBuffPanelStyle, base);
  }
  if (profile.buffCoverageStyle) {
    next.buffCoverageStyle = adopt(profile.buffCoverageStyle, base);
  }
  if (profile.shieldDetailStyle) {
    next.shieldDetailStyle = adopt(profile.shieldDetailStyle, base);
  }
  if (profile.overlaySizes?.panelAttrTextStyle) {
    next.overlaySizes = {
      ...profile.overlaySizes,
      panelAttrTextStyle: adopt(profile.overlaySizes.panelAttrTextStyle, base),
    };
  }
  if (Array.isArray(profile.customPanelGroups)) {
    next.customPanelGroups = profile.customPanelGroups.map((group) =>
      group?.style ? { ...group, style: adopt(group.style, base) } : group,
    );
  }
  return next;
}

export const MONSTER_TEXT_PANEL_KEYS = [
  "panelStyle",
  "teammatePanelStyle",
  "teammateCdPanelStyle",
  "hatePanelStyle",
  "fantasyPanelStyle",
  "bossDbmPanelStyle",
  "stunPanelStyle",
  "hpPanelStyle",
  "entityDurationPanelStyle",
  "monsterSkillPanelStyle",
  "rosterPanelStyle",
] as const satisfies readonly (keyof MonsterDataContent)[];

/**
 * Gives a monster profile its default text style (the most common one among
 * its panels when it has none) and writes `followBase` where missing.
 */
export function adoptMonsterTextStyles<T extends Partial<MonsterDataContent>>(
  profile: T,
): T {
  const panels = MONSTER_TEXT_PANEL_KEYS.map(
    (key) => profile[key] as TextStyleLike,
  );
  const base = profile.hudTextStyle
    ? textOf(profile.hudTextStyle)
    : mostCommonTextStyle(panels);
  const next: T = { ...profile, hudTextStyle: base };
  if (profile.monsterBuffPanels)
    next.monsterBuffPanels = profile.monsterBuffPanels.map((p) => ({
      ...p,
      style: adopt(p.style, base),
    }));
  for (const key of MONSTER_TEXT_PANEL_KEYS) {
    const style = profile[key] as TextStyleLike;
    if (style) (next as Record<string, unknown>)[key] = adopt(style, base);
  }
  return next;
}
