/**
 * @file Skill monitor items: skill cooldowns and their regions, panel
 * attributes and counters.
 */
import * as v from "valibot";
import { transformSkillCdRegion } from "$lib/hud-layout/walk";
import {
  counterVoiceConfigMapSchema,
  finiteNumberSchema,
  panelAttrSchema,
  pointSchema,
  skillVoiceConfigSchema,
  userCounterRuleSchema,
} from "$lib/loadout-import";
import {
  AVAILABLE_PANEL_ATTRS,
  type CounterVoiceConfigMap,
  type PanelAttrConfig,
  type SkillVoiceConfig,
  type UserCounterRule,
} from "$lib/settings-store";
import {
  isSkillCdPositionInBounds,
  MAX_MONITORED_SKILLS,
  MAX_SKILL_CD_REGIONS,
  skillCdAt,
  type SkillCdPosition,
} from "$lib/skill-cd-layout";
import {
  clone,
  defineKind,
  indexOrNull,
  nullable,
  setRecord,
  uniqueKeys,
} from "../kind";
import {
  className,
  panelAttrName,
  presetCounterName,
  skillClassKey,
  skillName,
} from "../names";
import { refId } from "../types";

const rankSchema = nullable(v.pipe(v.number(), v.integer(), v.minValue(0)));

// --- Skill cooldowns --------------------------------------------------------

type SkillCd = {
  /** Rank in `monitoredSkillIds`; `null` when only a voice binding exists. */
  monitored: number | null;
  regionId: string | null;
  cell: SkillCdPosition | null;
  voice: SkillVoiceConfig | null;
};

export const skillCdKind = defineKind<SkillCd>({
  id: "skill.cd",
  version: 1,
  domain: "skill",
  category: "content",
  singleton: false,
  schema: v.object({
    monitored: rankSchema,
    regionId: nullable(v.string()),
    cell: nullable(
      v.object({
        row: v.pipe(v.number(), v.integer(), v.minValue(0)),
        column: v.pipe(v.number(), v.integer(), v.minValue(0)),
      }),
    ),
    voice: nullable(skillVoiceConfigSchema),
  }) as v.GenericSchema<unknown, SkillCd>,
  list: (set) =>
    uniqueKeys([
      ...set.skill.monitoredSkillIds.map(String),
      ...Object.keys(set.skill.skillVoiceConfigs ?? {}),
    ]),
  extract: (set, key) => {
    const id = Number(key);
    const region = (set.skill.skillCdRegions ?? []).find(
      (item) => item.positions[Number(key)] !== undefined,
    );
    return {
      monitored: indexOrNull(set.skill.monitoredSkillIds, id),
      regionId: region?.id ?? null,
      cell: region ? clone(region.positions[id]!) : null,
      voice: clone(set.skill.skillVoiceConfigs?.[key] ?? null),
    };
  },
  apply: (set, key, data, ctx) => {
    const id = Number(key);
    const skill = set.skill;
    // The cooldown grid holds at most MAX_MONITORED_SKILLS: a monitored skill
    // past it is not imported at all (its voice included), like any item
    // whose list is full.
    const full =
      !skill.monitoredSkillIds.includes(id) &&
      skill.monitoredSkillIds.length >= MAX_MONITORED_SKILLS;
    if (data.monitored !== null && full) return;
    const monitored = data.monitored !== null;
    skill.monitoredSkillIds = ctx.orders.set(
      "skill.monitoredSkillIds",
      skill.monitoredSkillIds,
      id,
      monitored,
      data.monitored,
    );
    const regions = skill.skillCdRegions ?? [];
    for (const region of regions) delete region.positions[id];
    if (monitored && data.cell) {
      const region = regions.find((item) => item.id === data.regionId);
      const holder = region ? skillCdAt(region, data.cell) : null;
      // A skill this import places too is about to move (two swapped skills).
      const free =
        holder === null ||
        ctx.importing.has(refId({ kind: "skill.cd", key: String(holder) }));
      if (region && isSkillCdPositionInBounds(data.cell, region) && free) {
        region.positions[id] = clone(data.cell);
      }
    }
    skill.skillVoiceConfigs = setRecord(
      skill.skillVoiceConfigs,
      key,
      data.voice,
    );
  },
  applied: (set, key, data) =>
    data.monitored === null ||
    set.skill.monitoredSkillIds.includes(Number(key)),
  deps: (set, key) => {
    const region = (set.skill.skillCdRegions ?? []).find(
      (item) => item.positions[Number(key)] !== undefined,
    );
    return region ? [{ kind: "skill.cdRegion", key: region.id }] : [];
  },
  describe: (_set, key) => {
    const id = Number(key);
    const classKey = skillClassKey(id);
    return {
      title: skillName(id),
      ...(classKey ? { subtitle: className(classKey) } : {}),
    };
  },
});

