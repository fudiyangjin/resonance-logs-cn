/** Runtime profiles own content and presentation only. The legacy wire shape
 * is accepted at ingestion, never exposed by the live monitoring store. */
import type {
  SkillMonitorProfile,
  MonsterMonitorProfileData,
  MonsterMonitorState,
  MonitoringSettingsState,
  OverlaySizes,
  BuffGroup,
  CustomPanelGroup,
  TeammateCdPanelStyle,
  TeammateCdSlotLayout,
  SkillMonitorState,
} from "./settings-store";
import type { SkillCdContent } from "./skill-cd-layout";
import type { MonsterBuffPanel } from "./monster-buff-panels";
import type { DamageStateContent } from "./skill-damage-settings";

type Replace<T, Changes> = Omit<T, keyof Changes> & Changes;
type TextPanel<T extends { style: object }> = Omit<
  T,
  "position" | "scale" | "style"
> & { style: Omit<T["style"], "rowWidth"> };
export type BuffGroupContent = Omit<BuffGroup, "position" | "iconSize">;
export type { SkillCdContent };
export type CustomPanelContent = TextPanel<CustomPanelGroup>;
export type AttributeStyle = Pick<
  OverlaySizes,
  | "panelAttrGap"
  | "panelAttrColumnGap"
  | "panelAttrTextStyle"
  | "panelAttrFontSize"
>;
export type SkillProfileContent = Replace<
  Omit<SkillMonitorProfile, "overlayPositions">,
  {
    overlaySizes: AttributeStyle;
    skillCdRegions?: SkillCdContent[];
    buffGroups: BuffGroupContent[];
    individualMonitorAllGroup?: BuffGroupContent | null;
    customPanelGroups?: CustomPanelContent[];
    resourceSectionLayouts?: Record<string, { visible?: boolean }>;
    customPanelStyle?: Omit<
      NonNullable<SkillMonitorProfile["customPanelStyle"]>,
      "rowWidth"
    >;
    textBuffPanelStyle?: Omit<
      NonNullable<SkillMonitorProfile["textBuffPanelStyle"]>,
      "rowWidth"
    >;
  }
>;
export type MonsterBuffContent = TextPanel<MonsterBuffPanel>;
export type TeamSlotContent = Replace<
  TeammateCdSlotLayout,
  { [K in "five" | "twenty"]: Omit<TeammateCdSlotLayout[K], "nudge"> }
>;
export type TeamStyleContent = Replace<
  TeammateCdPanelStyle,
  { slots: TeamSlotContent }
>;
const textPanels = [
  "hp",
  "hate",
  "stun",
  "bossDbm",
  "monsterSkill",
  "entityDuration",
  "roster",
] as const;
type RowKey =
  | "panelStyle"
  | "hpPanelStyle"
  | "hatePanelStyle"
  | "stunPanelStyle"
  | "bossDbmPanelStyle"
  | "entityDurationPanelStyle"
  | "monsterSkillPanelStyle"
  | "rosterPanelStyle";
export type MonsterDataContent = Replace<
  Omit<MonsterMonitorProfileData, "overlayPositions" | "overlaySizes">,
  {
    monsterBuffPanels: MonsterBuffContent[];
    teammateCdPanelStyle: TeamStyleContent;
  } & { [K in RowKey]: Omit<MonsterMonitorProfileData[K], "rowWidth"> }
>;
export type MonsterProfileContent = MonsterDataContent & {
  id: string;
  name: string;
};
export type MonsterStateContent = Omit<
  MonsterMonitorState,
  keyof MonsterMonitorProfileData | "profiles"
> &
  MonsterDataContent & { profiles: MonsterProfileContent[] };
export type MonitoringContent = Replace<
  MonitoringSettingsState,
  {
    skillMonitor: Replace<
      SkillMonitorState,
      { profiles: SkillProfileContent[] }
    >;
    monsterMonitor: MonsterStateContent;
    skillDamage: DamageStateContent;
  }
