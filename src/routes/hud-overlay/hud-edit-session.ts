/**
 * @file The layout an edit session started from, so "undo changes" can put
 * every panel back, on the monitor the session started on, while edit mode
 * stays open.
 *
 * Drag, resize and the reset buttons write settings immediately; this module
 * only remembers what those writes may touch and puts it back by entity id.
 * Whole `overlaySizes` objects are restored because "reset size" also resets
 * the panel-attr gap/font/text style kept there, so a change made to those (or
 * to a buff group's icon size) from the settings page mid-session reverts too.
 * The layout frame is part of it, so undoing a follow of the game window also
 * puts back the window the layout was lined up with (and its prompt). The
 * HUD window's bounds are derived from the selected display mode.
 */
import {
  rememberLayoutFrame,
  storedLayoutFrame,
} from "$lib/hud-layout/local-frame";
import type { StoredLayoutFrame } from "$lib/hud-layout/transform";
import type { HudDisplayPreferences } from "$lib/hud-layout/displays";
import {
  SETTINGS,
  deepCloneSettings,
  type BuffGroup,
  type CustomPanelGroup,
  type MinimapConfig,
  type MonsterMonitorProfileData,
  type OverlayPositions,
  type OverlaySizes,
  type ResourceSectionOverride,
  type SkillMonitorProfile,
  type TeammateCdSlotLayout,
} from "$lib/settings-store";
import {
  normalizeSkillCdRegions,
  type SkillCdRegion,
} from "$lib/skill-cd-layout";
import type {
  SkillDamageLayout,
  SkillDamageProfile,
} from "$lib/skill-damage-settings";
import {
  ensureBuffGroups,
  ensureCustomPanelGroups,
  ensureIndividualMonitorAllGroup,
  ensureOverlayPositions,
  ensureOverlaySizes,
} from "../game-overlay/overlay-utils";

export type SkillProfileLayout = {
  overlayPositions: OverlayPositions;
  overlaySizes: OverlaySizes;
  resourceSectionLayouts: Record<
    string,
    Pick<ResourceSectionOverride, "position" | "scale">
  >;
  buffGroups: Record<string, Pick<BuffGroup, "position" | "iconSize">>;
  skillCdRegions: Record<string, Pick<SkillCdRegion, "position" | "scale">>;
  customPanelGroups: Record<
    string,
    Pick<CustomPanelGroup, "position" | "scale">
  >;
  individualMonitorAllGroup: Pick<BuffGroup, "position" | "iconSize"> | null;
};

type MonsterLayoutSource = Pick<
  MonsterMonitorProfileData,
  | "overlayPositions"
  | "overlaySizes"
  | "teammateCdPanelStyle"
  | "monsterBuffPanels"
>;

export type MonsterLayout = Pick<
  MonsterMonitorProfileData,
  "overlayPositions" | "overlaySizes"
> & {
  /** The team-panel slot grid, which following a resized game window
   * scales; the rest of the style is not layout. */
  teammateCdSlots: TeammateCdSlotLayout;
  buffPanels: Record<string, Pick<CustomPanelGroup, "position" | "scale">>;
};

export type MinimapLayout = Pick<MinimapConfig, "mapPanel" | "infoPanel">;

/** Panel layout of each skill damage group, by group id. */
export type DamageProfileLayout = Record<string, SkillDamageLayout>;

type HudEditSession = {
  // Every profile, not just the active one: a loadout switch (manual or by
  // spec) can change which profile is being edited mid-session.
  skillProfiles: Map<string, SkillProfileLayout>;
  monsterProfiles: Map<string, MonsterLayout>;
  damageProfiles: Map<string, DamageProfileLayout>;
  minimap: MinimapLayout;
  frame: StoredLayoutFrame | null;
  display: HudDisplayPreferences;
  monitorKey: string | null;
};

let session: HudEditSession | null = null;

