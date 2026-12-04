import type {
  Point,
  ResourceSectionLayout,
  ResourceSectionOverride,
  SkillMonitorProfile,
} from "$lib/settings-store";
import { t } from "$lib/i18n/index.svelte";
import { getFightResTemplate, RES_MAX_ID_OFFSET } from "$lib/resource-bar";
import { getResourceBarLayout } from "$lib/resource-bar-layouts";
import {
  findResourcesByClass,
  getResourceOwnedBuffIds,
  getResourceSectionKey,
  type FlowerRotationResourceDefinition,
  type StackRingResourceDefinition,
} from "$lib/skill-mappings";

export const DEFAULT_RESOURCE_SECTION_POSITION: Point = { x: 40, y: 170 };
export const DEFAULT_RESOURCE_SECTION_SCALE = 1;
/** Vertical spacing between stacked sections when no layout is stored yet. */
export const RESOURCE_SECTION_STACK_OFFSET = 64;

/** Main-HUD profession counter; class independent, data driven. */
export const PROFESSION_COUNT_SECTION_KEY = "professionCount";

/**
 * What a section draws. The weapon bar's two halves, the flame berserker's
 * crimson mark orb and the shield knight's side bar come from the class's
 * fight resource template; the flower rotation and the stack rings are hand
 * configured in `class_resources.json`.
 */
export type ResourceSectionContent =
  | { type: "bar" }
  | { type: "axeBall" }
  | { type: "dots" }
  | { type: "siderLine" }
  | { type: "flowerRotation"; definition: FlowerRotationResourceDefinition }
  | { type: "stackRing"; definition: StackRingResourceDefinition }
  | { type: "professionCount" };

export type ResourceSection = {
  key: string;
  label: string;
  content: ResourceSectionContent;
  layout: ResourceSectionLayout;
};

type SectionEntry = Omit<ResourceSection, "layout">;

function resourceKey(type: string, resourceId: number): string {
  return `${type}:${resourceId}:${resourceId + RES_MAX_ID_OFFSET}`;
}

/**
 * Sections of `classKey` in display order. Bar and dot keys keep the
 * `bar:<id>:<id+6>` / `charges:<id>:<id+6>` form of the earlier
 * hand-written config, so stored layouts carry over.
 */
function sectionEntries(classKey: string): SectionEntry[] {
  const template = getFightResTemplate(classKey);
  const layout = getResourceBarLayout(classKey);
  if (!template || !layout) return [];
  const result: SectionEntry[] = [];
  const main = template.resources.find(
    (resource) => resource.ui === "line" || resource.ui === "guitar",
  );
  result.push({
    key: main
      ? resourceKey("bar", main.id)
      : `bar:template:${template.templateId}`,
    label: t("gameOverlay.resource.section.bar"),
    content: { type: "bar" },
  });
  // The prefab draws the orb to the right of the bar; it is its own section so
  // it can be placed, scaled and shown without the bar.
  const axeBall = template.resources.find(
    (resource) => resource.ui === "axeBall",
  );
  if (axeBall && layout.axeBall) {
    result.push({
      key: resourceKey("axeBall", axeBall.id),
      label: t("gameOverlay.resource.section.axeBall"),
      content: { type: "axeBall" },
    });
  }
  const dot = template.resources.find((resource) => resource.ui === "dot");
  if (dot) {
    result.push({
      key: resourceKey("charges", dot.id),
      label: t("gameOverlay.resource.section.dots"),
      content: { type: "dots" },
    });
  }
  const sider = template.resources.find(
    (resource) => resource.ui === "siderLine",
  );
  if (sider && layout.siderLine) {
    result.push({
      key: resourceKey("siderLine", sider.id),
      label: t("gameOverlay.resource.section.siderLine"),
      content: { type: "siderLine" },
    });
  }
  const resources = findResourcesByClass(classKey);
  for (const definition of resources) {
    if (definition.type !== "flowerRotation") continue;
    result.push({
      key: getResourceSectionKey(definition),
      label: definition.label,
      content: { type: "flowerRotation", definition },
    });
  }
  result.push({
    key: PROFESSION_COUNT_SECTION_KEY,
    label: t("gameOverlay.resource.section.professionCount"),
    content: { type: "professionCount" },
  });
  // After the counter, so sections without a stored position keep the
  // stacked default they had before stack rings existed.
  for (const definition of resources) {
    if (definition.type !== "stackRing") continue;
    result.push({
      key: getResourceSectionKey(definition),
      label: definition.label,
      content: { type: "stackRing", definition },
    });
  }
  return result;
}

