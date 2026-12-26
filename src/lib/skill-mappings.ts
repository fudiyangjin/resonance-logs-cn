import keySkillMarkersRaw from "$lib/config/key_skill_markers.json";
import resonanceSkillIconsRaw from "$lib/config/skill_aoyi_icons.json";
import classSkillConfigsRaw from "$lib/config/class_skill_configs.json";
import dutySkillsRaw from "$lib/config/duty_skills.json";
import skillBgColoursRaw from "$lib/config/skill_bg_colours.json";
import classResourcesRaw from "$lib/config/class_resources.json";
import counterRulesRaw from "$lib/config/counter_rules.json";
import counterSourceTemplatesRaw from "$lib/config/counter_source_templates.json";
import counterSlotTemplatesRaw from "$lib/config/counter_slot_templates.json";
import seasonCultivateFactorCostsRaw from "$lib/config/season_cultivate_factor_costs.json";
import seasonNodeBuffTemplatesRaw from "$lib/config/season_node_buff_templates.json";
import type {
  CounterAction,
  CounterSource,
  FactorCounterTemplate,
  ResetBuffTarget,
} from "$lib/bindings";
import { getLocale, type AppLocale } from "$lib/i18n/index.svelte";
import { APP_LOCALES } from "$lib/i18n/locales";
import {
  ensureCounterVoiceConfigs,
  type UserCounterRule,
} from "$lib/settings-store";
import {
  isCurrentUserCounterRule,
  isValidCounterRuleDefinition,
} from "$lib/user-counter-rules";

export type SkillDisplayInfo = {
  skillId: number;
  name: string;
  imagePath: string;
  resourceRequirement?: ResourceRequirement;
};

export type SkillDefinition = SkillDisplayInfo;

export type DutySkillGroup = "attack" | "survival" | "support" | "encyclopedia";
export type DutySkillDefinition = SkillDisplayInfo & {
  group: DutySkillGroup;
  dutyTypes: number[];
};

export type ClassSkillConfig = {
  classKey: string;
  className: string;
  classId: number;
  /**
   * The class's duty (`ProfessionSystemTable.Talent`): 1 attack, 2 support,
   * 3 survival. Picks the duty skills the class can learn.
   */
  dutyType: number;
  skills: SkillDefinition[];
  derivations?: SkillDerivation[];
  defaultMonitoredBuffIds?: number[];
};

export type FlowerColor = "red" | "yellow" | "blue";

export type FlowerPetalDefinition = {
  color: FlowerColor;
  buffBaseId: number;
  image: string;
};

/**
 * Multi-buff composite: a background canvas with one stackable petal image
 * per flower buff, plus the regeneration countdown buff. `petals` order is
 * the rotation order.
 */
export type FlowerRotationResourceDefinition = {
  type: "flowerRotation";
  label: string;
  countdownBuffId: number;
  nominalDurationMs: number;
  backgroundImage: string;
  petals: FlowerPetalDefinition[];
};

/**
 * One circle for a buff whose layers build toward a charge the server grants
 * as a separate buff: the ring is `stackBuffId`'s layers over `threshold`,
 * the filled disc is whether `chargeBuffId` is held. Each part mirrors one
 * buff; the server decides when the charge is granted and the stack restarts.
 */
export type StackRingResourceDefinition = {
  type: "stackRing";
  label: string;
  stackBuffId: number;
  /** Layers that fill the ring. */
  threshold: number;
  chargeBuffId?: number;
};

/**
 * Hand-configured class resource entries (`class_resources.json`). The weapon
 * bar itself is table driven, see `resource-bar.ts`.
 */
export type ResourceDefinition =
  | FlowerRotationResourceDefinition
  | StackRingResourceDefinition;

export type ResourceRequirement = {
  resourceId: number;
  amount: number;
};

type ResonanceSkillIconRaw = {
  id: number;
  NameDesign: string;
  Icon: string;
};

export type ResonanceSkillDefinition = SkillDisplayInfo;

/** Raw row of the shared `meter-data/KeySkillMarkers.json` whitelist. */
type KeySkillMarkerRaw = {
  skillId: number;
  name: string;
  icon: string;
};

export type KeySkillMarkerDefinition = SkillDisplayInfo;

export type CounterRulePreset = {
  ruleId: number;
  name: string;
  sources: CounterSource[];
  effectSlots: CounterEffectSlotPreset[];
};

export type CounterSlotDisplayMode =
  | "raw"
  | "rawWithThreshold"
  | "remainingToThreshold"
  | "percentOfThreshold";

export type AttrModifierPreset = {
  attrId: number;
  basisPointsPerUnit?: number;
  maxReductionBasisPoints: number;
};

