import { findLoadout, listLoadouts, renameLoadout } from "./loadouts.svelte";
import {
  LOADOUT_PROFILE_FIELDS,
  loadoutsSharingProfiles,
  type LoadoutPart,
} from "./loadout-lifecycle";
import { renameLiveProfile } from "./live-meter-profile.svelte";
import { renameMonsterProfile } from "./monster-monitor-profile.svelte";
import { renameSkillDamageProfile } from "./skill-damage-profile.svelte";
import { renameSkillProfile } from "./skill-monitor-profile.svelte";
import { SETTINGS } from "./settings-store";

const renameProfile = {
  skill: renameSkillProfile,
  monster: renameMonsterProfile,
  live: renameLiveProfile,
  damage: renameSkillDamageProfile,
} satisfies Record<LoadoutPart, (id: string, name: string) => void>;

export type NameField = "loadout" | LoadoutPart;
export type LoadoutNames = Record<NameField, string>;

export interface LoadoutNameEditor {
  id: string;
  names: LoadoutNames;
  profiles: {
    kind: LoadoutPart;
    id: string;
    index: number;
    sharedWith: { id: string; name: string }[];
  }[];
}

/** Capture the selected card and its references before the user starts typing. */
export function readLoadoutNames(id: string): LoadoutNameEditor | null {
  const loadout = findLoadout(id);
  if (!loadout) return null;
  const lists = {
    skill: SETTINGS.skillMonitor.state.profiles,
    monster: SETTINGS.monsterMonitor.state.profiles,
    live: SETTINGS.monitoring.state.liveMeter.profiles,
    damage: SETTINGS.monitoring.state.skillDamage.profiles,
  };
  const names: LoadoutNames = {
    loadout: loadout.name.trim(),
    skill: "",
    monster: "",
    live: "",
    damage: "",
  };
  const profiles: LoadoutNameEditor["profiles"] = [];
  for (const kind of Object.keys(LOADOUT_PROFILE_FIELDS) as LoadoutPart[]) {
    const profileId = loadout[LOADOUT_PROFILE_FIELDS[kind]];
    const index = lists[kind].findIndex((profile) => profile.id === profileId);
    const profile = lists[kind][index];
    if (!profile) return null;
    names[kind] = profile.name?.trim() ?? "";
    profiles.push({
      kind,
      id: profileId,
      index,
      sharedWith: loadoutsSharingProfiles(loadout, [kind], listLoadouts()).map(
        ({ id, name }) => ({ id, name }),
      ),
    });
  }
  return { id, names, profiles };
}

export function fillableProfiles(
  editor: LoadoutNameEditor,
  touched: Partial<Record<LoadoutPart, boolean>>,
) {
  return editor.profiles.filter(
    ({ kind, sharedWith }) => !touched[kind] && !sharedWith.length,
  );
}

export function invalidNameField(
  editor: LoadoutNameEditor,
  draft: LoadoutNames,
): NameField | null {
  if (!draft.loadout.trim()) return "loadout";
  return (
    editor.profiles.find(
      ({ kind }) => editor.names[kind] && !draft[kind].trim(),
    )?.kind ?? null
  );
}

/** Validate every changed reference before writing any names. Never activates a loadout. */
export function saveLoadoutNames(
  editor: LoadoutNameEditor,
  draft: LoadoutNames,
): boolean {
  const current = readLoadoutNames(editor.id);
  if (!current || invalidNameField(editor, draft)) return false;
  const parentChanged = draft.loadout.trim() !== editor.names.loadout;
  if (parentChanged && current.names.loadout !== editor.names.loadout)
    return false;
  const changed = editor.profiles.filter(
    ({ kind }) => draft[kind].trim() !== editor.names[kind],
  );
  for (const row of changed) {
    const now = current.profiles.find(({ kind }) => kind === row.kind);
    if (
      !now ||
      now.id !== row.id ||
      current.names[row.kind] !== editor.names[row.kind] ||
      now.sharedWith.some(
        (peer) => !row.sharedWith.some(({ id }) => id === peer.id),
      )
    )
      return false;
  }
  if (parentChanged) renameLoadout(editor.id, draft.loadout.trim());
  for (const { kind, id } of changed)
    renameProfile[kind](id, draft[kind].trim());
  return true;
}
