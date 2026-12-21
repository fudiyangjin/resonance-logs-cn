/**
 * @file Singleton items: panel styles, switches and layout. Each takes its
 * field list from the ownership tables, so a field added to a profile and
 * assigned to one of these kinds travels with it without further code.
 */
import * as v from "valibot";
import type { LayoutTransform } from "$lib/hud-layout/transform";
import {
  INDIVIDUAL_ALL_GROUP_POSITION,
  transformBuffGroup,
  transformCustomPanelGroup,
  transformDamageLayout,
  transformMonsterPositions,
  transformMonsterSizes,
  transformOverlayPositions,
  transformOverlaySizes,
  transformResourceSections,
  transformSkillCdRegion,
} from "$lib/hud-layout/walk";
import {
  finiteNumberSchema,
  liveProfileSchema,
  monsterProfileSchema,
  pointSchema,
  skillProfileSchema,
} from "$lib/loadout-import";
import type {
  BuffGroup,
  MonsterOverlayPositions,
  MonsterOverlaySizes,
  OverlayPositions,
  OverlaySizes,
  ResourceSectionOverride,
} from "$lib/settings-store";
import type { SkillDamageLayout } from "$lib/skill-damage-settings";
import {
  assignFields,
  clone,
  defineKind,
  kindTitle,
  pickFields,
  type ItemKind,
} from "../kind";
import {
  DAMAGE_FIELD_OWNER,
  fieldsOwnedBy,
  LIVE_FIELD_OWNER,
  MONSTER_FIELD_OWNER,
  PANEL_ATTR_STYLE_FIELDS,
  SKILL_FIELD_OWNER,
} from "../ownership";
import type { Category, KindId, ProfileSet } from "../types";

type Block = Record<string, unknown>;
type BlockDomain = "skill" | "monster" | "live" | "damage";

/** Valibot's `pick` wants a literal key tuple; the lists here are computed. */
function pickEntries(
  schema: v.ObjectSchema<v.ObjectEntries, undefined>,
  fields: readonly string[],
): v.ObjectEntries {
  return Object.fromEntries(
    fields
      .filter((field) => field in schema.entries)
      .map((field) => [field, withoutDefault(schema.entries[field]!)]),
  );
}

/**
 * An optional profile field stays absent: the profile schemas fill defaults
 * in, but a block that lacks a field must leave it to normalization (which
 * only creates some legacy-optional styles when the profile already has one).
 */
function withoutDefault(
  entry: v.ObjectEntries[string],
): v.ObjectEntries[string] {
  const optional = entry as unknown as {
    type?: string;
    wrapped?: v.GenericSchema;
  };
  return optional.type === "optional" && optional.wrapped
    ? (v.optional(optional.wrapped) as unknown as v.ObjectEntries[string])
    : entry;
}

function pickSchema(
  schema: v.ObjectSchema<v.ObjectEntries, undefined>,
  fields: readonly string[],
): v.GenericSchema<unknown, Block> {
  return v.object(pickEntries(schema, fields)) as unknown as v.GenericSchema<
    unknown,
    Block
  >;
}

type Relayout = (data: Block, t: LayoutTransform) => Block;

function blockKind(
  id: KindId,
  domain: BlockDomain,
  category: Category,
  fields: readonly string[],
  schema: v.GenericSchema<unknown, Block>,
  relayout?: Relayout,
  exported: (data: Block) => Block = (data) => data,
): ItemKind<Block> {
  return defineKind<Block>({
    id,
    version: 1,
    domain,
    category,
    singleton: true,
    ...(relayout ? { relayout } : {}),
    schema,
    list: () => [""],
    extract: (set) => exported(pickFields(set[domain], fields)),
    apply: (set, _key, data) => assignFields(set[domain], data, fields),
    describe: () => ({ title: kindTitle(id) }),
  });
}

const skillObject = skillProfileSchema as unknown as v.ObjectSchema<
  v.ObjectEntries,
  undefined
>;
const monsterObject = monsterProfileSchema as unknown as v.ObjectSchema<
  v.ObjectEntries,
  undefined
>;
const liveObject = liveProfileSchema as unknown as v.ObjectSchema<
  v.ObjectEntries,
  undefined
>;

function skillBlock(
  id: KindId,
  category: Category,
  relayout?: Relayout,
  exported?: (data: Block) => Block,
): ItemKind<Block> {
  const fields = fieldsOwnedBy(SKILL_FIELD_OWNER, id);
  return blockKind(
    id,
    "skill",
    category,
    fields,
    pickSchema(skillObject, fields),
    relayout,
    exported,
  );
}

