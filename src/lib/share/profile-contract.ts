/**
 * Complete, portable profiles used by loadout files, presets and share
 * items. A local profile slot can omit geometry. Here the loadout has
 * already supplied it, with the same optional fields as earlier files.
 * Keep content fields tied to their domain types and list the geometry
 * explicitly so storage changes cannot silently weaken the file contract.
 */
import type { MonsterBuffPanel } from "$lib/monster-buff-panels";
import type {
  BuffGroup,
  CustomPanelGroup,
  CustomPanelStyle,
  LiveMeterProfileData,
  MonsterMonitorProfileData,
  MonsterOverlayPositions,
  MonsterOverlaySizes,
  OverlayPositions,
  OverlaySizes,
  Point,
  SkillMonitorProfile,
  TeammateCdPanelStyle,
  TeammateCdSlotLayout,
  TextBuffPanelStyle,
} from "$lib/settings-store";
import type { SkillCdRegion } from "$lib/skill-cd-layout";
import type {
  SkillDamageGroup,
  SkillDamageLayout,
  SkillDamageProfileData,
} from "$lib/skill-damage-settings";

type WithFields<T, Fields> = Omit<T, keyof Fields> & Fields;
type Scaled = { position: Point; scale: number };
type WithWidth<T> = WithFields<T, { rowWidth?: number | undefined }>;
type Grid = WithFields<BuffGroup, { position: Point; iconSize: number }>;
type TextPanel<T> = WithFields<
  T,
  Scaled & { style: WithWidth<CustomPanelStyle> }
>;

type Skill = WithFields<
  Omit<SkillMonitorProfile, "id">,
  {
    overlayPositions: OverlayPositions;
    overlaySizes: OverlaySizes;
    skillCdRegions?: WithFields<SkillCdRegion, Scaled>[];
    buffGroups: Grid[];
    individualMonitorAllGroup?: Grid | null;
    customPanelGroups?: TextPanel<CustomPanelGroup>[];
    customPanelStyle?: WithWidth<CustomPanelStyle>;
    textBuffPanelStyle?: WithWidth<TextBuffPanelStyle>;
    /** An absent position or scale inherits from the resource group. */
    resourceSectionLayouts?: Record<
      string,
      Partial<Scaled & { visible: boolean }>
    >;
  }
>;

type SlotLayout = WithFields<
  TeammateCdSlotLayout,
  {
    [K in "five" | "twenty"]: WithFields<
      TeammateCdSlotLayout[K],
      { nudge: Point }
    >;
  }
>;
type MonsterRows =
  | "panelStyle"
  | "hpPanelStyle"
  | "hatePanelStyle"
  | "stunPanelStyle"
  | "bossDbmPanelStyle"
  | "entityDurationPanelStyle"
  | "monsterSkillPanelStyle"
  | "rosterPanelStyle";
type Monster = WithFields<
  MonsterMonitorProfileData,
  {
    overlayPositions: MonsterOverlayPositions;
    overlaySizes: MonsterOverlaySizes;
    monsterBuffPanels: TextPanel<MonsterBuffPanel>[];
    teammateCdPanelStyle: WithFields<
      TeammateCdPanelStyle,
      { slots: SlotLayout }
    >;
  } & { [K in MonsterRows]: WithWidth<MonsterMonitorProfileData[K]> }
>;

/** The item format omits monster and DPS profile names. The v2 file adds
 * those names back and can predate damage profiles altogether. */
export type PortableProfiles = {
  skill: Skill;
  monster: Monster;
  live: LiveMeterProfileData;
  damage: WithFields<
    SkillDamageProfileData,
    {
      groups: WithFields<SkillDamageGroup, { layout: SkillDamageLayout }>[];
    }
  >;
};
