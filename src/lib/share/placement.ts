/**
 * Older bundles carry some geometry inside content and appearance items.
 * Keep that wire format, but let only layout rows move an existing panel.
 */
import * as v from "valibot";
import { extractPanels, withPanels } from "$lib/hud-layout/legacy-geometry";
import {
  DEFAULT_ICON_SIZE,
  type LayoutTransform,
} from "$lib/hud-layout/transform";
import { INDIVIDUAL_ALL_GROUP_POSITION } from "$lib/hud-layout/walk";
import { finiteNumberSchema, pointSchema } from "$lib/loadout-import";
import {
  normalizePanel,
  samePanel,
  type PanelLayout,
  type Panels,
} from "$lib/hud-layout/model";
import { skillContent, monsterContent } from "../profile-content";
import { ensureResourceSections } from "$lib/resource-sections";
import { PANEL_ATTR_STYLE_FIELDS } from "./ownership";
import type { ImportPlan, PlanRow } from "./plan";
import type { KindId, ProfileSet, ShareBundle } from "./types";
import type { Unpacked } from "./unpack";

export function withoutMixedPlacement(
  id: KindId,
  data: Record<string, unknown>,
) {
  switch (id) {
    case "layout.skill": {
      const sizes = { ...(data["overlaySizes"] as Record<string, unknown>) };
      for (const key of PANEL_ATTR_STYLE_FIELDS) delete sizes[key];
      return { ...data, overlaySizes: sizes };
    }
    case "skill.options":
    case "skill.resources":
    case "skill.style":
      return skillContent(data);
    case "monster.style":
      return monsterContent(data);
    case "panel.custom":
      if (data["style"]) return { ...data, style: withoutWidth(data["style"]) };
      return data;
    case "monster.buffPanelStyle":
      return withoutWidth(data);
    default:
      return data;
  }
}

function withoutWidth(style: unknown) {
  const copy = { ...(style as Record<string, unknown>) };
  delete copy["rowWidth"];
  return copy;
}

/** The layout row that controls this panel, and the older item carrying
 * its width, resource override, grid geometry or teammate CD offset. */
function companion(id: string): [string, string] | null {
  if (id === "game:individualAllGroup")
    return ["layout.skill|", "skill.options|"];
  if (id.startsWith("game:resource:"))
    return ["layout.skill|", "skill.resources|"];
  if (id === "game:textBuffPanel") return ["layout.skill|", "skill.style|"];
  if (id.startsWith("game:customPanel:"))
    return [
      "layout.skill|",
      "panel.custom|" + id.slice("game:customPanel:".length),
    ];
  if (id.startsWith("monster:buff:")) {
    const key = id.slice("monster:buff:".length);
    return ["layout.monsterBuffPanel|" + key, "monster.buffPanelStyle|" + key];
  }
  if (id.startsWith("monster:")) return ["layout.monster|", "monster.style|"];
  return null;
}

/** Only these fields come from the companion. The normal layout row owns
 * the rest, including the position of a custom or monster buff panel. */
function extra(id: string, panel: PanelLayout): PanelLayout {
  if (id === "game:individualAllGroup" || id.startsWith("game:resource:"))
    return panel;
  return id.startsWith("monster:teammateCdSlots:")
    ? { nudge: panel.nudge }
    : { width: panel.width };
}

/** Keep the format-1 fields when their items travel together. A layout
 * shared alone carries just the fields its missing companions would own. */
export function detachedPanels(set: ProfileSet, selected: ReadonlySet<string>) {
  const layouts = new Map<string, Panels>();
  if (![...selected].some((id) => id.startsWith("layout."))) return layouts;
  for (const [id, value] of Object.entries(extractPanels(set))) {
    const pair = companion(id);
    if (!pair || !selected.has(pair[0]) || selected.has(pair[1])) continue;
    const panel = normalizePanel(extra(id, value));
    if (!Object.keys(panel).length) continue;
    const panels = layouts.get(pair[0]) ?? {};
    panels[id] = panel;
    layouts.set(pair[0], panels);
  }
  return layouts;
}

export const detachedPanelsSchema = v.record(
  v.string(),
  v.object({
    position: v.optional(pointSchema),
    scale: v.optional(finiteNumberSchema),
    iconSize: v.optional(finiteNumberSchema),
    width: v.optional(finiteNumberSchema),
    nudge: v.optional(pointSchema),
  }),
);

export function readDetachedPanels(
  origin: string,
  panels: Panels,
  t: LayoutTransform | null,
): Panels {
  const result: Panels = {};
  for (const [id, value] of Object.entries(panels)) {
    if (companion(id)?.[0] !== origin) continue;
    const panel = normalizePanel(extra(id, value));
    if (t) {
      if (panel.position) panel.position = t.point(panel.position);
      if (panel.scale) panel.scale = t.scale(panel.scale);
      if (panel.iconSize) panel.iconSize = t.icon(panel.iconSize);
    }
    result[id] = panel;
  }
  return result;
}

/** Both file formats predate the grid offsets and roster width. Their
 * normalizers supply zero offsets and a fixed width when omitted. */
