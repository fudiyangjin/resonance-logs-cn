/** One-way conversion of normalized legacy profiles into loadout-owned layouts. */
import {
  deepCloneSettings,
  createDefaultMinimapConfig,
  type MonitoringSettingsState,
  type Loadout,
  type MinimapConfig,
} from "../settings-store";
import { isReplaceableStarterLoadout } from "../starter-loadout";
import {
  type MonitoringContent,
  skillContent,
  monsterContent,
} from "../profile-content";
import {
  damageContent,
  defaultSkillDamageLayout,
} from "../skill-damage-settings";
import { buffCompositeIds } from "../buff-composites";
import type { RowStyle } from "../hud-text-row";
import type { StoredLayoutFrame } from "./transform";
import type { HudDisplayPreferences } from "./displays";
import { extractPanels } from "./legacy-geometry";
import {
  emptyLocalLayout,
  normalizePanel,
  orphanedCompositePanel,
  panelKey,
  type DeviceLayouts,
  type Panels,
} from "./model";

export type LegacyMapPanels = Partial<
  Pick<MinimapConfig, "mapPanel" | "infoPanel">
>;
const mapKeys = ["mapPanel", "infoPanel"] as const;
function addMapPanels(
  panels: Panels,
  maps: Pick<MinimapConfig, "mapPanel" | "infoPanel">,
) {
  for (const key of mapKeys) {
    const rect = maps[key];
    panels["minimap:" + key] = normalizePanel({
      position: rect,
      scale: rect.scale,
      width: rect.width,
    });
  }
}

/** v14 let users keep a profile without binding it to any loadout. Its
 * dynamic keys already include the profile id, so the first new owner
 * can take them unchanged. Fixed slots belong to that owner's layout. */
function* unboundProfiles(state: MonitoringContent) {
  const { items } = state.loadouts;
  const base = items[0];
  if (!base) return;
  for (const [domain, field, profiles] of [
    ["game", "skillProfileId", state.skillMonitor.profiles],
    ["monster", "monsterProfileId", state.monsterMonitor.profiles],
    ["damage", "damageProfileId", state.skillDamage.profiles],
  ] as const) {
    const used = new Set(items.map((item) => item[field]));
    for (const { id } of profiles) {
      if (!used.has(id))
        yield {
          domain,
          key: domain + ":" + id,
          owner: { ...base, [field]: id },
        };
    }
  }
}

export function separateLayouts(
  state: MonitoringSettingsState,
  fromLegacy: boolean,
  styles: readonly RowStyle[],
  maps: LegacyMapPanels = {},
): MonitoringContent {
  const skills = new Map(state.skillMonitor.profiles.map((p) => [p.id, p]));
  const monsters = new Map(state.monsterMonitor.profiles.map((p) => [p.id, p]));
  const damages = new Map(state.skillDamage.profiles.map((p) => [p.id, p]));
  const layouts = state.loadouts.layoutsById;
  const defaults = createDefaultMinimapConfig();
  // Raw plugin snapshots can omit either untouched rectangle. Both need
  // explicit coordinates before the legacy window offsets are translated.
  const rectangles = {
    mapPanel: { ...defaults.mapPanel, ...maps.mapPanel },
    infoPanel: { ...defaults.infoPanel, ...maps.infoPanel },
  };
  const mapMoved =
    fromLegacy &&
    mapKeys.some((key) => {
      const rect = rectangles[key],
        initial = defaults[key];
      return (
        rect &&
        (rect.x !== initial.x ||
          rect.y !== initial.y ||
          rect.scale !== initial.scale ||
          rect.width !== initial.width)
      );
    });
  state.loadouts.layoutsById = Object.fromEntries(
    state.loadouts.items.map((loadout) => {
      const panels: Panels = {};
      if (fromLegacy) {
        const skill = skills.get(loadout.skillProfileId)!;
        const monster = monsters.get(loadout.monsterProfileId)!;
        const damage = damages.get(loadout.damageProfileId)!;
        if (
          loadout.starterPlaceholder &&
          (mapMoved ||
            !isReplaceableStarterLoadout(loadout, skill, monster) ||
            damage.groups.some(({ layout }, index) => {
              const initial = defaultSkillDamageLayout(index);
              return (
                layout &&
                (layout.x !== initial.x ||
                  layout.y !== initial.y ||
                  layout.scale !== initial.scale)
              );
            }))
        )
          loadout.starterPlaceholder = false;
        for (const [id, p] of Object.entries(
          extractPanels({ skill, monster, damage }, styles),
        )) {
          if (Object.keys(p).length) panels[panelKey(loadout, id)] = p;
        }
        addMapPanels(panels, rectangles);
      } else {
        for (const [key, value] of Object.entries(
          layouts?.[loadout.id]?.panels ?? {},
        )) {
          if (!value || typeof value !== "object") continue;
          const panel = normalizePanel(value);
          if (Object.keys(panel).length) panels[key] = panel;
        }
      }
      return [loadout.id, { panels }];
    }),
  );
  if (fromLegacy) {
    for (const { domain, key, owner } of unboundProfiles(state)) {
      const source = extractPanels(
        {
          skill: skills.get(owner.skillProfileId)!,
          monster: monsters.get(owner.monsterProfileId)!,
          damage: damages.get(owner.damageProfileId)!,
        },
        styles,
      );
      const pending: Panels = {};
      for (const [id, value] of Object.entries(source)) {
        if (!id.startsWith(domain + ":") || !Object.keys(value).length)
          continue;
        const stored = panelKey(owner, id);
        if (stored !== id) pending[stored] = value;
      }
      if (Object.keys(pending).length)
        (state.loadouts.pendingLayouts ??= {})[key] = pending;
    }
  }
  return {
    ...state,
    skillMonitor: {
      ...state.skillMonitor,
      profiles: state.skillMonitor.profiles.map((profile) =>
        skillContent(profile),
      ),
    },
    monsterMonitor: {
      ...monsterContent(state.monsterMonitor),
      profiles: state.monsterMonitor.profiles.map((profile) =>
        monsterContent(profile),
      ),
    },
    skillDamage: { profiles: state.skillDamage.profiles.map(damageContent) },
  };
}

