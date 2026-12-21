/**
 * @file Monster-monitor profile switching.
 *
 * Unlike skill-monitor profiles (which are resolved on read from an array,
 * see `skill-monitor-profile.svelte.ts`), monster-monitor profile data is
 * "mirrored" directly onto `SETTINGS.monsterMonitor.state`'s top-level
 * fields. This lets every existing consumer keep reading/writing
 * `SETTINGS.monsterMonitor.state.<field>` exactly as before; only switching
 * profiles needs to go through this module, which flushes the mirror into
 * its previous slot before copying in the newly active profile.
 */
import {
  SETTINGS,
  createDefaultMonsterMonitorProfile,
  createReferenceMonsterMonitorProfile,
  deepCloneSettings,
  ensureOverlayTextStyle,
  ensureTeammateCdPanelStyle,
  ensureTeammatePanelStyle,
  extractMonsterProfileData,
  generateProfileId,
  normalizeTeammateCdDutySkills,
  normalizeTeammateCdSkills,
  type MonsterMonitorProfileData,
} from "./settings-store";
import {
  initialBuffPanelPosition,
  type MonsterBuffPanel,
} from "./monster-buff-panels";
import {
  monsterContent,
  type MonsterDataContent,
  type MonsterProfileContent,
  type MonsterStateContent,
} from "./profile-content";
import { ensureEntityDurationEntries } from "./entity-duration-entries";
import { ensureMonsterSkillEntries } from "./monster-skill-entries";
import { normalizeMonsterRosterOptions } from "./monster-roster-settings";
import { ensureRosterSkillEntries } from "./roster-skill-entries";
import {
  normalizeCustomPanelStyle,
  normalizeRosterPanelStyle,
} from "./skill-monitor-normalize";
import {
  ensureTeammateBuffColumnStyles,
  syncTeammateColumnOrder,
} from "./teammate-buff-columns";
import { layoutOwner } from "./hud-layout/layouts.svelte";
import { reconcileGroups } from "./hud-layout/groups";
import { pruneMonsterAssociations } from "./profile-associations";

/**
 * The write path for edits of the live mirror (the active profile): merges
 * `update(state)` and, in the same write, drops the voice bindings whose
 * subject the change dissociated — a removed entity entry or DBM entry, a
 * buff no monitor list holds any more. Profile switches copy whole profiles
 * instead and prune nothing.
 */
export function updateMonsterMonitor(
  update: (state: MonsterStateContent) => Partial<MonsterStateContent>,
): void {
  const state = SETTINGS.monsterMonitor.state;
  const patch = monsterContent(update(state));
  if (patch.monsterBuffPanels) {
    const owner = layoutOwner();
    if (owner)
      reconcileGroups(
        owner,
        { "monster:buff": state.monsterBuffPanels },
        { "monster:buff": patch.monsterBuffPanels },
      );
  }
  Object.assign(state, pruneMonsterAssociations({ ...state, ...patch }));
}

/**
 * Returns the profile's current data, live-merging in the mirror fields
 * when it's the currently-active profile (whose latest edits only live in
 * the mirror until the next switch flushes them back into `profiles`).
 */
export function getMonsterProfileSnapshot(
  id: string,
): MonsterProfileContent | undefined {
  const state = SETTINGS.monsterMonitor.state;
  const record = state.profiles.find((profile) => profile.id === id);
  if (!record) return undefined;
  if (state.mirroredProfileId === id) {
    // extractMonsterProfileData already returns a deep clone.
    return { id, name: record.name, ...extractMonsterProfileData(state) };
  }
  return deepCloneSettings(record);
}

function applyProfileData(data: MonsterDataContent): void {
  // Deep-clone so the mirror never aliases the profile slot's nested
  // arrays/objects — otherwise in-place edits would silently leak into the
  // stored profile without going through flushMirrorToProfile.
  Object.assign(SETTINGS.monsterMonitor.state, extractMonsterProfileData(data));
}