export type CounterEffectSlotPreset = {
  slotId: number;
  threshold: number | null;
  resetBuffId: number;
  resetSourceConfigId?: number;
  resetBuffTarget?: ResetBuffTarget;
  onBuffAdd: CounterAction;
  onBuffChange: CounterAction;
  onBuffRemove: CounterAction;
  freezeDurationMs?: number;
  dungeonStartFreezeMs?: number;
  onFreezeExpire?: CounterAction;
  altFreeze?: { conditionBuffId: number; freezeDurationMs: number };
  thresholdModifier?: AttrModifierPreset;
  freezeDurationModifier?: AttrModifierPreset;
  resetSkillKeys?: number[];
  onResetSkill?: CounterAction;
  wrapAtThreshold?: boolean;
  resetPassiveSkillIds?: number[];
  onPassiveSkill?: CounterAction;
  displayMode?: CounterSlotDisplayMode;
};

export type CounterSourceInput = CounterSource | CounterSource[];

export type SourceTemplate = {
  sourceId: string;
  itemIds: number[];
  name: string;
  description: string;
  source: CounterSourceInput;
};

export type SlotTemplate = {
  slotTemplateId: string;
  itemIds: number[];
  effectBuffIds?: number[];
  name: string;
  description: string;
  slot: Omit<CounterEffectSlotPreset, "slotId">;
};

export type SeasonNodeDisplayBuff = {
  buffId: number;
};

export type SeasonNodeTemplate = {
  seasonId: number;
  templateId: number;
  name: string;
  displayBuffs: SeasonNodeDisplayBuff[];
};

export type SeasonNodeBuffConfig = {
  functionId: number;
  templates: SeasonNodeTemplate[];
};

export const SEASON_NODE_BUFF_MIN_ID = 4;

export type SeasonPanelMode = "unknown" | "factor" | "node";

export function resolveSeasonPanelMode(seasonId: number): SeasonPanelMode {
  if (!Number.isInteger(seasonId) || seasonId <= 0) return "unknown";
  return seasonId >= SEASON_NODE_BUFF_MIN_ID ? "node" : "factor";
}

export type CounterDisplayLabelInput = {
  sourceId: number;
  counterSlotId?: number | undefined;
  label?: string | null | undefined;
  ruleName?: string | null | undefined;
};

type ClassSkillConfigOverride = Partial<ClassSkillConfig> & {
  classKey?: string;
  skills?: Array<Partial<SkillDefinition> & { skillId?: number }>;
  derivations?: Array<Partial<SkillDerivation>>;
};

type ResourceOverride = Partial<ResourceDefinition>;
type CounterRuleOverride = Partial<CounterRulePreset> & { ruleId?: number };
type SlotTemplateOverride = Partial<SlotTemplate> & {
  slotTemplateId?: string;
};
type ResonanceSkillIconOverride = Partial<ResonanceSkillIconRaw> & {
  id?: number;
};
type KeySkillMarkerOverride = Partial<KeySkillMarkerRaw> & {
  skillId?: number;
};

export const FACTOR_RULE_ID_BASE = 900_000_000;

export const CLASS_RESOURCES: Record<string, ResourceDefinition[]> =
  classResourcesRaw as Record<string, ResourceDefinition[]>;

export const CLASS_SKILL_CONFIGS: Record<string, ClassSkillConfig> =
  classSkillConfigsRaw as Record<string, ClassSkillConfig>;

export type SkillDerivation = {
  sourceSkillId: number;
  derivedSkillId: number;
  triggerBuffBaseId: number;
  derivedName: string;
  derivedImagePath: string;
  keepCdWhenDerived?: boolean;
};

const RESONANCE_SKILL_ICONS = resonanceSkillIconsRaw as ResonanceSkillIconRaw[];

export const RESONANCE_SKILLS: ResonanceSkillDefinition[] =
  buildResonanceSkills(RESONANCE_SKILL_ICONS, new Map());

const KEY_SKILL_MARKERS = keySkillMarkersRaw as KeySkillMarkerRaw[];

const DUTY_SKILLS = dutySkillsRaw as DutySkillDefinition[];
const DUTY_SKILLS_BY_LOCALE = new Map<AppLocale, DutySkillDefinition[]>();

export const COUNTER_RULES: CounterRulePreset[] =
  counterRulesRaw as CounterRulePreset[];
export const SOURCE_TEMPLATES: SourceTemplate[] =
  counterSourceTemplatesRaw as SourceTemplate[];
export const SLOT_TEMPLATES: SlotTemplate[] =
  counterSlotTemplatesRaw as SlotTemplate[];
export const SEASON_CULTIVATE_FACTOR_COSTS: Record<string, number> =
  seasonCultivateFactorCostsRaw as Record<string, number>;
export const SEASON_NODE_BUFF_CONFIG: SeasonNodeBuffConfig =
  seasonNodeBuffTemplatesRaw as SeasonNodeBuffConfig;

const LOCALE_CONFIG_MODULES = import.meta.glob("./config/*/*.json", {
  eager: true,
  import: "default",
}) as Record<string, unknown>;