/** A v14 side-screen key consists of a profile-specific prefix and a target id. */
function legacyKeys(loadout: Loadout) {
  return [
    "game:" + loadout.skillProfileId + "/",
    "monster:" + loadout.monsterProfileId + "/",
    "damage:" + loadout.damageProfileId + "/",
    "minimap/",
  ];
}

function validRect(rect: StoredLayoutFrame["game"] | undefined) {
  return (
    rect &&
    Number.isFinite(rect.left) &&
    Number.isFinite(rect.top) &&
    Number.isFinite(rect.width) &&
    rect.width > 0 &&
    Number.isFinite(rect.height) &&
    rect.height > 0
  );
}

function migratePlacements(
  owner: Loadout,
  source: HudDisplayPreferences["placements"],
  panels: Panels,
  composites: ReadonlySet<number>,
  unboundKey?: string,
): HudDisplayPreferences["placements"] {
  const placements: HudDisplayPreferences["placements"] = {};
  const prefixes = unboundKey ? [unboundKey + "/"] : legacyKeys(owner);
  for (const [key, placement] of Object.entries(source)) {
    const prefix = prefixes.find((s) => key.startsWith(s));
    if (!prefix) continue;
    const id = key.slice(prefix.length);
    if (!id.startsWith(prefix.split(/[:/]/)[0] + ":")) continue;
    if (
      typeof placement?.displayId !== "string" ||
      !placement.displayId ||
      !Number.isFinite(placement.x) ||
      !Number.isFinite(placement.y)
    ) {
      console.warn("[hud-layout] Invalid display placement ignored", id);
      continue;
    }
    const storageKey = panelKey(owner, id);
    if (unboundKey && storageKey === id) continue;
    if (orphanedCompositePanel(storageKey, composites)) continue;
    if (
      !panels[storageKey] &&
      !/^game:(resource|category|buff):/.test(id) &&
      !id.startsWith("minimap:") &&
      !id.startsWith("monster:teammateCdSlots:")
    )
      continue;
    placements[storageKey] = { ...placement };
  }
  return placements;
}

export function migrateDeviceLayouts(
  state: MonitoringContent,
  legacy: Partial<HudDisplayPreferences> & Partial<DeviceLayouts>,
  frame: StoredLayoutFrame | null,
): DeviceLayouts {
  const devices: DeviceLayouts = { byLoadout: {} };
  const source = legacy.placements ?? {};
  const composites = buffCompositeIds(state.skillMonitor.buffComposites);
  for (const owner of state.loadouts.items) {
    const local = emptyLocalLayout();
    local.multiScreen = legacy.multiScreen === true;
    local.baseDisplayId =
      typeof legacy.baseDisplayId === "string" ? legacy.baseDisplayId : null;
    const panels = state.loadouts.layoutsById[owner.id]?.panels ?? {};
    if (
      frame &&
      validRect(frame.game) &&
      Number.isFinite(frame.width) &&
      frame.width > 0 &&
      Number.isFinite(frame.height) &&
      frame.height > 0 &&
      typeof frame.monitorKey === "string"
    ) {
      const points = new Set(
        Object.values(panels).flatMap(({ position: p }) =>
          p ? [p.x + "," + p.y] : [],
        ),
      );
      local.frame = deepCloneSettings({
        ...frame,
        panels: Array.isArray(frame.panels)
          ? frame.panels.filter(
              (panel) =>
                panel?.at &&
                validRect(panel.box) &&
                points.has(panel.at.x + "," + panel.at.y),
            )
          : [],
      });
    }
    local.placements = migratePlacements(owner, source, panels, composites);
    if (
      local.multiScreen ||
      local.baseDisplayId ||
      Object.keys(local.placements).length
    )
      owner.starterPlaceholder = false;
    devices.byLoadout[owner.id] = local;
  }
  for (const { key, owner } of unboundProfiles(state)) {
    const panels = state.loadouts.pendingLayouts?.[key] ?? {};
    const placements = migratePlacements(
      owner,
      source,
      panels,
      composites,
      key,
    );
    if (Object.keys(placements).length)
      (devices.pendingPlacements ??= {})[key] = placements;
  }
  return devices;
}