/** Flushes the current mirror fields into their profile slot (if it still exists). */
function flushMirrorToProfile(): void {
  const state = SETTINGS.monsterMonitor.state;
  const currentId = state.mirroredProfileId;
  const index = state.profiles.findIndex((profile) => profile.id === currentId);
  if (index === -1) return;
  const data = extractMonsterProfileData(state);
  state.profiles = state.profiles.map((profile, i) =>
    i === index ? { ...data, id: currentId, name: profile.name } : profile,
  );
}

/**
 * Switches which profile is materialized into the mirror fields. Flushes
 * any pending edits into the outgoing profile first, then copies the
 * target profile's data (falling back to the first profile if the id
 * doesn't resolve, e.g. after external deletion).
 */
export function switchMonsterProfile(nextId: string): void {
  const state = SETTINGS.monsterMonitor.state;
  if (state.profiles.length === 0) {
    const fallback = monsterContent(createReferenceMonsterMonitorProfile());
    state.profiles = [fallback];
  }

  const target =
    state.profiles.find((profile) => profile.id === nextId) ??
    state.profiles[0]!;

  // Already materialized: nothing to do. Re-applying the slot's data here
  // would silently discard live mirror edits that haven't been flushed yet
  // (the slot only gets updated on flush). This matters because multiple
  // loadouts can share one monster profile — switching between them must
  // not touch the mirror.
  if (state.mirroredProfileId === target.id) return;

  flushMirrorToProfile();
  applyProfileData(target);
  state.mirroredProfileId = target.id;
}

/**
 * Creates a new monster-monitor profile. When `sourceData` is provided the
 * new profile starts as a copy of it (used for duplication); otherwise it
 * starts from the built-in defaults.
 */
export function createMonsterProfile(
  name: string,
  sourceData?: MonsterDataContent,
): string {
  const state = SETTINGS.monsterMonitor.state;
  // Duplicates and imported presets must own their nested data. At this
  // boundary a preset may still have the portable geometry fields.
  const base = sourceData
    ? {
        ...deepCloneSettings(sourceData),
        id: generateProfileId("monster"),
        name,
      }
    : createReferenceMonsterMonitorProfile(name);
  const profile = pruneMonsterAssociations(monsterContent(base));
  state.profiles = [...state.profiles, profile];
  return profile.id;
}

/**
 * Replaces a profile's data wholesale (loadout import / undo). The active
 * profile is written through the mirror so the overlays see it at once.
 */
export function replaceMonsterProfileData(
  id: string,
  data: MonsterDataContent,
): void {
  const state = SETTINGS.monsterMonitor.state;
  const content = monsterContent(data);
  if (state.mirroredProfileId === id) {
    applyProfileData(content);
    flushMirrorToProfile();
    return;
  }
  state.profiles = state.profiles.map((profile) =>
    profile.id === id
      ? {
          ...deepCloneSettings(content),
          id: profile.id,
          name: profile.name,
        }
      : profile,
  );
}

export function renameMonsterProfile(id: string, name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  const state = SETTINGS.monsterMonitor.state;
  state.profiles = state.profiles.map((profile) =>
    profile.id === id ? { ...profile, name: trimmed } : profile,
  );
}

/**
 * Removes a profile (keeping at least one around). Returns the id that
 * callers should re-point any references to (the mirror's new active
 * profile), or `null` if nothing was removed.
 */
export function removeMonsterProfileById(id: string): string | null {
  const state = SETTINGS.monsterMonitor.state;
  if (state.profiles.length <= 1) return null;

  const wasMirrored = state.mirroredProfileId === id;
  if (wasMirrored) {
    // Flush is pointless here (we're deleting this slot); just drop it and
    // copy in the fallback profile directly.
    const remaining = state.profiles.filter((profile) => profile.id !== id);
    state.profiles = remaining;
    const fallback = remaining[0]!;
    applyProfileData(fallback);
    state.mirroredProfileId = fallback.id;
    return fallback.id;
  }

  state.profiles = state.profiles.filter((profile) => profile.id !== id);
  return state.mirroredProfileId;
}

type MonsterInput = Omit<MonsterDataContent, "monsterBuffPanels"> &
  Partial<
    Pick<MonsterMonitorProfileData, "overlayPositions" | "overlaySizes">
  > & {
    monsterBuffPanels: (Omit<MonsterBuffPanel, "position" | "scale"> &
      Partial<Pick<MonsterBuffPanel, "position" | "scale">>)[];
  };