function monsterBlock(
  id: KindId,
  category: Category,
  relayout?: Relayout,
): ItemKind<Block> {
  const fields = fieldsOwnedBy(MONSTER_FIELD_OWNER, id);
  return blockKind(
    id,
    "monster",
    category,
    fields,
    pickSchema(monsterObject, fields),
    relayout,
  );
}

function liveBlock(id: KindId, category: Category): ItemKind<Block> {
  const fields = fieldsOwnedBy(LIVE_FIELD_OWNER, id);
  return blockKind(
    id,
    "live",
    category,
    fields,
    pickSchema(liveObject, fields),
  );
}

// Blocks that carry screen geometry besides the layout items: what
// `hud-layout/walk.ts` transforms in the same fields of a profile.

export const skillOptionsKind = skillBlock(
  "skill.options",
  "appearance",
  (data, t) => {
    const group = data["individualMonitorAllGroup"] as BuffGroup | null;
    return group
      ? {
          ...data,
          individualMonitorAllGroup: transformBuffGroup(
            group,
            INDIVIDUAL_ALL_GROUP_POSITION,
            t,
          ),
        }
      : data;
  },
  // Apps from before schema v12 require a group's priority list.
  (data) => {
    const group = data["individualMonitorAllGroup"] as BuffGroup | null;
    return group
      ? {
          ...data,
          individualMonitorAllGroup: { ...group, priorityBuffIds: [] },
        }
      : data;
  },
);
const skillStyle = skillBlock("skill.style", "appearance");
export const skillStyleKind = defineKind<Block>({
  ...skillStyle,
  schema: v.object({
    ...pickEntries(
      skillObject,
      fieldsOwnedBy(SKILL_FIELD_OWNER, "skill.style"),
    ),
    overlaySizes: v.optional(
      v.pick(skillProfileSchema.entries.overlaySizes, PANEL_ATTR_STYLE_FIELDS),
    ),
  }),
  extract: (set, key) => ({
    ...skillStyle.extract(set, key),
    overlaySizes: pickFields(set.skill.overlaySizes, PANEL_ATTR_STYLE_FIELDS),
  }),
  apply: (set, key, data, ctx) => {
    skillStyle.apply(set, key, data, ctx);
    Object.assign(set.skill.overlaySizes, clone(data["overlaySizes"] ?? {}));
  },
});
export const skillResourcesKind = skillBlock(
  "skill.resources",
  "appearance",
  (data, t) => {
    const layouts = data["resourceSectionLayouts"] as
      | Record<string, ResourceSectionOverride>
      | undefined;
    return layouts
      ? {
          ...data,
          resourceSectionLayouts: transformResourceSections(layouts, t),
        }
      : data;
  },
);
export const monsterOptionsKind = monsterBlock("monster.options", "appearance");
// The teammate CD grid is placed from the game window, not the author's.
export const monsterStyleKind = monsterBlock("monster.style", "appearance");
export const monsterLayoutKind = monsterBlock(
  "layout.monster",
  "layout",
  (data, t) => ({
    ...data,
    overlayPositions: transformMonsterPositions(
      data["overlayPositions"] as Partial<MonsterOverlayPositions> | undefined,
      t,
    ),
    ...(t.resizes
      ? {
          overlaySizes: transformMonsterSizes(
            data["overlaySizes"] as Partial<MonsterOverlaySizes> | undefined,
            t,
          ),
        }
      : {}),
  }),
);
export const dpsColumnsKind = liveBlock("dps.columns", "appearance");
export const dpsAppearanceKind = liveBlock("dps.appearance", "appearance");
export const dpsGeneralKind = liveBlock("dps.general", "appearance");

const damageOptionFields = fieldsOwnedBy(DAMAGE_FIELD_OWNER, "damage.options");
export const damageOptionsKind = blockKind(
  "damage.options",
  "damage",
  "appearance",
  damageOptionFields,
  v.object({
    enabled: v.optional(v.boolean(), false),
    autoHideInDailyScenes: v.optional(v.boolean(), false),
  }) as unknown as v.GenericSchema<unknown, Block>,
);

// --- Skill monitor layout -------------------------------------------------

const containerScaleSchema = v.object({
  position: pointSchema,
  scale: finiteNumberSchema,
});

type SkillLayout = Block & {
  containers: {
    buffGroups: Record<
      string,
      { position: { x: number; y: number }; iconSize: number }
    >;
    skillCdRegions: Record<
      string,
      { position: { x: number; y: number }; scale: number }
    >;
    customPanelGroups: Record<
      string,
      { position: { x: number; y: number }; scale: number }
    >;
  };
};

const skillLayoutFields = fieldsOwnedBy(SKILL_FIELD_OWNER, "layout.skill");