const CLASS_CONFIGS_BY_LOCALE = new Map<
  AppLocale,
  Record<string, ClassSkillConfig>
>();
const CLASS_RESOURCES_BY_LOCALE = new Map<
  AppLocale,
  Record<string, ResourceDefinition[]>
>();
const COUNTER_RULES_BY_LOCALE = new Map<AppLocale, CounterRulePreset[]>();
const SLOT_TEMPLATES_BY_LOCALE = new Map<AppLocale, SlotTemplate[]>();
const RESONANCE_SKILLS_BY_LOCALE = new Map<
  AppLocale,
  ResonanceSkillDefinition[]
>();
const KEY_SKILL_MARKERS_BY_LOCALE = new Map<
  AppLocale,
  KeySkillMarkerDefinition[]
>();

function getLocaleConfig<T>(locale: AppLocale, fileName: string): T | null {
  const config = LOCALE_CONFIG_MODULES[`./config/${locale}/${fileName}`];
  return config === undefined ? null : (config as T);
}

function normalizeDisplayText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function localizedText(value: unknown, fallback: string): string {
  return normalizeDisplayText(value) ?? fallback;
}

function numberKey(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringKey(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function valuesFromMaybeRecord<T>(
  value: unknown,
  getKey: (item: T, recordKey?: string) => string | null,
): Map<string, T> {
  const map = new Map<string, T>();
  if (Array.isArray(value)) {
    for (const item of value as T[]) {
      const key = getKey(item);
      if (key) map.set(key, item);
    }
    return map;
  }

  if (!value || typeof value !== "object") return map;
  for (const [recordKey, item] of Object.entries(value)) {
    if (!item || typeof item !== "object") continue;
    const typedItem = item as T;
    const key = getKey(typedItem, recordKey);
    if (key) map.set(key, typedItem);
  }
  return map;
}

function mapByNumber<T>(
  items: readonly T[] | undefined,
  getKey: (item: T) => number | null,
): Map<number, T> {
  const map = new Map<number, T>();
  for (const item of items ?? []) {
    const key = getKey(item);
    if (key !== null) map.set(key, item);
  }
  return map;
}

function derivationKey(
  item: Pick<
    Partial<SkillDerivation>,
    "sourceSkillId" | "derivedSkillId" | "triggerBuffBaseId"
  >,
): string | null {
  const sourceSkillId = numberKey(item.sourceSkillId);
  const derivedSkillId = numberKey(item.derivedSkillId);
  const triggerBuffBaseId = numberKey(item.triggerBuffBaseId);
  if (
    sourceSkillId === null ||
    derivedSkillId === null ||
    triggerBuffBaseId === null
  ) {
    return null;
  }
  return `${sourceSkillId}:${derivedSkillId}:${triggerBuffBaseId}`;
}

function resourceKey(item: {
  type?: string;
  countdownBuffId?: number;
  stackBuffId?: number;
}): string | null {
  const id =
    item.type === "flowerRotation"
      ? numberKey(item.countdownBuffId)
      : item.type === "stackRing"
        ? numberKey(item.stackBuffId)
        : null;
  return id === null ? null : `${item.type}:${id}`;
}

/** Stable identity of a class resource entry, used for per-section overlay layout. */
export function getResourceSectionKey(item: ResourceDefinition): string {
  return resourceKey(item) ?? `${item.type}:${item.label}`;
}

function counterRuleSlotLabel(
  rule: CounterRulePreset | undefined,
  slotId?: number,
): string | null {
  if (!rule) return null;
  if (slotId === undefined) return rule.name;
  return `${rule.name} #${slotId}`;
}

function counterRuleNameSlotLabel(
  ruleName: string | null | undefined,
  slotId?: number,
): string | null {
  const normalized = normalizeDisplayText(ruleName);
  if (!normalized) return null;
  if (slotId === undefined) return normalized;
  return `${normalized} #${slotId}`;
}

function isCounterDefaultLabel(
  label: string,
  sourceId: number,
  counterSlotId?: number,
): boolean {
  const canonicalRule = COUNTER_RULES.find((rule) => rule.ruleId === sourceId);
  if (label === counterRuleSlotLabel(canonicalRule, counterSlotId)) return true;

  return APP_LOCALES.some((locale) => {
    const localizedRule = findCounterRule(sourceId, locale);
    return label === counterRuleSlotLabel(localizedRule, counterSlotId);
  });
}

function getClassConfigOverrides(
  locale: AppLocale,
): Map<string, ClassSkillConfigOverride> {
  return valuesFromMaybeRecord<ClassSkillConfigOverride>(
    getLocaleConfig(locale, "class_skill_configs.json"),
    (item, recordKey) => stringKey(item.classKey) ?? recordKey ?? null,
  );
}

function getClassResourceOverrides(
  locale: AppLocale,
): Map<string, ResourceOverride[]> {
  const config = getLocaleConfig(locale, "class_resources.json");
  const map = new Map<string, ResourceOverride[]>();
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return map;
  }
  for (const [classKey, resources] of Object.entries(config)) {
    if (Array.isArray(resources)) {
      map.set(classKey, resources as ResourceOverride[]);
    }
  }
  return map;
}

function getCounterRuleOverrides(
  locale: AppLocale,
): Map<number, CounterRuleOverride> {
  const overrides = valuesFromMaybeRecord<CounterRuleOverride>(
    getLocaleConfig(locale, "counter_rules.json"),
    (item, recordKey) => {
      const id = numberKey(item.ruleId);
      if (id !== null) return String(id);
      const recordId = Number(recordKey);
      return Number.isFinite(recordId) ? String(recordId) : null;
    },
  );
  return new Map(
    [...overrides.entries()]
      .map(([key, value]) => [Number(key), value] as const)
      .filter(([key]) => Number.isFinite(key)),
  );
}

function getSlotTemplateOverrides(
  locale: AppLocale,
): Map<string, SlotTemplateOverride> {
  return valuesFromMaybeRecord<SlotTemplateOverride>(
    getLocaleConfig(locale, "counter_slot_templates.json"),
    (item) => stringKey(item.slotTemplateId),
  );
}

function getResonanceSkillOverrides(
  locale: AppLocale,
): Map<number, ResonanceSkillIconOverride> {
  return mapByNumber(
    getLocaleConfig<ResonanceSkillIconOverride[]>(
      locale,
      "skill_aoyi_icons.json",
    ) ?? [],
    (item) => numberKey(item.id),
  );
}

function buildLocalizedClassConfig(
  config: ClassSkillConfig,
  override: ClassSkillConfigOverride | undefined,
): ClassSkillConfig {
  const skillOverrides = mapByNumber(override?.skills, (item) =>
    numberKey(item.skillId),
  );
  const derivationOverrides = new Map<string, Partial<SkillDerivation>>();
  for (const item of override?.derivations ?? []) {
    const key = derivationKey(item);
    if (key) derivationOverrides.set(key, item);
  }

  return {
    ...config,
    className: localizedText(override?.className, config.className),
    skills: config.skills.map((skill) => ({
      ...skill,
      name: localizedText(skillOverrides.get(skill.skillId)?.name, skill.name),
    })),
    ...(config.derivations
      ? {
          derivations: config.derivations.map((derivation) => {
            const key = derivationKey(derivation);
            const localized = key ? derivationOverrides.get(key) : undefined;
            return {
              ...derivation,
              derivedName: localizedText(
                localized?.derivedName,
                derivation.derivedName,
              ),
            };
          }),
        }
      : {}),
  };
}

function getClassConfigMap(
  locale = getLocale(),
): Record<string, ClassSkillConfig> {
  const cached = CLASS_CONFIGS_BY_LOCALE.get(locale);
  if (cached) return cached;

  const overrides = getClassConfigOverrides(locale);
  const localized: Record<string, ClassSkillConfig> = {};
  for (const [classKey, config] of Object.entries(CLASS_SKILL_CONFIGS)) {
    localized[classKey] = buildLocalizedClassConfig(
      config,
      overrides.get(classKey),
    );
  }
  CLASS_CONFIGS_BY_LOCALE.set(locale, localized);
  return localized;
}

function getClassResourceMap(
  locale = getLocale(),
): Record<string, ResourceDefinition[]> {
  const cached = CLASS_RESOURCES_BY_LOCALE.get(locale);
  if (cached) return cached;

  const overrides = getClassResourceOverrides(locale);
  const localized: Record<string, ResourceDefinition[]> = {};
  for (const [classKey, resources] of Object.entries(CLASS_RESOURCES)) {
    const localizedByKey = new Map<string, ResourceOverride>();
    for (const resource of overrides.get(classKey) ?? []) {
      const key = resourceKey(resource);
      if (key) localizedByKey.set(key, resource);
    }
    localized[classKey] = resources.map((resource) => {
      const key = resourceKey(resource);
      const override = key ? localizedByKey.get(key) : undefined;
      return {
        ...resource,
        label: localizedText(override?.label, resource.label),
      };
    });
  }
  CLASS_RESOURCES_BY_LOCALE.set(locale, localized);
  return localized;
}

function getResonanceSkills(locale = getLocale()): ResonanceSkillDefinition[] {
  const cached = RESONANCE_SKILLS_BY_LOCALE.get(locale);
  if (cached) return cached;

  const localized = buildResonanceSkills(
    RESONANCE_SKILL_ICONS,
    getResonanceSkillOverrides(locale),
  );
  RESONANCE_SKILLS_BY_LOCALE.set(locale, localized);
  return localized;
}

function getKeySkillMarkers(locale = getLocale()): KeySkillMarkerDefinition[] {
  const cached = KEY_SKILL_MARKERS_BY_LOCALE.get(locale);
  if (cached) return cached;

  const overrides = mapByNumber(
    getLocaleConfig<KeySkillMarkerOverride[]>(
      locale,
      "key_skill_markers.json",
    ) ?? [],
    (item) => numberKey(item.skillId),
  );
  const localized = KEY_SKILL_MARKERS.map((marker) => ({
    skillId: marker.skillId,
    name: localizedText(overrides.get(marker.skillId)?.name, marker.name),
    imagePath: marker.icon,
  }));
  KEY_SKILL_MARKERS_BY_LOCALE.set(locale, localized);
  return localized;
}

function buildResonanceSkills(
  skills: ResonanceSkillIconRaw[],
  overrides: Map<number, ResonanceSkillIconOverride>,
): ResonanceSkillDefinition[] {
  return skills.map((skill) => {
    const override = overrides.get(skill.id);
    return {
      skillId: skill.id,
      name: localizedText(override?.NameDesign, skill.NameDesign),
      imagePath: `/images/resonance_skill/${skill.Icon}`,
    };
  });
}

export function getClassConfigs(locale = getLocale()): ClassSkillConfig[] {
  return Object.values(getClassConfigMap(locale));
}

export function getCounterRules(locale = getLocale()): CounterRulePreset[] {
  const cached = COUNTER_RULES_BY_LOCALE.get(locale);
  if (cached) return cached;

  const overrides = getCounterRuleOverrides(locale);
  const localized = COUNTER_RULES.map((rule) => ({
    ...rule,
    name: localizedText(overrides.get(rule.ruleId)?.name, rule.name),
  }));
  COUNTER_RULES_BY_LOCALE.set(locale, localized);
  return localized;
}

export function findCounterRule(
  ruleId: number,
  locale = getLocale(),
): CounterRulePreset | undefined {
  return getCounterRules(locale).find((rule) => rule.ruleId === ruleId);
}

/** Check the override itself, since translated names can equal the original. */
export function hasCounterRuleTranslation(
  ruleId: number,
  locale: AppLocale,
): boolean {
  return Boolean(
    normalizeDisplayText(getCounterRuleOverrides(locale).get(ruleId)?.name),
  );
}

export function getCounterDisplayLabel(
  entry: CounterDisplayLabelInput,
  locale = getLocale(),
): string {
  const localizedRule = findCounterRule(entry.sourceId, locale);
  const localizedDefault =
    counterRuleNameSlotLabel(entry.ruleName, entry.counterSlotId) ??
    counterRuleSlotLabel(localizedRule, entry.counterSlotId) ??
    `#${entry.sourceId}`;
  const savedLabel = normalizeDisplayText(entry.label);
  if (
    !savedLabel ||
    isCounterDefaultLabel(savedLabel, entry.sourceId, entry.counterSlotId)
  ) {
    return localizedDefault;
  }
  return savedLabel;
}

export function getSlotTemplates(locale = getLocale()): SlotTemplate[] {
  const cached = SLOT_TEMPLATES_BY_LOCALE.get(locale);
  if (cached) return cached;

  const overrides = getSlotTemplateOverrides(locale);
  const localized = SLOT_TEMPLATES.map((template) => {
    const override = overrides.get(template.slotTemplateId);
    return {
      ...template,
      name: localizedText(override?.name, template.name),
      description: localizedText(override?.description, template.description),
    };
  });
  SLOT_TEMPLATES_BY_LOCALE.set(locale, localized);
  return localized;
}

export function getSeasonCultivateFactorRuleId(itemId: number): number {
  return FACTOR_RULE_ID_BASE + itemId;
}

/** Every S4+ display buff id, across all templates. Used to seed
 * `monitoredBuffIds` so the buff snapshot carries them regardless of which
 * template ends up active (the frontend doesn't know the season yet when it
 * builds the monitor snapshot). */
export function getSeasonNodeBuffIds(): number[] {
  return Array.from(
    new Set(
      SEASON_NODE_BUFF_CONFIG.templates.flatMap((template) =>
        template.displayBuffs.map((buff) => buff.buffId),
      ),
    ),
  ).sort((left, right) => left - right);
}

/** Only equipped templates in the reported season contribute display rows.
 * The same root buff can belong to templates in multiple seasons. */
export function resolveActiveSeasonNodeTemplates(
  seasonId: number,
  activeTemplateIds: ReadonlySet<number>,
  templates: readonly SeasonNodeTemplate[] = SEASON_NODE_BUFF_CONFIG.templates,
): SeasonNodeTemplate[] {
  return templates.filter(
    (template) =>
      template.seasonId === seasonId &&
      activeTemplateIds.has(template.templateId),
  );
}

function normalizeTemplateItemIds(item: { itemIds: number[] }): number[] {
  return Array.from(
    new Set(
      item.itemIds.filter((itemId) => Number.isInteger(itemId) && itemId > 0),
    ),
  ).sort((left, right) => left - right);
}

function normalizeTemplateEffectBuffIds(item: {
  effectBuffIds?: number[];
}): number[] {
  const result: number[] = [];
  const seen = new Set<number>();
  for (const buffId of item.effectBuffIds ?? []) {
    if (!Number.isInteger(buffId) || buffId <= 0 || seen.has(buffId)) continue;
    seen.add(buffId);
    result.push(buffId);
  }
  return result;
}

function resolveSourceTemplateSources(
  template: SourceTemplate,
): CounterSource[] {
  return Array.isArray(template.source) ? template.source : [template.source];
}

function getSeasonCultivateFactorCost(itemId: number): number | null {
  const value = SEASON_CULTIVATE_FACTOR_COSTS[String(itemId)];
  return value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : null;
}

function resolveSeasonCultivateFactorEffectSlots(
  template: SlotTemplate,
  itemId: number,
): CounterEffectSlotPreset[] {
  return resolveCounterEffectSlots([template.slotTemplateId]).map((slot) => ({
    ...slot,
    threshold: getSeasonCultivateFactorCost(itemId) ?? slot.threshold,
    displayMode: "rawWithThreshold",
  }));
}

export function getSeasonCultivateFactorTemplates(): FactorCounterTemplate[] {
  return [
    ...SOURCE_TEMPLATES.map((template) => ({
      itemIds: normalizeTemplateItemIds(template),
      sources: resolveSourceTemplateSources(template),
      effectSlots: [],
    })),
    ...SLOT_TEMPLATES.flatMap((template) =>
      normalizeTemplateItemIds(template).map((itemId) => ({
        itemIds: [itemId],
        sources: [],
        effectSlots: resolveSeasonCultivateFactorEffectSlots(
          template,
          itemId,
        ).map(({ displayMode, ...slot }) => {
          void displayMode;
          return slot;
        }),
      })),
    ),
  ];
}

export function getSeasonCultivateFactorRuleMap(
  locale = getLocale(),
): Map<number, CounterRulePreset> {
  const map = new Map<number, CounterRulePreset>();
  for (const template of getSlotTemplates(locale)) {
    const itemIds = normalizeTemplateItemIds(template);
    for (const itemId of itemIds) {
      map.set(getSeasonCultivateFactorRuleId(itemId), {
        ruleId: getSeasonCultivateFactorRuleId(itemId),
        name: template.name,
        sources: [],
        effectSlots: resolveSeasonCultivateFactorEffectSlots(template, itemId),
      });
    }
  }
  return map;
}

export function getSeasonCultivateFactorItemSlotTemplateMap(): Map<
  number,
  string
> {
  const map = new Map<number, string>();
  for (const template of SLOT_TEMPLATES) {
    for (const itemId of normalizeTemplateItemIds(template)) {
      map.set(itemId, template.slotTemplateId);
    }
  }
  return map;
}

export function getSeasonCultivateFactorEffectBuffIdMap(): Map<
  number,
  number[]
> {
  const map = new Map<number, number[]>();
  for (const template of SLOT_TEMPLATES) {
    const effectBuffIds = normalizeTemplateEffectBuffIds(template);
    if (effectBuffIds.length === 0) continue;
    for (const itemId of normalizeTemplateItemIds(template)) {
      map.set(itemId, effectBuffIds);
    }
  }
  return map;
}

export function getSeasonCultivateFactorConfiguredEffectBuffIds(): number[] {
  return Array.from(
    new Set(
      SLOT_TEMPLATES.flatMap((template) =>
        normalizeTemplateEffectBuffIds(template),
      ),
    ),
  ).sort((left, right) => left - right);
}

export function resolveCounterEffectSlots(
  slotRefs: string[],
): CounterEffectSlotPreset[] {
  const templateMap = new Map(
    SLOT_TEMPLATES.map((item) => [item.slotTemplateId, item]),
  );
  return slotRefs.flatMap((ref, idx) => {
    const item = templateMap.get(ref);
    return item
      ? [
          {
            slotId: idx + 1,
            threshold: item.slot.threshold,
            resetBuffId: item.slot.resetBuffId,
            ...(item.slot.resetSourceConfigId !== undefined
              ? { resetSourceConfigId: item.slot.resetSourceConfigId }
              : {}),
            ...(item.slot.resetBuffTarget !== undefined
              ? { resetBuffTarget: item.slot.resetBuffTarget }
              : {}),
            onBuffAdd: item.slot.onBuffAdd,
            onBuffChange: item.slot.onBuffChange,
            onBuffRemove: item.slot.onBuffRemove,
            ...(item.slot.freezeDurationMs !== undefined
              ? { freezeDurationMs: item.slot.freezeDurationMs }
              : {}),
            ...(item.slot.dungeonStartFreezeMs !== undefined
              ? { dungeonStartFreezeMs: item.slot.dungeonStartFreezeMs }
              : {}),
            ...(item.slot.onFreezeExpire !== undefined
              ? { onFreezeExpire: item.slot.onFreezeExpire }
              : {}),
            ...(item.slot.altFreeze !== undefined
              ? { altFreeze: item.slot.altFreeze }
              : {}),
            ...(item.slot.thresholdModifier !== undefined
              ? { thresholdModifier: item.slot.thresholdModifier }
              : {}),
            ...(item.slot.freezeDurationModifier !== undefined
              ? { freezeDurationModifier: item.slot.freezeDurationModifier }
              : {}),
            ...(item.slot.resetSkillKeys !== undefined
              ? { resetSkillKeys: item.slot.resetSkillKeys }
              : {}),
            ...(item.slot.onResetSkill !== undefined
              ? { onResetSkill: item.slot.onResetSkill }
              : {}),
            ...(item.slot.wrapAtThreshold !== undefined
              ? { wrapAtThreshold: item.slot.wrapAtThreshold }
              : {}),
            ...(item.slot.resetPassiveSkillIds !== undefined
              ? { resetPassiveSkillIds: item.slot.resetPassiveSkillIds }
              : {}),
            ...(item.slot.onPassiveSkill !== undefined
              ? { onPassiveSkill: item.slot.onPassiveSkill }
              : {}),
            ...(item.slot.displayMode !== undefined
              ? { displayMode: item.slot.displayMode }
              : {}),
          },
        ]
      : [];
  });
}

/** The profile's rules in the current shape; rules left in the retired
 * template-picker shape are skipped (normalization deletes them). */
export function ensureUserCounterRules(
  rules: UserCounterRule[] | undefined,
): UserCounterRule[] {
  return (rules ?? [])
    .filter(
      (rule): rule is UserCounterRule =>
        isCurrentUserCounterRule(rule) && Number.isInteger(rule.ruleId),
    )
    .map((rule) => ({
      ruleId: rule.ruleId,
      name: rule.name?.trim() || `#${rule.ruleId}`,
      sources: rule.sources,
      effectSlots: rule.effectSlots,
      voice: ensureCounterVoiceConfigs(rule.voice),
    }));
}

/** Whether a stored user rule may reach the runtime. */
export function isUserCounterRuleActive(rule: UserCounterRule): boolean {
  return isValidCounterRuleDefinition(rule);
}

/**
 * The profile's user rules in preset form, for the runtime snapshot, the
 * overlay and voice. A rule that fails the strict schema would make the whole
 * monitor snapshot fail to deserialize, so it is left out.
 */
export function resolveUserCounterRulesToPresets(
  rules: UserCounterRule[] | undefined,
): CounterRulePreset[] {
  return ensureUserCounterRules(rules).flatMap((rule) =>
    isUserCounterRuleActive(rule)
      ? [
          {
            ruleId: rule.ruleId,
            name: rule.name,
            sources: rule.sources,
            effectSlots: rule.effectSlots,
          },
        ]
      : [],
  );
}

export function getSkillsByClass(
  classKey: string,
  locale = getLocale(),
): SkillDefinition[] {
  return getClassConfigMap(locale)[classKey]?.skills ?? [];
}

export function findSkillById(
  classKey: string,
  skillId: number,
  locale = getLocale(),
): SkillDefinition | undefined {
  return getClassConfigMap(locale)[classKey]?.skills.find(
    (skill) => skill.skillId === skillId,
  );
}

export function findResourcesByClass(
  classKey: string,
  locale = getLocale(),
): ResourceDefinition[] {
  return getClassResourceMap(locale)[classKey] || [];
}

/**
 * Buff ids one hand-configured resource section draws. While the section is
 * shown they are published and the monitor-all catch-all yields to them, so
 * nothing is drawn twice.
 */
export function getResourceOwnedBuffIds(
  resource: ResourceDefinition,
): number[] {
  if (resource.type === "stackRing") {
    return resource.chargeBuffId === undefined
      ? [resource.stackBuffId]
      : [resource.stackBuffId, resource.chargeBuffId];
  }
  return [
    resource.countdownBuffId,
    ...resource.petals.map((petal) => petal.buffBaseId),
  ];
}

export function getResourceCountdownBuffIds(classKey: string): number[] {
  return (CLASS_RESOURCES[classKey] ?? []).flatMap((resource) =>
    resource.type === "flowerRotation" ? [resource.countdownBuffId] : [],
  );
}

/** The stack and charge buffs of the class's stack rings. The ring draws no
 * alert, so they may carry a voice binding but no alert rule. */
export function getResourceStackRingBuffIds(classKey: string): number[] {
  return (CLASS_RESOURCES[classKey] ?? []).flatMap((resource) =>
    resource.type === "stackRing" ? getResourceOwnedBuffIds(resource) : [],
  );
}

export function getDefaultMonitoredBuffIds(classKey: string): number[] {
  return CLASS_SKILL_CONFIGS[classKey]?.defaultMonitoredBuffIds ?? [];
}

export function findSkillDerivationBySource(
  classKey: string,
  sourceSkillId: number,
  locale = getLocale(),
): SkillDerivation | undefined {
  return getClassConfigMap(locale)[classKey]?.derivations?.find(
    (derivation) => derivation.sourceSkillId === sourceSkillId,
  );
}

export function findActiveSkillDerivation(
  classKey: string,
  sourceSkillId: number,
  activeBuffIds: ReadonlySet<number>,
  locale = getLocale(),
): SkillDerivation | undefined {
  return getClassConfigMap(locale)[classKey]?.derivations?.find(
    (derivation) =>
      derivation.sourceSkillId === sourceSkillId &&
      activeBuffIds.has(derivation.triggerBuffBaseId),
  );
}

export function findResonanceSkill(
  skillId: number,
  locale = getLocale(),
): ResonanceSkillDefinition | undefined {
  return getResonanceSkills(locale).find((skill) => skill.skillId === skillId);
}

export function getDutySkills(locale = getLocale()): DutySkillDefinition[] {
  const cached = DUTY_SKILLS_BY_LOCALE.get(locale);
  if (cached) return cached;
  const overrides = mapByNumber(
    getLocaleConfig<Partial<SkillDisplayInfo>[]>(locale, "duty_skills.json") ??
      [],
    (item) => numberKey(item.skillId),
  );
  const localized = DUTY_SKILLS.map((skill) => ({
    ...skill,
    name: localizedText(overrides.get(skill.skillId)?.name, skill.name),
  }));
  DUTY_SKILLS_BY_LOCALE.set(locale, localized);
  return localized;
}

/** The duty skills a class can learn: its duty's group plus the encyclopedia ones. */
export function getDutySkillsForClass(
  classKey: string,
  locale = getLocale(),
): DutySkillDefinition[] {
  const dutyType = getClassConfigMap(locale)[classKey]?.dutyType;
  if (dutyType === undefined) return [];
  return getDutySkills(locale).filter((skill) =>
    skill.dutyTypes.includes(dutyType),
  );
}

export function findDutySkill(
  skillId: number,
  locale = getLocale(),
): DutySkillDefinition | undefined {
  return getDutySkills(locale).find((skill) => skill.skillId === skillId);
}

export function findKeySkillMarker(
  skillId: number,
  locale = getLocale(),
): KeySkillMarkerDefinition | undefined {
  return getKeySkillMarkers(locale).find(
    (marker) => marker.skillId === skillId,
  );
}

export function searchResonanceSkills(
  keyword: string,
  locale = getLocale(),
): ResonanceSkillDefinition[] {
  const normalized = keyword.trim().toLowerCase();
  if (!normalized) return [];
  return getResonanceSkills(locale).filter((skill) =>
    skill.name.toLowerCase().includes(normalized),
  );
}

/**
 * Element colours of the in-game skill button, indexed by
 * `SkillTable.PCBgColour` (as the PC auto-battle bar draws them). 0 = none.
 */
export const SKILL_BG_COLOURS: readonly string[] = [
  "",
  "#c04823",
  "#4f5759",
  "#2371c0",
  "#c09923",
  "#69c023",
];

const SKILL_BG_COLOUR_BY_ID = skillBgColoursRaw as Record<string, number>;

/** `PCBgColour` of a skill; derived skills carry their own. 0 = no tint. */
export function skillBgColour(skillId: number | null | undefined): number {
  return skillId ? (SKILL_BG_COLOUR_BY_ID[skillId] ?? 0) : 0;
}

export function findAnySkillByBaseId(
  classKey: string,
  skillId: number,
  locale = getLocale(),
): SkillDisplayInfo | undefined {
  return (
    findSkillById(classKey, skillId, locale) ??
    findDutySkill(skillId, locale) ??
    findResonanceSkill(skillId, locale)
  );
}

/** Match the same class / duty / resonance priority as findAnySkillByBaseId. */
export function hasSkillTranslation(
  classKey: string,
  skillId: number,
  locale: AppLocale,
): boolean {
  if (findSkillById(classKey, skillId, locale)) {
    const skills = getClassConfigOverrides(locale).get(classKey)?.skills;
    return Boolean(
      normalizeDisplayText(skills?.find((s) => s.skillId === skillId)?.name),
    );
  }
  if (findDutySkill(skillId, locale)) {
    const skills = getLocaleConfig<Partial<SkillDisplayInfo>[]>(
      locale,
      "duty_skills.json",
    );
    return Boolean(
      normalizeDisplayText(skills?.find((s) => s.skillId === skillId)?.name),
    );
  }
  return Boolean(
    normalizeDisplayText(
      getResonanceSkillOverrides(locale).get(skillId)?.NameDesign,
    ),
  );
}