export function omittedMonsterGeometry(style: Partial<ProfileSet["monster"]>) {
  const roster = style.rosterPanelStyle;
  return {
    offsets: (["five", "twenty"] as const).filter(
      (kind) => !style.teammateCdPanelStyle?.slots?.[kind]?.nudge,
    ),
    rosterWidth: !roster || !("rowWidth" in roster || "width" in roster),
  };
}

/** Validation and frame transforms may supply defaults for panels an older
 * bundle never carried. Keep the target's values for those fields. */
export function retainOmittedLayout(
  target: ProfileSet,
  data: Map<string, unknown>,
  bundle: ShareBundle,
  composites: ReadonlyMap<number, number>,
) {
  type Fields = Record<string, unknown>;
  type Block = { overlayPositions: Fields; overlaySizes: Fields };
  function supplied(local: object, author: Fields, raw: Fields) {
    const merged: Fields = { ...author };
    for (const [key, value] of Object.entries(local)) {
      if (!Object.hasOwn(raw, key)) merged[key] = value;
    }
    return merged;
  }
  for (const domain of ["skill", "monster"] as const) {
    const kind = "layout." + domain;
    const author = data.get(kind + "|") as Block | undefined;
    if (!author) continue;
    const raw = bundle.items.find(
      (item) => item.kind === kind && item.key === "",
    )!.data as Block;
    const local = target[domain];
    const positions = supplied(
      local.overlayPositions,
      author.overlayPositions,
      raw.overlayPositions,
    );
    const sizes = supplied(
      local.overlaySizes,
      author.overlaySizes,
      raw.overlaySizes,
    );
    if (domain === "skill") {
      // Layout maps can be sparse, including a placed icon whose scale
      // was generated during a frame transform. Compare remapped keys.
      for (const [points, pixels] of [
        ["iconBuffPositions", "iconBuffSizes"],
        ["categoryIconPositions", "categoryIconSizes"],
      ] as const) {
        positions[points] = {
          ...target.skill.overlayPositions[points],
          ...(positions[points] as Fields),
        };
        const provided = Object.keys(
          (raw.overlaySizes[pixels] ?? {}) as Fields,
        );
        const explicit = new Set(
          provided.map((id) =>
            pixels === "iconBuffSizes"
              ? String(composites.get(Number(id)) ?? id)
              : id,
          ),
        );
        const merged = { ...(sizes[pixels] as Fields) };
        for (const [id, value] of Object.entries(
          target.skill.overlaySizes[pixels] ?? {},
        ))
          if (!explicit.has(id)) merged[id] = value;
        sizes[pixels] = merged;
      }
    }
    data.set(kind + "|", {
      ...author,
      overlayPositions: positions,
      overlaySizes: sizes,
    });
  }
}

export function planPlacement(
  source: ProfileSet,
  target: ProfileSet,
  { data, bundle, panels: detached }: Unpacked,
) {
  const existing = extractPanels(target);
  if (target.parkedCatchAll)
    existing["game:individualAllGroup"] = {
      position: INDIVIDUAL_ALL_GROUP_POSITION,
      iconSize: DEFAULT_ICON_SIZE,
      ...target.parkedCatchAll,
    };
  const incoming = extractPanels(source);
  if (data.has("monster.style|")) {
    const style = bundle.items.find(
      (item) => item.kind === "monster.style" && item.key === "",
    )!.data as Partial<ProfileSet["monster"]>;
    const omitted = omittedMonsterGeometry(style);
    for (const kind of omitted.offsets)
      delete incoming["monster:teammateCdSlots:" + kind];
    if (omitted.rosterWidth) delete incoming["monster:rosterPanel"]?.width;
  }
  // A section following the group's defaults is still an existing panel.
  if (data.has("skill.resources|") || data.has("layout.skill|"))
    for (const section of ensureResourceSections(target.skill))
      existing["game:resource:" + section.key] ??= {};
  Object.assign(incoming, detached);
  return [
    ...new Set([...Object.keys(existing), ...Object.keys(incoming)]),
  ].flatMap((id) => {
    const pair = companion(id);
    if (!pair || (!data.has(pair[1]) && !detached[id])) return [];
    const [layout, item] = pair;
    const local = existing[id] && extra(id, existing[id]);
    // Merge just the values the author supplied. An automatic width
    // or an inherited scale is represented by an absent field.
    const author = incoming[id]
      ? { ...local, ...normalizePanel(extra(id, incoming[id])) }
      : local;
    const differs = !!(local && author && !samePanel(local, author));
    return [{ id, layout, item, local, author, differs }];
  });
}

export function mergePlacement(
  plan: ImportPlan,
  rows: readonly PlanRow[],
  draft: ProfileSet,
): ProfileSet {
  const selected = new Set(
    rows.filter((row) => row.selectable).map((row) => row.origin),
  );
  const changes: Panels = {};
  let applied: Panels | undefined;
  for (const { id, layout, item, local, author } of plan.placement) {
    const value = selected.has(layout)
      ? author
      : plan.mode === "merge" && selected.has(item)
        ? local
        : undefined;
    if (!value) continue;
    applied ??= extractPanels(draft);
    const current = applied[id] ?? {};
    if (!samePanel(extra(id, current), value)) changes[id] = value;
  }
  return Object.keys(changes).length ? withPanels(draft, changes) : draft;
}