type SkillCdRegionData = {
  index: number | null;
  name: string;
  rows: number;
  columns: number;
  position: { x: number; y: number };
  scale: number;
  gap: number;
};

/** A skill cooldown grid: a container skills sit in. */
export const skillCdRegionKind = defineKind<SkillCdRegionData>({
  id: "skill.cdRegion",
  version: 1,
  domain: "skill",
  category: "appearance",
  singleton: false,
  placement: ["index", "position", "scale"],
  relayout: (data, t) => transformSkillCdRegion(data, t),
  schema: v.object({
    index: rankSchema,
    name: v.string(),
    rows: v.pipe(v.number(), v.integer(), v.minValue(1)),
    columns: v.pipe(v.number(), v.integer(), v.minValue(1)),
    position: pointSchema,
    scale: finiteNumberSchema,
    gap: v.optional(finiteNumberSchema, 2),
  }),
  list: (set) => (set.skill.skillCdRegions ?? []).map((region) => region.id),
  extract: (set, key) => {
    const regions = set.skill.skillCdRegions ?? [];
    const index = regions.findIndex((region) => region.id === key);
    const region = regions[index]!;
    return {
      index,
      name: region.name,
      rows: region.rows,
      columns: region.columns,
      position: clone(region.position),
      scale: region.scale,
      gap: region.gap,
    };
  },
  apply: (set, key, data, ctx) => {
    const regions = set.skill.skillCdRegions ?? [];
    const { index, ...props } = data;
    const existing = regions.find((region) => region.id === key);
    if (existing) {
      Object.assign(existing, clone(props));
      return;
    }
    if (regions.length >= MAX_SKILL_CD_REGIONS) return;
    set.skill.skillCdRegions = ctx.orders.placeBy(
      "skill.skillCdRegions",
      regions,
      { ...clone(props), id: key, positions: {} },
      (region) => region.id,
      index,
    );
  },
  describe: (set, key, data) => {
    const index = (set.skill.skillCdRegions ?? []).findIndex(
      (region) => region.id === key,
    );
    return { title: data.name.trim() || `#${index + 1}` };
  },
});

// --- Panel attributes -------------------------------------------------------

type PanelAttr = Omit<PanelAttrConfig, "attrId" | "label"> & {
  /** Rank among the shown rows; `null` when the attribute is hidden. */
  row: number | null;
};

const defaultAttrs = new Map(
  AVAILABLE_PANEL_ATTRS.map((attr) => [attr.attrId, attr]),
);