type ProfileLayoutSource = Pick<
  SkillMonitorProfile,
  "selectedClass" | "resourceSectionLayouts"
> & {
  overlayPositions?: Partial<
    Pick<SkillMonitorProfile["overlayPositions"], "resourceGroup">
  >;
  overlaySizes?: Partial<
    Pick<SkillMonitorProfile["overlaySizes"], "resourceGroupScale">
  >;
};

function clampScale(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RESOURCE_SECTION_SCALE;
  return Math.max(0.5, Math.min(2.5, value));
}

function isPoint(value: unknown): value is Point {
  return (
    typeof value === "object" &&
    value !== null &&
    Number.isFinite((value as Point).x) &&
    Number.isFinite((value as Point).y)
  );
}

/**
 * One section per class resource part, in `sectionEntries` order. Stored
 * layouts override the legacy single-panel position/scale defaults; the
 * defaults stack sections vertically so an un-customised profile still reads
 * like the old combined panel.
 */
export function ensureResourceSections(
  profile: ProfileLayoutSource | null | undefined,
  classKey = profile?.selectedClass ?? "",
): ResourceSection[] {
  const basePosition =
    profile?.overlayPositions?.resourceGroup ??
    DEFAULT_RESOURCE_SECTION_POSITION;
  const baseScale = clampScale(
    profile?.overlaySizes?.resourceGroupScale ?? DEFAULT_RESOURCE_SECTION_SCALE,
  );
  const stored = profile?.resourceSectionLayouts ?? {};

  return sectionEntries(classKey).map((entry, index) => {
    const override = stored[entry.key];
    return {
      ...entry,
      layout: {
        position: isPoint(override?.position)
          ? override.position
          : {
              x: basePosition.x,
              y: basePosition.y + index * RESOURCE_SECTION_STACK_OFFSET,
            },
        scale:
          override?.scale !== undefined
            ? clampScale(override.scale)
            : baseScale,
        visible: override?.visible ?? true,
      },
    };
  });
}

export function updateResourceSectionLayout(
  profile: SkillMonitorProfile,
  key: string,
  patch: Partial<ResourceSectionLayout>,
): SkillMonitorProfile {
  const sections = ensureResourceSections(profile);
  const current =
    sections.find((section) => section.key === key)?.layout ??
    profile.resourceSectionLayouts?.[key];
  if (!current) return profile;
  return {
    ...profile,
    resourceSectionLayouts: {
      ...(profile.resourceSectionLayouts ?? {}),
      [key]: { ...current, ...patch },
    },
  };
}

/** Drops stored position/scale (keeps `visible`) so defaults apply again. */
export function resetResourceSectionLayouts(
  layouts: Record<string, ResourceSectionOverride> | undefined,
  fields: ("position" | "scale")[],
): Record<string, ResourceSectionOverride> {
  if (!layouts) return {};
  const result: Record<string, ResourceSectionOverride> = {};
  for (const [key, layout] of Object.entries(layouts)) {
    const next = { ...layout };
    for (const field of fields) delete next[field];
    result[key] = next;
  }
  return result;
}

/**
 * Buffs drawn by the hand-configured sections that are actually rendered:
 * master resource toggle on and the section itself not hidden. They are
 * published and kept out of the monitor-all catch-all; hiding a section
 * returns its buffs to the ordinary behaviour.
 */
export function shownResourceOwnedBuffIds(
  profile: ProfileLayoutSource & {
    overlayVisibility?: { showResourceGroup?: boolean };
  },
): number[] {
  if (profile.overlayVisibility?.showResourceGroup !== true) return [];
  return ensureResourceSections(profile).flatMap(({ content, layout }) =>
    layout.visible &&
    (content.type === "flowerRotation" || content.type === "stackRing")
      ? getResourceOwnedBuffIds(content.definition)
      : [],
  );
}