>;
function without<T extends object, K extends string>(
  source: T,
  ...keys: K[]
): Omit<T, K> {
  const copy = { ...source };
  for (const key of keys) Reflect.deleteProperty(copy, key);
  return copy;
}
export function skillContent(source: SkillProfileContent): SkillProfileContent;
export function skillContent(
  source: Omit<SkillMonitorProfile, "id">,
): Omit<SkillProfileContent, "id">;
export function skillContent(
  source: Partial<SkillMonitorProfile>,
): Partial<SkillProfileContent>;
export function skillContent(
  source: Partial<SkillProfileContent>,
): Partial<SkillProfileContent> {
  const result: Partial<SkillProfileContent> = without(
    source,
    "overlayPositions",
  );
  if (source.overlaySizes) {
    const {
      panelAttrGap,
      panelAttrColumnGap,
      panelAttrTextStyle,
      panelAttrFontSize,
    } = source.overlaySizes;
    result.overlaySizes = {
      panelAttrGap,
      panelAttrColumnGap,
      panelAttrTextStyle,
      panelAttrFontSize,
    };
  }
  if (source.textBuffPanelStyle)
    result.textBuffPanelStyle = without(source.textBuffPanelStyle, "rowWidth");
  if (source.customPanelStyle)
    result.customPanelStyle = without(source.customPanelStyle, "rowWidth");
  if (source.buffGroups)
    result.buffGroups = source.buffGroups.map((g) =>
      without(g, "position", "iconSize"),
    );
  if (source.individualMonitorAllGroup)
    result.individualMonitorAllGroup = without(
      source.individualMonitorAllGroup,
      "position",
      "iconSize",
    );
  if (source.skillCdRegions)
    result.skillCdRegions = source.skillCdRegions.map((r) =>
      without(r, "position", "scale"),
    );
  if (source.customPanelGroups)
    result.customPanelGroups = source.customPanelGroups.map((g) => ({
      ...without(g, "position", "scale"),
      style: g.style && without(g.style, "rowWidth"),
    }));
  if (source.resourceSectionLayouts) {
    const sections: Record<string, { visible: boolean }> = {};
    for (const [key, s] of Object.entries(source.resourceSectionLayouts))
      if (s.visible !== undefined) sections[key] = { visible: s.visible };
    if (Object.keys(sections).length) result.resourceSectionLayouts = sections;
    else delete result.resourceSectionLayouts;
  }
  return result;
}
export function monsterContent(
  source: MonsterStateContent,
): MonsterStateContent;
export function monsterContent(
  source: MonsterProfileContent,
): MonsterProfileContent;
export function monsterContent(source: MonsterDataContent): MonsterDataContent;
export function monsterContent(
  source: Partial<MonsterStateContent>,
): Partial<MonsterStateContent>;
export function monsterContent(
  source: Partial<MonsterDataContent>,
): Partial<MonsterDataContent> {
  const result: Partial<MonsterDataContent> = without(
    source,
    "overlayPositions",
    "overlaySizes",
  );
  if (source.monsterBuffPanels)
    result.monsterBuffPanels = source.monsterBuffPanels.map((p) => ({
      ...without(p, "position", "scale"),
      style: p.style && without(p.style, "rowWidth"),
    }));
  if (source.panelStyle)
    result.panelStyle = without(source.panelStyle, "rowWidth");
  for (const name of textPanels) {
    const key = `${name}PanelStyle` as const;
    const style = source[key];
    if (style) Object.assign(result, { [key]: without(style, "rowWidth") });
  }
  const style = source.teammateCdPanelStyle;
  if (style?.slots) {
    const { five, twenty } = style.slots;
    result.teammateCdPanelStyle = {
      ...style,
      slots: {
        ...style.slots,
        five: without(five, "nudge"),
        twenty: without(twenty, "nudge"),
      },
    };
  }
  return result;
}