/**
 * Builds a complete portable profile before reading its per-loadout layout.
 * Backfills the text-style fields (text shadow, background) on every panel
 * style of a monster-monitor profile, and keeps only the teammate column
 * styles of configured columns. Only the currently-mirrored profile
 * gets refreshed from the live overlay editors; other profiles (and
 * profiles restored from an old export) can still be missing fields added
 * after they were created. Pure/idempotent, like `normalizeSkillProfile`.
 */
export function normalizeMonsterProfileStyles<T extends MonsterInput>(
  profile: T,
): T & MonsterMonitorProfileData {
  const defaults = createDefaultMonsterMonitorProfile();
  // Legacy single-panel geometry has already moved to monsterBuffPanels.
  // The remaining style is a template for new panels, with no width of its own.
  const panelStyle = normalizeCustomPanelStyle(profile.panelStyle);
  delete panelStyle.rowWidth;
  return {
    ...profile,
    overlayPositions: {
      ...defaults.overlayPositions,
      ...profile.overlayPositions,
    },
    overlaySizes: { ...defaults.overlaySizes, ...profile.overlaySizes },
    overlayVisibility: {
      ...defaults.overlayVisibility,
      ...profile.overlayVisibility,
    },
    monsterBuffPanels: profile.monsterBuffPanels.map((p, index) => ({
      ...p,
      position:
        p.position ??
        (index === 0
          ? profile.overlayPositions?.monsterBuffPanel
          : undefined) ??
        initialBuffPanelPosition(index),
      scale:
        p.scale ??
        (index === 0
          ? profile.overlaySizes?.monsterBuffPanelScale
          : undefined) ??
        1,
      style: normalizeCustomPanelStyle(p.style),
    })),
    panelStyle,
    teammatePanelStyle: ensureTeammatePanelStyle(profile.teammatePanelStyle),
    teammateCdSkills: normalizeTeammateCdSkills(profile.teammateCdSkills),
    teammateCdDutySkills: normalizeTeammateCdDutySkills(
      profile.teammateCdDutySkills,
    ),
    teammateCdShowFantasies: profile.teammateCdShowFantasies === true,
    teammateCdPanelStyle: ensureTeammateCdPanelStyle(
      profile.teammateCdPanelStyle,
    ),
    teammateBuffColumnStyles: ensureTeammateBuffColumnStyles(
      profile.teammateBuffColumnStyles,
      syncTeammateColumnOrder(profile),
    ),
    hatePanelStyle: normalizeCustomPanelStyle(profile.hatePanelStyle),
    fantasyPanelStyle: normalizeCustomPanelStyle(profile.fantasyPanelStyle),
    bossDbmPanelStyle: normalizeCustomPanelStyle(profile.bossDbmPanelStyle),
    stunPanelStyle: normalizeCustomPanelStyle(profile.stunPanelStyle),
    hpPanelStyle: normalizeCustomPanelStyle(
      profile.hpPanelStyle ?? defaults.hpPanelStyle,
    ),
    entityDurationEntries: ensureEntityDurationEntries(
      profile.entityDurationEntries,
    ),
    entityDurationPanelStyle: normalizeCustomPanelStyle(
      profile.entityDurationPanelStyle ?? defaults.entityDurationPanelStyle,
    ),
    entityDurationMonitorAll: profile.entityDurationMonitorAll === true,
    monsterSkillMonitorAll: profile.monsterSkillMonitorAll === true,
    monsterSkillEntries: ensureMonsterSkillEntries(profile.monsterSkillEntries),
    monsterSkillPanelStyle: normalizeCustomPanelStyle(
      profile.monsterSkillPanelStyle ?? defaults.monsterSkillPanelStyle,
    ),
    roster: normalizeMonsterRosterOptions(profile.roster),
    rosterSkillEntries: ensureRosterSkillEntries(profile.rosterSkillEntries),
    rosterPanelStyle: normalizeRosterPanelStyle(
      profile.rosterPanelStyle ?? defaults.rosterPanelStyle,
    ),
    hudTextStyle: ensureOverlayTextStyle(profile.hudTextStyle),
  };
}