/** Panel positions and sizes, and those of the containers the target shares
 * with the source (same id), e.g. skill CD region 1. */
export const skillLayoutKind = defineKind<SkillLayout>({
  id: "layout.skill",
  version: 1,
  domain: "skill",
  category: "layout",
  singleton: true,
  schema: v.object({
    ...pickEntries(skillObject, skillLayoutFields),
    containers: v.optional(
      v.object({
        buffGroups: v.record(
          v.string(),
          v.object({ position: pointSchema, iconSize: finiteNumberSchema }),
        ),
        skillCdRegions: v.record(v.string(), containerScaleSchema),
        customPanelGroups: v.record(v.string(), containerScaleSchema),
      }),
      { buffGroups: {}, skillCdRegions: {}, customPanelGroups: {} },
    ),
  } as never) as unknown as v.GenericSchema<unknown, SkillLayout>,
  relayout: (data, t) => {
    const positions = data["overlayPositions"] as
      | Partial<OverlayPositions>
      | undefined;
    const sizes = data["overlaySizes"] as Partial<OverlaySizes> | undefined;
    const each = <C>(items: Record<string, C>, map: (item: C) => C) =>
      Object.fromEntries(
        Object.entries(items).map(([id, item]) => [id, map(item)]),
      );
    const { buffGroups, skillCdRegions, customPanelGroups } = data.containers;
    return {
      ...data,
      overlayPositions: transformOverlayPositions(positions, t),
      ...(t.resizes && sizes
        ? { overlaySizes: transformOverlaySizes(sizes, positions, t) }
        : {}),
      containers: {
        buffGroups: each(buffGroups, (group) =>
          transformBuffGroup(group, group.position, t),
        ),
        skillCdRegions: each(skillCdRegions, (region) =>
          transformSkillCdRegion(region, t),
        ),
        customPanelGroups: each(customPanelGroups, (group) =>
          transformCustomPanelGroup(group, t),
        ),
      },
    };
  },
  list: () => [""],
  extract: (set) => ({
    ...pickFields(set.skill, skillLayoutFields),
    containers: {
      buffGroups: Object.fromEntries(
        (set.skill.buffGroups ?? []).map((group) => [
          group.id,
          { position: clone(group.position), iconSize: group.iconSize },
        ]),
      ),
      skillCdRegions: Object.fromEntries(
        (set.skill.skillCdRegions ?? []).map((region) => [
          region.id,
          { position: clone(region.position), scale: region.scale },
        ]),
      ),
      customPanelGroups: Object.fromEntries(
        (set.skill.customPanelGroups ?? []).map((group) => [
          group.id,
          { position: clone(group.position), scale: group.scale },
        ]),
      ),
    },
  }),
  apply: (set, _key, data) => {
    const style = pickFields(set.skill.overlaySizes, PANEL_ATTR_STYLE_FIELDS);
    assignFields(set.skill, data, skillLayoutFields);
    Object.assign(set.skill.overlaySizes, style);
    const containers = data.containers;
    for (const group of set.skill.buffGroups ?? []) {
      const layout = containers.buffGroups[group.id];
      if (layout) Object.assign(group, clone(layout));
    }
    for (const region of set.skill.skillCdRegions ?? []) {
      const layout = containers.skillCdRegions[region.id];
      if (layout) Object.assign(region, clone(layout));
    }
    for (const group of set.skill.customPanelGroups ?? []) {
      const layout = containers.customPanelGroups[group.id];
      if (layout) Object.assign(group, clone(layout));
    }
  },
  describe: () => ({ title: kindTitle("layout.skill") }),
});

// --- Skill damage layout --------------------------------------------------

type DamageLayout = Record<string, SkillDamageLayout>;

export const damageLayoutKind = defineKind<DamageLayout>({
  id: "layout.damage",
  version: 1,
  domain: "damage",
  category: "layout",
  singleton: true,
  schema: v.record(
    v.string(),
    v.object({
      x: finiteNumberSchema,
      y: finiteNumberSchema,
      scale: finiteNumberSchema,
    }),
  ),
  relayout: (data, t) =>
    Object.fromEntries(
      Object.entries(data).map(([id, layout]) => [
        id,
        transformDamageLayout(layout, t),
      ]),
    ),
  list: () => [""],
  extract: (set: ProfileSet) =>
    Object.fromEntries(
      set.damage.groups.map((group) => [group.id, clone(group.layout)]),
    ),
  apply: (set, _key, data) => {
    for (const group of set.damage.groups) {
      const layout = data[group.id];
      if (layout) group.layout = clone(layout);
    }
  },
  describe: () => ({ title: kindTitle("layout.damage") }),
});