export function pickSkillProfileLayout(
  profile: SkillMonitorProfile,
): SkillProfileLayout {
  const individual = ensureIndividualMonitorAllGroup(profile);
  return deepCloneSettings({
    overlayPositions: ensureOverlayPositions(profile),
    overlaySizes: ensureOverlaySizes(profile),
    resourceSectionLayouts: Object.fromEntries(
      Object.entries(profile.resourceSectionLayouts ?? {}).map(
        ([key, { visible: _visible, ...placement }]) => {
          void _visible;
          return [key, placement];
        },
      ),
    ),
    buffGroups: Object.fromEntries(
      ensureBuffGroups(profile).map((group) => [
        group.id,
        { position: group.position, iconSize: group.iconSize },
      ]),
    ),
    skillCdRegions: Object.fromEntries(
      normalizeSkillCdRegions(profile).map((region) => [
        region.id,
        { position: region.position, scale: region.scale },
      ]),
    ),
    customPanelGroups: Object.fromEntries(
      ensureCustomPanelGroups(profile).map((group) => [
        group.id,
        { position: group.position, scale: group.scale },
      ]),
    ),
    individualMonitorAllGroup: individual
      ? { position: individual.position, iconSize: individual.iconSize }
      : null,
  });
}

/**
 * Puts `saved` back onto `profile`. Groups created during the session keep
 * their layout and deleted ones are skipped; everything that is not layout is
 * left alone. Returns `profile` itself when its layout already matches.
 */
export function restoreSkillProfileLayout(
  profile: SkillMonitorProfile,
  saved: SkillProfileLayout,
): SkillMonitorProfile {
  if (sameLayout(pickSkillProfileLayout(profile), saved)) return profile;
  const layout = deepCloneSettings(saved);
  const individual = ensureIndividualMonitorAllGroup(profile);
  return {
    ...profile,
    overlayPositions: layout.overlayPositions,
    overlaySizes: layout.overlaySizes,
    resourceSectionLayouts: restoreResourceSectionLayouts(
      profile.resourceSectionLayouts,
      layout.resourceSectionLayouts,
    ),
    buffGroups: ensureBuffGroups(profile).map((group) => ({
      ...group,
      ...layout.buffGroups[group.id],
    })),
    skillCdRegions: normalizeSkillCdRegions(profile).map((region) => ({
      ...region,
      ...layout.skillCdRegions[region.id],
    })),
    customPanelGroups: ensureCustomPanelGroups(profile).map((group) => ({
      ...group,
      ...layout.customPanelGroups[group.id],
    })),
    // Legacy inline entries now live in the groups above, as in
    // `updateCustomPanelGroups`.
    inlineBuffEntries: [],
    ...(individual && layout.individualMonitorAllGroup
      ? {
          individualMonitorAllGroup: {
            ...individual,
            ...layout.individualMonitorAllGroup,
          },
        }
      : {}),
  };
}

/** Position/scale come back from `saved` (or are dropped so defaults apply); `visible` stays as it is now. */
function restoreResourceSectionLayouts(
  current: Record<string, ResourceSectionOverride> | undefined,
  saved: SkillProfileLayout["resourceSectionLayouts"],
): Record<string, ResourceSectionOverride> {
  const result: Record<string, ResourceSectionOverride> = {};
  const keys = new Set([...Object.keys(current ?? {}), ...Object.keys(saved)]);
  for (const key of keys) {
    const next = { ...current?.[key] };
    delete next.position;
    delete next.scale;
    result[key] = { ...next, ...saved[key] };
  }
  return result;
}

export function pickMonsterLayout(data: MonsterLayoutSource): MonsterLayout {
  return deepCloneSettings({
    overlayPositions: data.overlayPositions,
    overlaySizes: data.overlaySizes,
    teammateCdSlots: data.teammateCdPanelStyle.slots,
    buffPanels: Object.fromEntries(
      data.monsterBuffPanels.map((p) => [
        p.id,
        { position: p.position, scale: p.scale },
      ]),
    ),
  });
}

/** The fields of `data` that `layout` puts back. */
export function restoreMonsterLayout(
  data: MonsterLayoutSource,
  layout: MonsterLayout,
): MonsterLayoutSource {
  const { teammateCdSlots, buffPanels, ...rest } = layout;
  return {
    ...rest,
    monsterBuffPanels: data.monsterBuffPanels.map((p) => ({
      ...p,
      ...buffPanels[p.id],
    })),
    teammateCdPanelStyle: {
      ...data.teammateCdPanelStyle,
      slots: teammateCdSlots,
    },
  };
}

export function pickDamageProfileLayout(
  profile: SkillDamageProfile,
): DamageProfileLayout {
  return deepCloneSettings(
    Object.fromEntries(profile.groups.map((group) => [group.id, group.layout])),
  );
}

export function pickMinimapLayout(config: MinimapLayout): MinimapLayout {
  return deepCloneSettings({
    mapPanel: config.mapPanel,
    infoPanel: config.infoPanel,
  });
}

