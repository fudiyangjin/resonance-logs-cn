/**
 * @file What the buff settings editor changes. A buff's name and icon are
 * global (one for every page and profile); its alert rule and voice binding
 * belong to the page's active profile, so each page brings an adapter. A
 * member of a composite the page shows may carry a voice binding but no
 * alert rule: the composite's row lights up by the composite's rule.
 */
import { open } from "@tauri-apps/plugin-dialog";
import { toast } from "svelte-sonner";
import { commands } from "$lib/bindings";
import { ensureBuffComposites, isBuffCompositeId } from "$lib/buff-composites";
import { ensureBuffIconOverrides } from "$lib/buff-icons";
import { t } from "$lib/i18n/index.svelte";
import type { MessageKey } from "$lib/i18n/messages";
import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
import {
  SETTINGS,
  createDefaultBuffAlertRule,
  ensureBuffAlerts,
  ensureBuffAliases,
  type BuffAlertMap,
  type BuffAlertRule,
} from "$lib/settings-store";
import {
  activeProfileOrDefault,
  updateActiveProfile,
} from "$lib/skill-monitor-profile.svelte.js";
import {
  resolveMonsterBuffSourceScope,
  skillBuffKeeper,
  skillBuffVoiceKeeper,
} from "$lib/voice/association";
import type { VoiceBindingSubject } from "$lib/voice/subject-types";

/** A page's part of a buff's settings. */
export type BuffSettingsPage = {
  /** The buff's alert rule, `null` without one. */
  alert(buffId: number): BuffAlertRule | null;
  /** Changes the rule (creating it from the defaults), or removes it. */
  setAlert(buffId: number, patch: Partial<BuffAlertRule> | null): void;
  /** Whether the page shows the buff by name, so it may have an alert rule. */
  alertable(buffId: number): boolean;
  /** Its voice subject; `null` while the page does not show the buff (nor
   * a composite holding it), which can then have no voice binding. */
  voiceSubject(buffId: number): VoiceBindingSubject | null;
  /** Says how to show a buff so it can have them. */
  watchFirstKey: MessageKey;
  /** Whether the page's HUD draws buff icons. */
  icons: boolean;
};

function withAlert(
  alerts: BuffAlertMap,
  buffId: number,
  patch: Partial<BuffAlertRule> | null,
): BuffAlertMap {
  const key = String(buffId);
  const next = { ...alerts };
  if (patch === null) delete next[key];
  else
    next[key] = { ...(alerts[key] ?? createDefaultBuffAlertRule()), ...patch };
  return next;
}

const skillProfile = $derived(activeProfileOrDefault());
const skillShows = $derived(skillBuffKeeper(skillProfile));
const skillVoiced = $derived(
  skillBuffVoiceKeeper(
    skillProfile,
    ensureBuffComposites(SETTINGS.skillMonitor.state.buffComposites),
  ),
);

export const skillBuffSettings: BuffSettingsPage = {
  alert: (buffId) =>
    ensureBuffAlerts(skillProfile.buffAlerts)[String(buffId)] ?? null,
  setAlert: (buffId, patch) =>
    updateActiveProfile(
      (profile) => ({
        ...profile,
        buffAlerts: withAlert(
          ensureBuffAlerts(profile.buffAlerts),
          buffId,
          patch,
        ),
      }),
      { createDefaultIfEmpty: true },
    ),
  alertable: (buffId) => skillShows(buffId),
  voiceSubject: (buffId) =>
    skillVoiced(buffId) ? { kind: "buff", buffId } : null,
  watchFirstKey: "buffSettings.watchFirst",
  icons: true,
};

export const monsterBuffSettings: BuffSettingsPage = {
  alert: (buffId) =>
    ensureBuffAlerts(SETTINGS.monsterMonitor.state.buffAlerts)[
      String(buffId)
    ] ?? null,
  setAlert: (buffId, patch) =>
    updateMonsterMonitor((state) => ({
      buffAlerts: withAlert(ensureBuffAlerts(state.buffAlerts), buffId, patch),
    })),
  alertable: (buffId) =>
    resolveMonsterBuffSourceScope(SETTINGS.monsterMonitor.state, buffId) !==
    null,
  voiceSubject: (buffId) => {
    const sourceScope = resolveMonsterBuffSourceScope(
      SETTINGS.monsterMonitor.state,
      buffId,
    );
    return sourceScope ? { kind: "monsterBuff", buffId, sourceScope } : null;
  },
  watchFirstKey: "buffSettings.monsterWatchFirst",
  icons: false,
};

/** The name the player gave the buff ("" for none); a composite's own
 * name. */
export function buffCustomName(buffId: number): string {
  if (isBuffCompositeId(buffId)) {
    return (
      ensureBuffComposites(SETTINGS.skillMonitor.state.buffComposites).find(
        (composite) => composite.id === buffId,
      )?.name ?? ""
    );
  }
  return SETTINGS.skillMonitor.state.buffAliases[String(buffId)] ?? "";
}

/** Names the buff everywhere; "" goes back to the game's name. A
 * composite is renamed itself (it always has a name). */
export function setBuffName(buffId: number, name: string): void {
  const state = SETTINGS.skillMonitor.state;
  if (isBuffCompositeId(buffId)) {
    if (!name) return;
    state.buffComposites = ensureBuffComposites(state.buffComposites).map(
      (composite) =>
        composite.id === buffId ? { ...composite, name } : composite,
    );
    return;
  }
  const next = { ...ensureBuffAliases(state.buffAliases) };
  if (name) next[String(buffId)] = name;
  else delete next[String(buffId)];
  state.buffAliases = next;
}

export function hasBuffIconOverride(buffId: number): boolean {
  return (
    ensureBuffIconOverrides(SETTINGS.skillMonitor.state.buffIconOverrides)[
      String(buffId)
    ] !== undefined
  );
}

/** Lets the player pick an image for the buff's icon. */
export async function chooseBuffIcon(buffId: number): Promise<void> {
  const selected = await open({
    multiple: false,
    filters: [
      { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] },
    ],
  });
  if (typeof selected !== "string") return;
  const result = await commands.importBuffIcon(buffId, selected);
  if (result.status === "error") {
    toast.error(
      t("skillMonitor.buff.icon.importFailed", { error: String(result.error) }),
    );
    return;
  }
  SETTINGS.skillMonitor.state.buffIconOverrides = {
    ...ensureBuffIconOverrides(SETTINGS.skillMonitor.state.buffIconOverrides),
    [String(buffId)]: result.data,
  };
}

/** Back to the game's icon. */
export async function resetBuffIcon(buffId: number): Promise<void> {
  const overrides = ensureBuffIconOverrides(
    SETTINGS.skillMonitor.state.buffIconOverrides,
  );
  const fileName = overrides[String(buffId)];
  if (!fileName) return;
  const next = { ...overrides };
  delete next[String(buffId)];
  SETTINGS.skillMonitor.state.buffIconOverrides = next;
  // The setting above already took effect; a leftover file is harmless
  // (importing the same image again reuses it).
  const result = await commands.deleteBuffIcon(fileName);
  if (result.status === "error") {
    console.error("failed to delete buff icon file:", result.error);
  }
}
