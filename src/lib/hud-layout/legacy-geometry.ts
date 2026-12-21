/** Boundary for v14 settings and portable profiles. Geometry is separated
 * before a profile enters a shared slot and restored only for interchange. */
import type { Point, CustomPanelStyle } from "../settings-store";
import type { PortableProfiles } from "../share/profile-contract";
import { legacyRowWidth, type RowStyle } from "../hud-text-row";
import { normalizePanel, type Panels, type PanelLayout } from "./model";

export type LayoutProfiles = Omit<PortableProfiles, "live">;

const textPanels = [
  "hp",
  "hate",
  "stun",
  "bossDbm",
  "monsterSkill",
  "entityDuration",
  "roster",
] as const;
const gamePanels = [
  "textBuffPanel",
  "panelAttrGroup",
  "shieldDetailGroup",
  "buffCoverageGroup",
  "resourceGroup",
] as const;
const monsterPanels = [
  "teammateBuffPanel",
  "teammateCdPanel",
  "hatePanel",
  "fantasyPanel",
  "bossDbmPanel",
  "stunPanel",
  "hpPanel",
  "entityDurationPanel",
  "monsterSkillPanel",
  "rosterPanel",
] as const;

/** Walk both directions with the same ids. Only export writes the supplied
 * DTO, and only after making a private copy. */
function visit(
  { skill, monster, damage }: LayoutProfiles,
  styles: readonly RowStyle[],
  read: (id: string, panel: PanelLayout) => PanelLayout | undefined,
  extra: Panels,
) {
  function scaled(
    id: string,
    item: { position?: Point | undefined; scale?: number | undefined },
    style?: CustomPanelStyle,
  ) {
    const panel = read(id, {
      position: item.position,
      scale: item.scale,
      width: style && legacyRowWidth(style, styles),
    });
    if (!panel) return;
    if (panel.position) item.position = panel.position;
    if (panel.scale !== undefined) item.scale = panel.scale;
    if (style) style.rowWidth = panel.width;
  }
  const pos = skill.overlayPositions,
    sizes = skill.overlaySizes;
  for (const name of gamePanels) {
    const key = `${name}Scale` as const;
    const style =
      name === "textBuffPanel" ? skill.textBuffPanelStyle : undefined;
    const p = read("game:" + name, {
      position: pos?.[name],
      scale: sizes?.[key],
      width: style && legacyRowWidth(style, styles),
    });
    if (!p) continue;
    if (pos && p.position) pos[name] = p.position;
    if (sizes && p.scale !== undefined) sizes[key] = p.scale;
    if (style) style.rowWidth = p.width;
  }
  for (const region of skill.skillCdRegions ?? [])
    scaled("game:skillCd:" + region.id, region);
  for (const g of skill.customPanelGroups ?? [])
    scaled("game:customPanel:" + g.id, g, g.style);
  for (const g of [
    ...(skill.buffGroups ?? []),
    skill.individualMonitorAllGroup,
  ]) {
    if (!g) continue;
    const p = read(
      g === skill.individualMonitorAllGroup
        ? "game:individualAllGroup"
        : "game:buffGroup:" + g.id,
      { position: g.position, iconSize: g.iconSize },
    );
    if (p?.position) g.position = p.position;
    if (p?.iconSize !== undefined) g.iconSize = p.iconSize;
  }
  const ids = (prefix: string, ...maps: (object | undefined)[]) =>
    new Set([
      ...maps.flatMap((m) => Object.keys(m ?? {})),
      ...Object.keys(extra)
        .filter((id) => id.startsWith(prefix))
        .map((id) => id.slice(prefix.length)),
    ]);
  for (const key of ids("game:resource:", skill.resourceSectionLayouts)) {
    const s = skill.resourceSectionLayouts?.[key];
    const p = read("game:resource:" + key, {
      position: s?.position,
      scale: s?.scale,
    });
    if (!p) continue;
    const sections = (skill.resourceSectionLayouts ??= {});
    const section = { ...s };
    if (p.position) section.position = p.position;
    else delete section.position;
    if (p.scale !== undefined) section.scale = p.scale;
    else delete section.scale;
    if (Object.keys(section).length) sections[key] = section;
    else delete sections[key];
  }
  for (const type of ["buff", "category"] as const) {
    const prefix = "game:" + type + ":";
    const positions: Record<string, Point | undefined> | undefined =
      type === "buff" ? pos?.iconBuffPositions : pos?.categoryIconPositions;
    const pixels: Record<string, number | undefined> | undefined =
      type === "buff" ? sizes?.iconBuffSizes : sizes?.categoryIconSizes;
    for (const key of ids(prefix, positions, pixels)) {
      const p = read(prefix + key, {
        position: positions?.[key],
        iconSize: pixels?.[key],
      });
      if (!p || !pos || !sizes) continue;
      const at =
        type === "buff"
          ? (pos.iconBuffPositions ??= {})
          : (pos.categoryIconPositions ??= {});
      const size =
        type === "buff"
          ? (sizes.iconBuffSizes ??= {})
          : (sizes.categoryIconSizes ??= {});
      if (p.position) (at as Record<string, Point>)[key] = p.position;
      else delete (at as Record<string, Point>)[key];
      if (p.iconSize !== undefined)
        (size as Record<string, number>)[key] = p.iconSize;
      else delete (size as Record<string, number>)[key];
    }
  }
  for (const key of monsterPanels) {
    const scaleKey = `${key}Scale` as const;
    const styleKey = textPanels.find((name) => key === name + "Panel");
    const style = styleKey ? monster[`${styleKey}PanelStyle`] : undefined;
    const p = read("monster:" + key, {
      position: monster.overlayPositions?.[key],
      scale: monster.overlaySizes?.[scaleKey],
      width: style && legacyRowWidth(style, styles),
    });
    if (!p) continue;
    if (p.position && monster.overlayPositions)
      monster.overlayPositions[key] = p.position;
    if (p.scale !== undefined && monster.overlaySizes)
      monster.overlaySizes[scaleKey] = p.scale;
    if (style) style.rowWidth = p.width;
  }
  for (const panel of monster.monsterBuffPanels ?? [])
    scaled("monster:buff:" + panel.id, panel, panel.style);
  for (const name of ["five", "twenty"] as const) {
    const slot = monster.teammateCdPanelStyle?.slots?.[name];
    if (!slot) continue;
    const p = read("monster:teammateCdSlots:" + name, { nudge: slot.nudge });
    if (p?.nudge) slot.nudge = p.nudge;
  }
  for (const group of damage.groups) {
    const p = read("damage:" + group.id, {
      position: group.layout,
      scale: group.layout?.scale,
    });
    if (p)
      group.layout = {
        ...group.layout,
        ...p.position,
        scale: p.scale ?? group.layout?.scale ?? 1,
      };
  }
}

export function extractPanels(
  set: LayoutProfiles,
  styles: readonly RowStyle[] = [],
): Panels {
  const result: Panels = {};
  visit(
    set,
    styles,
    (id, panel) => {
      result[id] = normalizePanel(panel);
      return undefined;
    },
    {},
  );
  return result;
}
export function withPanels<T extends LayoutProfiles>(
  set: T,
  panels: Panels,
): T {
  const result = JSON.parse(JSON.stringify(set)) as T;
  visit(result, [], (id) => panels[id] && normalizePanel(panels[id]), panels);
  return result;
}