export const panelAttrKind = defineKind<PanelAttr>({
  id: "panel.attr",
  version: 1,
  domain: "skill",
  category: "content",
  singleton: false,
  schema: v.object({
    enabled: v.boolean(),
    color: v.string(),
    format: panelAttrSchema.entries.format,
    row: rankSchema,
  }),
  // Shown attributes in row order, then hidden ones the player recolored.
  list: (set) => {
    const attrs = set.skill.monitoredPanelAttrs;
    const shown = (set.skill.panelAreaRowOrder ?? []).map((row) =>
      String(row.attrId),
    );
    const customized = attrs
      .filter((attr) => {
        const fallback = defaultAttrs.get(attr.attrId);
        return (
          attr.enabled ||
          !fallback ||
          attr.color !== fallback.color ||
          attr.format !== fallback.format
        );
      })
      .map((attr) => String(attr.attrId));
    return uniqueKeys([...shown, ...customized]);
  },
  extract: (set, key) => {
    const id = Number(key);
    const attr =
      set.skill.monitoredPanelAttrs.find((item) => item.attrId === id) ??
      defaultAttrs.get(id)!;
    const row = (set.skill.panelAreaRowOrder ?? []).findIndex(
      (item) => item.attrId === id,
    );
    return {
      enabled: attr.enabled,
      color: attr.color,
      format: attr.format,
      row: row === -1 ? null : row,
    };
  },
  apply: (set, key, data, ctx) => {
    const id = Number(key);
    const skill = set.skill;
    const next = {
      enabled: data.enabled,
      color: data.color,
      format: data.format,
    };
    skill.monitoredPanelAttrs = skill.monitoredPanelAttrs.some(
      (attr) => attr.attrId === id,
    )
      ? skill.monitoredPanelAttrs.map((attr) =>
          attr.attrId === id ? { ...attr, ...next } : attr,
        )
      : [
          ...skill.monitoredPanelAttrs,
          { attrId: id, label: String(id), ...next },
        ];
    const rows = (skill.panelAreaRowOrder ?? []).filter(
      (row) => data.enabled || row.attrId !== id,
    );
    skill.panelAreaRowOrder = data.enabled
      ? ctx.orders.placeBy(
          "skill.panelAreaRowOrder",
          rows,
          { type: "attr", attrId: id },
          (row) => String(row.attrId),
          data.row,
        )
      : rows;
  },
  describe: (_set, key) => ({ title: panelAttrName(Number(key)) }),
});

// --- Counters -------------------------------------------------------------

type UserCounter = Omit<UserCounterRule, "ruleId"> & { index: number | null };

const currentUserRuleSchema = (
  userCounterRuleSchema as unknown as {
    options: [v.ObjectSchema<v.ObjectEntries, undefined>, unknown];
  }
).options[0];

/** A counter built in the counter editor, with its voice bindings. */
export const userCounterKind = defineKind<UserCounter>({
  id: "counter.user",
  version: 1,
  domain: "skill",
  category: "content",
  singleton: false,
  placement: ["index"],
  schema: v.object({
    ...v.omit(currentUserRuleSchema, ["ruleId"]).entries,
    index: rankSchema,
  }) as unknown as v.GenericSchema<unknown, UserCounter>,
  list: (set) =>
    (set.skill.userCounterRules ?? []).map((rule) => String(rule.ruleId)),
  extract: (set, key) => {
    const rules = set.skill.userCounterRules ?? [];
    const index = rules.findIndex((rule) => String(rule.ruleId) === key);
    const { ruleId: _ruleId, ...rule } = clone(rules[index]!);
    void _ruleId;
    return { ...rule, index };
  },
  apply: (set, key, data, ctx) => {
    const { index, ...rule } = clone(data);
    set.skill.userCounterRules = ctx.orders.placeBy(
      "skill.userCounterRules",
      set.skill.userCounterRules ?? [],
      { ...rule, ruleId: Number(key) },
      (item) => String(item.ruleId),
      index,
    );
  },
  describe: (_set, _key, data) => ({ title: data.name.trim() || `#${_key}` }),
});

/** Voice bindings on a built-in counter. */
export const presetCounterVoiceKind = defineKind<CounterVoiceConfigMap>({
  id: "counter.presetVoice",
  version: 1,
  domain: "skill",
  category: "content",
  singleton: false,
  schema: counterVoiceConfigMapSchema as unknown as v.GenericSchema<
    unknown,
    CounterVoiceConfigMap
  >,
  list: (set) => Object.keys(set.skill.presetCounterVoiceConfigs ?? {}),
  extract: (set, key) =>
    clone(set.skill.presetCounterVoiceConfigs?.[key] ?? {}),
  apply: (set, key, data) => {
    set.skill.presetCounterVoiceConfigs = setRecord(
      set.skill.presetCounterVoiceConfigs,
      key,
      Object.keys(data).length > 0 ? data : null,
    );
  },
  describe: (_set, key) => ({ title: presetCounterName(Number(key)) }),
});
