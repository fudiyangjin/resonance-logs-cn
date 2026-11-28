/**
 * @file Skill damage HUD items: damage-number groups. A group names its font
 * by id and name; the font file itself travels in the bundle's `fonts`.
 */
import * as v from "valibot";
import { transformDamageLayout } from "$lib/hud-layout/walk";
import {
  normalizeSkillDamageGroup,
  type SkillDamageGroup,
} from "$lib/skill-damage-settings";
import { clone, defineKind, nullable } from "../kind";
import { skillName } from "../names";

type DamageGroupData = Omit<SkillDamageGroup, "id"> & {
  index: number | null;
  fontName: string | null;
};

export const damageGroupKind = defineKind<DamageGroupData>({
  id: "damage.group",
  version: 1,
  domain: "damage",
  category: "content",
  singleton: false,
  placement: ["index", "layout"],
  relayout: (data, t) => ({
    ...data,
    layout: transformDamageLayout(data.layout, t),
  }),
  // Groups are normalized field by field, like the damage profile import.
  schema: v.pipe(
    v.looseObject({
      index: nullable(v.number()),
      fontName: nullable(v.string()),
    }),
    v.transform((value): DamageGroupData => {
      const { id: _id, ...group } = normalizeSkillDamageGroup({
        ...value,
        id: "share",
      });
      void _id;
      return {
        ...group,
        index: typeof value.index === "number" ? value.index : null,
        fontName: value.fontName ?? null,
      };
    }),
  ),
  list: (set) => set.damage.groups.map((group) => group.id),
  extract: (set, key) => {
    const index = set.damage.groups.findIndex((group) => group.id === key);
    const { id: _id, ...group } = clone(set.damage.groups[index]!);
    void _id;
    return {
      ...group,
      index,
      fontName: group.fontId
        ? (set.globals.fontNames[group.fontId] ?? null)
        : null,
    };
  },
  apply: (set, key, data, ctx) => {
    const { index, fontName, ...group } = clone(data);
    const fontId = ctx.resolveFontId(group.fontId, fontName);
    if (fontId && fontName) set.globals.fontNames[fontId] = fontName;
    set.damage.groups = ctx.orders.placeBy(
      "damage.groups",
      set.damage.groups,
      { ...group, fontId, id: key },
      (item) => item.id,
      index,
    );
  },
  describe: (_set, key, data) => ({
    title: data.name.trim() || key,
    subtitle: data.entries
      .slice(0, 3)
      .map((entry) => entry.alias.trim() || skillName(entry.skillId))
      .join(" · "),
  }),
});
