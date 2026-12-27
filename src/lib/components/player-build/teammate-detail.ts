import type { PlayerBuildSnapshot, TeammateDetail } from "$lib/bindings";
import { classRole, type ClassRole } from "$lib/class-roles";
import catalog from "$lib/config/teammate_detail.json";
import type { AppLocale } from "$lib/i18n/locales";
import type { MessageKey } from "$lib/i18n/messages";

// StarResonanceTool/scripts/extract_teammate_detail.py fits each spec to the same SVG viewBox.
type Spec = {
  classId: number;
  nodes: {
    id: number;
    x: number;
    y: number;
    type: number;
    icon: string;
    buffId: number | null;
    next: number[];
  }[];
};

// The game's large-node sprites and lit branch colors are keyed by party role.
const talentThemes = {
  dps: { frame: "red", line: "#ff7c6d", sky: "#200f09", glow: "#a24d4e" },
  healer: { frame: "green", line: "#6dffcb", sky: "#061b13", glow: "#378363" },
  tank: { frame: "blue", line: "#6dd3ff", sky: "#10172d", glow: "#376b9c" },
};
export type TalentTree = Spec & { theme: (typeof talentThemes)[ClassRole] };

type Gear = {
  icon: string;
  quality: number;
  minLevel: number;
  maxLevel: number;
  stats: number;
};

const equipment: Record<number, Gear> = catalog.equipment;
const partIcons: Record<number, string> = catalog.partIcons;
// Each profile contains [rating ID, maximum] pairs by school. Key 0 is
// independent of school. A zero rating ID marks a random choice.
const statProfiles: Partial<Record<number, number[][]>>[] =
  catalog.statProfiles;
const factorBuffs: Record<
  number,
  {
    icon: string;
    type: number;
    index: number;
    classes: number[];
    school: number;
  }
> = catalog.factors;
// Embedded item ID -> [shared Buff ID, grade]. A Buff alone has no grade.
const factorItems: Record<number, number[]> = catalog.factorItems;
const specs: Record<number, Spec> = catalog.specs;
const roots: Record<number, Record<number, number>> = catalog.seasonRoots;

const ratingLabels: Record<number, MessageKey> = {
  11112: "teammateDetail.crit",
  11122: "game.panelAttr.11930",
  11132: "game.panelAttr.11780",
  11142: "game.panelAttr.11940",
  11152: "game.panelAttr.11950",
};

// Display by type and X number. Packet order varies even for the same player.
const factorTypes: Record<number, { order: number; label: MessageKey }> = {
  3: { order: 0, label: "teammateDetail.inspiration" },
  7: { order: 1, label: "teammateDetail.singularity" },
  4: { order: 2, label: "teammateDetail.classStasis" },
  2: { order: 3, label: "teammateDetail.stasis" },
};

const imprintQualities: Record<number, MessageKey> = {
  2: "teammateDetail.imprintBlue",
  3: "teammateDetail.imprintPurple",
  4: "teammateDetail.imprintGold",
  5: "teammateDetail.imprintRed",
};

type DetailNames = {
  equipment: Record<number, string>;
  factors: Record<number, string>;
  parts: Record<number, string>;
  seasonRoots: Record<number, string>;
  imprints: Record<number, Record<number, string>>;
};

export async function loadDetailNames(locale: AppLocale): Promise<DetailNames> {
  const [{ default: names }, { default: imprints }] =
    await nameLoaders[locale]();
  return { ...names, imprints };
}

const nameLoaders = {
  "en-US": () =>
    Promise.all([
      import("$lib/config/en-US/teammate_detail_names.json"),
      import("$lib/config/en-US/imprint_names.json"),
    ]),
  "ja-JP": () =>
    Promise.all([
      import("$lib/config/ja-JP/teammate_detail_names.json"),
      import("$lib/config/ja-JP/imprint_names.json"),
    ]),
  "zh-CN": () =>
    Promise.all([
      import("$lib/config/teammate_detail_names.json"),
      import("$lib/config/imprint_names.json"),
    ]),
};

export type ImprintGroup = {
  groupId: number;
  name: string;
  total: number;
  qualities: { quality: number; label: MessageKey; count: number }[];
};

// The snapshot already counts distinct instances by group and quality.
// Display several qualities beside one localized effect, without changing the snapshot.
function imprintGroups(detail: TeammateDetail, names: DetailNames) {
  const effects = detail.seasonId && names.imprints[detail.seasonId];
  if (!effects || !detail.imprints?.entries) return [];
  const groups = new Map<number, ImprintGroup>();
  for (const { groupId, quality, count } of detail.imprints.entries) {
    const name = effects[groupId];
    const label = imprintQualities[quality];
    if (!name || !label || count <= 0) continue;
    let group = groups.get(groupId);
    if (!group) {
      group = { groupId, name, total: 0, qualities: [] };
      groups.set(groupId, group);
    }
    group.total += count;
    group.qualities.push({ quality, label, count });
  }
  for (const group of groups.values()) {
    group.qualities.sort((a, b) => b.quality - a.quality);
  }
  return [...groups.values()].sort(
    (a, b) => b.total - a.total || a.groupId - b.groupId,
  );
}