/** A fresh copy of `saved` to write back, or null when `current` already matches it. */
export function layoutChange<T>(current: T, saved: T): T | null {
  return sameLayout(current, saved) ? null : deepCloneSettings(saved);
}

function sameLayout(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Call before click-through lifts, so no gesture can land ahead of the snapshot. */
export function beginHudEditSession(monitorKey: string | null): void {
  const monster = SETTINGS.monsterMonitor.state;
  const skillProfiles = new Map(
    SETTINGS.skillMonitor.state.profiles.map((profile) => [
      profile.id,
      pickSkillProfileLayout(profile),
    ]),
  );
  // The mirrored profile's slot is stale until the next switch flushes it,
  // so its layout is read from the mirror fields instead.
  const monsterProfiles = new Map([
    ...monster.profiles.map(
      (profile) => [profile.id, pickMonsterLayout(profile)] as const,
    ),
    [monster.mirroredProfileId, pickMonsterLayout(monster)] as const,
  ]);
  const damageProfiles = new Map(
    SETTINGS.monitoring.state.skillDamage.profiles.map((profile) => [
      profile.id,
      pickDamageProfileLayout(profile),
    ]),
  );
  const minimap = pickMinimapLayout(SETTINGS.minimap.state);
  const frame = storedLayoutFrame();
  session = {
    skillProfiles,
    monsterProfiles,
    damageProfiles,
    minimap,
    frame: frame && deepCloneSettings(frame),
    display: deepCloneSettings(SETTINGS.hudDisplayLayout.state),
    monitorKey,
  };
}

export function endHudEditSession(): void {
  session = null;
}

/**
 * Restores the session's starting layout and returns the monitor it started
 * on, for the caller to move back to. The session stays open, so it can be
 * undone back to the same point again.
 */
export function revertHudEditSession(): string | null {
  const current = session;
  if (!current) return null;
  restoreSkillProfiles(current.skillProfiles);
  restoreMonsterProfiles(current.monsterProfiles);
  restoreDamageProfiles(current.damageProfiles);
  const minimap = layoutChange(
    pickMinimapLayout(SETTINGS.minimap.state),
    current.minimap,
  );
  if (minimap) Object.assign(SETTINGS.minimap.state, minimap);
  if (!sameLayout(storedLayoutFrame(), current.frame)) {
    rememberLayoutFrame(current.frame && deepCloneSettings(current.frame));
  }
  const display = layoutChange(
    SETTINGS.hudDisplayLayout.state,
    current.display,
  );
  if (display) Object.assign(SETTINGS.hudDisplayLayout.state, display);
  return current.monitorKey;
}

function restoreSkillProfiles(saved: Map<string, SkillProfileLayout>): void {
  const state = SETTINGS.skillMonitor.state;
  let changed = false;
  const profiles = state.profiles.map((profile) => {
    const layout = saved.get(profile.id);
    const next = layout ? restoreSkillProfileLayout(profile, layout) : profile;
    if (next !== profile) changed = true;
    return next;
  });
  if (changed) state.profiles = profiles;
}

function restoreMonsterProfiles(saved: Map<string, MonsterLayout>): void {
  const state = SETTINGS.monsterMonitor.state;
  const mirrored = saved.get(state.mirroredProfileId);
  const mirrorChange = mirrored
    ? layoutChange(pickMonsterLayout(state), mirrored)
    : null;
  if (mirrorChange) {
    Object.assign(state, restoreMonsterLayout(state, mirrorChange));
  }

  let changed = false;
  const profiles = state.profiles.map((profile) => {
    const layout = saved.get(profile.id);
    if (!layout || profile.id === state.mirroredProfileId) return profile;
    const change = layoutChange(pickMonsterLayout(profile), layout);
    if (!change) return profile;
    changed = true;
    return { ...profile, ...restoreMonsterLayout(profile, change) };
  });
  if (changed) state.profiles = profiles;
}

/** Groups created during the session keep their layout; only changed layouts are written. */
function restoreDamageProfiles(saved: Map<string, DamageProfileLayout>): void {
  for (const profile of SETTINGS.monitoring.state.skillDamage.profiles) {
    const layouts = saved.get(profile.id);
    if (!layouts) continue;
    for (const group of profile.groups) {
      const layout = layouts[group.id];
      const change = layout ? layoutChange(group.layout, layout) : null;
      if (change) group.layout = change;
    }
  }
}
