import * as v from "valibot";
import { monsterBuffPanelSchema, positiveI32Schema } from "$lib/loadout-import";
import {
  createMonsterBuffPanel,
  DEFAULT_MONSTER_BUFF_PANEL,
  indexMonsterBuffs,
} from "$lib/monster-buff-panels";
import { transformCustomPanelGroup } from "$lib/hud-layout/walk";
import { t } from "$lib/i18n/index.svelte";
import type { CustomPanelStyle, Point } from "$lib/settings-store";
import { clone, defineKind, type ItemMembership } from "../kind";
import type { ApplyCtx, ProfileSet, ItemRef } from "../types";

const panelsOf = (set: ProfileSet) => set.monster.monsterBuffPanels;
const keys = (set: ItemMembership) =>
  set.monster.monsterBuffPanels.map((p) => p.id);
const find = (set: ProfileSet, id: string) =>
  panelsOf(set).find((p) => p.id === id);
const label = (set: ProfileSet, id: string) => ({
  title:
    find(set, id)?.name ||
    (id === DEFAULT_MONSTER_BUFF_PANEL ? t("monsterBuffPanel.default") : id),
});

function ensurePanel(set: ProfileSet, id: string) {
  const existing = find(set, id);
  if (existing) return existing;
  const panel = createMonsterBuffPanel(
    set.monster.panelStyle,
    panelsOf(set).length,
    id,
  );
  panelsOf(set).push(panel);
  return panel;
}

type PanelData = {
  name: string;
  members: number[];
  monitorAll?: boolean | undefined;
  index: number;
};
export const monsterBuffPanelKind = defineKind<PanelData>({
  id: "monster.buffPanel",
  version: 1,
  domain: "monster",
  category: "content",
  singleton: false,
  placement: ["index"],
  schema: v.object({
    name: v.string(),
    members: v.pipe(
      v.array(positiveI32Schema),
      v.check((ids) => new Set(ids).size === ids.length, "Duplicate Buff ID"),
    ),
    monitorAll: v.optional(v.boolean()),
    index: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  list: keys,
  extract: (set, key) => {
    const p = find(set, key)!;
    return {
      name: p.name,
      members: p.entries.map((e) => e.buffId),
      ...(key === DEFAULT_MONSTER_BUFF_PANEL
        ? { monitorAll: set.monster.selfAppliedMonitorAll }
        : {}),
      index: panelsOf(set).indexOf(p),
    };
  },
  apply: (set, key, data, ctx) => {
    const panels = panelsOf(set);
    const panel =
      find(set, key) ??
      createMonsterBuffPanel(set.monster.panelStyle, panels.length, key);
    const current = indexMonsterBuffs(panels);
    const incoming = new Set(
      data.members.filter(
        (id) => !ctx.keptMonsterBuffs?.has(id) && current.has(id),
      ),
    );
    const entries = [...incoming].map((buffId) => ({
      buffId,
      scope: current.get(buffId)!.scope,
    }));
    entries.push(...panel.entries.filter((e) => !incoming.has(e.buffId)));
    const otherPanels = panels.map((p) =>
      p.id === key
        ? p
        : { ...p, entries: p.entries.filter((e) => !incoming.has(e.buffId)) },
    );
    set.monster.monsterBuffPanels = ctx.orders.placeBy(
      "monster.buffPanels",
      otherPanels,
      { ...panel, name: data.name, entries },
      (p) => p.id,
      data.index,
    );
    if (key === DEFAULT_MONSTER_BUFF_PANEL && data.monitorAll !== undefined)
      set.monster.selfAppliedMonitorAll = data.monitorAll;
  },
  deps: (set, key) => {
    const ids = new Set(find(set, key)!.entries.map((e) => e.buffId));
    if (key === DEFAULT_MONSTER_BUFF_PANEL) {
      const members = indexMonsterBuffs(panelsOf(set));
      for (const id of [
        ...set.monster.buffPriorityIds,
        ...Object.keys(set.monster.buffAlerts).map(Number),
        ...Object.keys(set.monster.monsterBuffVoiceConfigs ?? {}).map(Number),
      ]) {
        if (!members.has(id)) ids.add(id);
      }
    }
    const refs: ItemRef[] = [...ids].map((id) => ({
      kind: "monster.buff",
      key: String(id),
    }));
    return [
      ...refs,
      { kind: "monster.buffPanelStyle", key },
      { kind: "layout.monsterBuffPanel", key },
    ];
  },
  describe: label,
});

/** Detached presentation items can only change panels present at commit. */
function presentationTarget(set: ProfileSet, key: string, ctx: ApplyCtx) {
  return ctx.unpacking ? ensurePanel(set, key) : find(set, key);
}

export const monsterBuffPanelStyleKind = defineKind<CustomPanelStyle>({
  id: "monster.buffPanelStyle",
  version: 1,
  domain: "monster",
  category: "appearance",
  singleton: false,
  schema: monsterBuffPanelSchema.entries.style as v.GenericSchema<
    unknown,
    CustomPanelStyle
  >,
  list: keys,
  extract: (set, key) => clone(find(set, key)!.style),
  apply: (set, key, data, ctx) => {
    const panel = presentationTarget(set, key, ctx);
    if (panel) panel.style = clone(data);
  },
  describe: label,
});
export const monsterBuffPanelLayoutKind = defineKind<{
  position: Point;
  scale: number;
}>({
  id: "layout.monsterBuffPanel",
  version: 1,
  domain: "monster",
  category: "layout",
  singleton: false,
  schema: v.pick(monsterBuffPanelSchema, ["position", "scale"]),
  list: keys,
  extract: (set, key) => {
    const { position, scale } = find(set, key)!;
    return { position: clone(position), scale };
  },
  apply: (set, key, data, ctx) => {
    const panel = presentationTarget(set, key, ctx);
    if (panel) Object.assign(panel, clone(data));
  },
  relayout: transformCustomPanelGroup,
  describe: label,
});