// The overlay and history group by the same visible parts of a build.
// Explicitly empty local lists take precedence over inferred Buff matches.
export function resolveBuild(source: TeammateDetail | PlayerBuildSnapshot) {
  const history = "detail" in source;
  const detail = history ? source.detail : source;
  const directNodes = history ? source.talentNodeIds : null;
  const directTemplates = history ? source.templateIds : null;
  const directFactors = history ? source.factorItemIds : null;
  const schoolId = detail.schoolId ?? 0;
  const school = specs[schoolId];
  const classId = detail.classId ?? school?.classId;
  const role = school && classRole(school.classId);
  const spec =
    role && school.classId === classId
      ? { ...school, theme: talentThemes[role] }
      : undefined;
  // The wire order varies. Keep the eleven slots stable, including empty ones.
  const slots = Array<number | null>(11).fill(null);
  for (const { slot, equipId } of detail.equipment) {
    if (slot >= 200 && slot <= 210) slots[slot - 200] = equipId;
  }
  const buffs = new Set(detail.selfBuffIds);
  const selected = directNodes == null ? null : new Set(directNodes);
  const activeIds = new Set<number>();
  // Traverse in catalog order, ignoring common and other specializations' nodes.
  for (const node of spec?.nodes ?? []) {
    // Before S5, schools 119 and 120 shared this buff. Only school 120
    // changed its ID. Unknown-season recordings may still carry the old ID.
    const legacyBuff =
      schoolId === 120 &&
      node.id === 1366001 &&
      (detail.seasonId ?? 0) < 5 &&
      buffs.has(2207490);
    if (
      selected
        ? selected.has(node.id)
        : legacyBuff || (node.buffId != null && buffs.has(node.buffId))
    ) {
      activeIds.add(node.id);
    }
  }
  const season = detail.seasonId == null ? undefined : roots[detail.seasonId];
  const templates = new Set(directTemplates);
  // The factor catalog covers S4. Keep its matches for snapshots without a
  // known season, and preserve unrecognized item IDs in history grouping.
  const allowS4Factors =
    detail.seasonId == null || detail.seasonId === 0 || detail.seasonId === 4;
  const factors = new Set<number>();
  for (const id of directFactors ?? []) {
    if (allowS4Factors || !factorItems[id]) factors.add(id);
  }
  for (const id of buffs) {
    const template = season?.[id];
    if (directTemplates == null && template != null) templates.add(template);
    if (allowS4Factors && directFactors == null && factorBuffs[id]) {
      factors.add(id);
    }
  }
  return {
    detail,
    classId,
    spec,
    slots,
    activeIds,
    directTalents: selected != null,
    directFactors: directFactors != null,
    templateIds: [...templates].sort((a, b) => a - b),
    factorIds: [...factors].sort((a, b) => a - b),
  };
}

export function teammateDetailView(
  source: TeammateDetail | PlayerBuildSnapshot,
  names: DetailNames,
) {
  const build = resolveBuild(source);
  const { detail, slots, spec, classId } = build;
  const schoolId = detail.schoolId ?? 0;
  const rows = slots.map((id, index) => {
    const slot = 200 + index;
    const item = id ? equipment[id] : undefined;
    const profile = item && statProfiles[item.stats];
    const stats = profile?.[spec ? schoolId : 0] ?? profile?.[0] ?? [];
    return {
      slot,
      part: names.parts[slot],
      icon: iconPath(item?.icon ?? partIcons[slot]),
      name: id ? (names.equipment[id] ?? `#${id}`) : undefined,
      quality: item?.quality,
      level: item ? itemLevel(item) : "—",
      stats: stats.flatMap(([rating, maximum]) => {
        const label = rating && ratingLabels[rating];
        return label ? [{ rating, label, maximum }] : [];
      }),
      randomStats: stats.some(([rating]) => rating === 0),
    };
  });
  const factors = [];
  for (const id of build.factorIds) {
    const [buff, grade] = build.directFactors ? (factorItems[id] ?? []) : [id];
    const item = buff && factorBuffs[buff];
    if (!item) continue;
    const type = factorTypes[item.type];
    if (!type) continue;
    const unsuited =
      build.directFactors &&
      ((classId != null &&
        item.classes.length > 0 &&
        !item.classes.includes(classId)) ||
        (schoolId !== 0 && item.school !== 0 && schoolId !== item.school));
    factors.push({
      ...type,
      id,
      grade,
      unsuited,
      name: build.directFactors ? names.factors[id] : undefined,
      icon: iconPath(item.icon),
      index: item.index,
    });
  }
  factors.sort((a, b) => a.order - b.order || a.index - b.index);
  return {
    rows,
    ...build,
    factors,
    imprints: imprintGroups(detail, names),
    seasonName:
      build.templateIds
        .map((id) => names.seasonRoots[id])
        .filter(Boolean)
        .join(" · ") || undefined,
  };
}

function iconPath(icon: string | undefined) {
  if (!icon) return undefined;
  return `/images/teammate/${icon}.png`;
}

function itemLevel({ minLevel, maxLevel }: Gear): string {
  return minLevel === maxLevel ? String(minLevel) : `${minLevel}–${maxLevel}`;
}
