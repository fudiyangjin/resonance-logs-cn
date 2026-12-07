/**
 * @file Grouping items for the pickers: monitored content by area, then
 * panel looks and layout, each split by item kind.
 */
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import { kindTitle } from "./kind";
import { kindOf, kindOrder } from "./registry";
import { listRefs } from "./bundle";
import type { PlanRow, RowState } from "./plan";
import {
  refId,
  type Category,
  type Domain,
  type KindId,
  type ProfileSet,
} from "./types";

export type TreeItem = {
  id: string;
  kind: KindId;
  domain: Domain;
  category: Category;
  title: string;
  subtitle?: string;
  state?: RowState;
  /** Extra line, e.g. which fields differ. */
  note?: string;
  warning?: string;
  disabled: boolean;
};

export type TreeGroup = { id: string; title: string; items: TreeItem[] };
export type TreeSection = { id: string; title: string; groups: TreeGroup[] };

const SECTION_ORDER = [
  "skill",
  "monster",
  "live",
  "damage",
  "appearance",
  "layout",
] as const;
type SectionId = (typeof SECTION_ORDER)[number];

function sectionOf(item: TreeItem): SectionId {
  return item.category === "content" ? item.domain : item.category;
}

export function sectionTitle(id: string): string {
  return t(`share.section.${id}` as MessageKey);
}

export function buildTree(items: readonly TreeItem[]): TreeSection[] {
  const sections = new Map<SectionId, Map<KindId, TreeItem[]>>();
  for (const item of items) {
    const section = sectionOf(item);
    const groups = sections.get(section) ?? new Map<KindId, TreeItem[]>();
    sections.set(section, groups);
    const list = groups.get(item.kind) ?? [];
    list.push(item);
    groups.set(item.kind, list);
  }
  return SECTION_ORDER.flatMap((section): TreeSection[] => {
    const groups = sections.get(section);
    if (!groups) return [];
    return [
      {
        id: section,
        title: sectionTitle(section),
        groups: [...groups.entries()]
          .sort(([a], [b]) => kindOrder(a) - kindOrder(b))
          .map(([kind, list]) => ({
            id: `${section}:${kind}`,
            title: kindTitle(kind),
            items: list,
          })),
      },
    ];
  });
}

/** Everything a loadout holds, for the share picker. */
export function publishItems(set: ProfileSet): TreeItem[] {
  return listRefs(set).map((ref) => {
    const kind = kindOf(ref.kind)!;
    const label = kind.describe(set, ref.key, kind.extract(set, ref.key));
    return {
      id: refId(ref),
      kind: kind.id,
      domain: kind.domain,
      category: kind.category,
      title: label.title,
      ...(label.subtitle ? { subtitle: label.subtitle } : {}),
      disabled: false,
    };
  });
}

/** Why an invalid row could not be read, or which fields a changed row changes. */
function rowNote(row: PlanRow): string | undefined {
  if (row.issue) return row.issue;
  if (row.state !== "differs" || row.singleton) return undefined;
  return row.changes.length > 0
    ? t("share.import.differsIn", { fields: row.changes.join(", ") })
    : undefined;
}

export function planItems(rows: readonly PlanRow[]): TreeItem[] {
  const includedWith = new Map<string, string>();
  for (const panel of rows) {
    if (panel.kind === "monster.buffPanel") {
      for (const dependency of panel.deps)
        includedWith.set(dependency, panel.title);
    }
  }
  return rows.map((row) => {
    const note = rowNote(row);
    const panel =
      row.kind === "monster.buff" ? includedWith.get(row.origin) : undefined;
    const subtitle = panel
      ? t("monsterBuffPanel.includedWith", { name: panel })
      : row.subtitle;
    return {
      id: row.origin,
      kind: row.kind,
      domain: row.domain,
      category: row.category,
      title: row.title,
      ...(subtitle ? { subtitle } : {}),
      state: row.state,
      ...(note ? { note } : {}),
      ...(row.foreignClass
        ? {
            warning: t("share.import.foreignClass", {
              className: row.foreignClass,
            }),
          }
        : {}),
      disabled: !row.selectable,
    };
  });
}
