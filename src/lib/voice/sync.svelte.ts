/**
 * @file Reactive glue between the pure binding layer and the backend.
 *
 * `startVoiceRuntimeSync()` (called once from the main layout) runs an
 * effect that: snapshots the settings view, collects enabled bindings,
 * materializes any phrase whose text is not yet confirmed in the catalog
 * (serially - every upsert takes the backend's `UpdatingCatalog` guard, so
 * parallel calls would only trade `Conflict` errors), and pushes the
 * compiled `VoiceRuntimeSnapshot` down its own debounced IPC lane.
 *
 * Recompile even while synthesis is busy. A language change must silence
 * its previous playback immediately, independently of catalog upserts.
 */
import { untrack } from "svelte";
import {
  commands,
  type Result,
  type VoiceCommandError,
  type VoiceLanguage,
} from "$lib/bindings";
import { lookupDbmDefaultName } from "$lib/config/dbm-table";
import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
import { saveAndApplyVoiceRuntimeSnapshot } from "$lib/runtime-monitor-sync";
import {
  ensureBuffVoiceConfigs,
  ensureDbmAliases,
  ensureDbmVoiceConfigs,
  resolveVoicePriority,
  SETTINGS,
  type BuffVoiceConfig,
  type DbmVoiceConfig,
  type VoiceEventConfig,
  type VoicePhraseBinding,
} from "$lib/settings-store";
import {
  activeProfile,
  updateActiveProfile,
} from "$lib/skill-monitor-profile.svelte.js";
import {
  VOICE,
  ensureVoiceCatalog,
  mergeVoicePhrase,
  requestVoiceCatalogRefresh,
  runVoiceOperation,
  voiceOperationActive,
  voiceErrorMessage,
} from "$lib/stores/voice-store.svelte";
import { collectVoicePhraseRefs, silentOrphanPhrases } from "./gc";
import { createPhraseResolver } from "./phrase-resolver";
import { createVoiceSnapshotSync } from "./snapshot-sync";
import {
  collectBindings,
  compileMinimapCues,
  countdownLanguages,
  createPlaybackHistory,
  type PlaybackFallbacks,
  compileVoiceRules,
  phraseRequests,
  type PhraseIndex,
} from "./compile";
import { indexCatalog } from "./phrase-index";
import { countdownPhraseIds, countdownPhraseRequests } from "./countdown";
import { mergeVoiceConfigPatch } from "./subject-types";
import { buildVoiceBindingView, buildVoiceGcViews } from "./view";

const phraseIndex = $derived(indexCatalog(VOICE.status?.catalog));

export function currentPhraseIndex(): PhraseIndex {
  return phraseIndex;
}

const view = $derived(buildVoiceBindingView());
const activeBindings = $derived(collectBindings(view));
const digitLanguages = $derived(
  countdownLanguages(activeBindings, phraseIndex),
);
let fallbacks = $state.raw<PlaybackFallbacks>(new Map());

export function currentCountdownLanguages(): VoiceLanguage[] {
  return digitLanguages.length ? digitLanguages : [view.defaultLanguage];
}

export function currentPlaybackIds(): string[] {
  return Array.from(fallbacks.values(), (phrase) => phrase.phraseId);
}

export function currentFallback(name: string) {
  return fallbacks.get(name);
}

const resolver = createPhraseResolver({
  ensureCatalog: ensureVoiceCatalog,
  index: currentPhraseIndex,
  upsert: ({ name, text, language }) =>
    commands.voiceUpsertPhrase(name, text, language),
  merge: mergeVoicePhrase,
  refresh: requestVoiceCatalogRefresh,
  reportError: (error) => {
    VOICE.phraseError = error ? voiceErrorMessage(error) : null;
  },
});

/** Interactive retries and background sync share pending IPC and confirmed data. */
export function upsertManagedPhrase(
  name: string,
  text: string,
  language: VoiceLanguage,
): Promise<string | null> {
  return resolver.resolve({ name, text, language });
}

/**
 * Deletes the phrases among `names` that a binding edit left unused and
 * that never got audio (`gc.ts::silentOrphanPhrases`). Best effort: while
 * another voice operation runs, or when a delete fails, they stay for the
 * phrase library's cleanup. A phrase needed again later is simply recreated.
 */
export async function releaseSilentPhrases(
  names: readonly string[],
): Promise<void> {
  const catalog = VOICE.status?.catalog;
  if (!catalog || voiceOperationActive()) return;
  const targets = silentOrphanPhrases(
    names,
    catalog.phrases,
    catalog.assets,
    collectVoicePhraseRefs(buildVoiceGcViews()),
  );
  if (targets.length === 0) return;
  // One operation for the batch keeps background upserts paused throughout.
  const res = await runVoiceOperation(
    { kind: "updatingCatalog" },
    async (): Promise<Result<null, VoiceCommandError>> => {
      for (const target of targets) {
        const deleted = await commands.voiceDeletePhrase(target.id);
        if (deleted.status === "error") return deleted;
      }
      return { status: "ok", data: null };
    },
  );
  if (res.status === "error") {
    console.warn("[voice-sync] failed to release unused phrases", res.error);
  }
}

let legacyMigrationDone = false;

/**
 * One-shot migration of the old manually-authored `voice.rules` (buffGained /
 * buffLost / bossDbm only) into the inline bindings, then clears the list.
 * Buff bindings live on the active skill-monitor profile, which may not be
 * hydrated on the first tick, so the step retries until a profile exists.
 */
function migrateLegacyVoiceRules(): void {
  if (legacyMigrationDone) return;
  const legacyRules = SETTINGS.voice.state.rules ?? [];
  if (legacyRules.length === 0) {
    legacyMigrationDone = true;
    return;
  }
  const profile = activeProfile();
  const needsProfile = legacyRules.some(
    (rule) => rule.trigger.kind !== "bossDbm",
  );
  if (needsProfile && !profile) return;

  const buffPatch: Record<string, Partial<BuffVoiceConfig>> = {};
  const dbmPatch: Record<string, Partial<DbmVoiceConfig>> = {};
  for (const rule of legacyRules) {
    if (!rule.phraseId) continue;
    const phrase: VoicePhraseBinding = {
      source: "phrase",
      phraseId: rule.phraseId,
    };
    const event: VoiceEventConfig = {
      enabled: rule.enabled,
      phrase,
      priority: resolveVoicePriority(rule.priority),
    };
    if (rule.trigger.kind === "buffGained") {
      const key = String(rule.trigger.buffId);
      buffPatch[key] = { ...buffPatch[key], gained: event };
    } else if (rule.trigger.kind === "buffLost") {
      const key = String(rule.trigger.buffId);
      buffPatch[key] = { ...buffPatch[key], lost: event };
    } else if (rule.trigger.kind === "bossDbm") {
      const key = String(rule.trigger.baseSkillId);
      dbmPatch[key] = { ...dbmPatch[key], onCast: event };
    }
  }

  if (profile && Object.keys(buffPatch).length > 0) {
    updateActiveProfile((current) => ({
      ...current,
      buffVoiceConfigs: mergeVoiceConfigPatch(
        ensureBuffVoiceConfigs(current.buffVoiceConfigs),
        buffPatch,
      ),
    }));
  }
  if (Object.keys(dbmPatch).length > 0) {
    // A DBM binding lives as long as its DBM entry (`association.ts`).
    updateMonsterMonitor((state) => ({
      dbmAliases: {
        ...Object.fromEntries(
          Object.keys(dbmPatch).map((id) => [
            id,
            lookupDbmDefaultName(Number(id)) ?? `#${id}`,
          ]),
        ),
        ...ensureDbmAliases(state.dbmAliases),
      },
      dbmVoiceConfigs: mergeVoiceConfigPatch(
        ensureDbmVoiceConfigs(state.dbmVoiceConfigs),
        dbmPatch,
      ),
    }));
  }
  SETTINGS.voice.state.rules = [];
  legacyMigrationDone = true;
}

/** Must be called during component initialisation (it creates effects). */
export function startVoiceRuntimeSync(): () => void {
  const playbackHistory = createPlaybackHistory();
  const snapshots = createVoiceSnapshotSync(
    saveAndApplyVoiceRuntimeSnapshot,
    (error) => {
      VOICE.snapshotError = String(error);
      console.error("[voice-sync] failed to apply voice snapshot", error);
    },
    () => {
      VOICE.snapshotError = null;
    },
  );
  $effect(() => {
    migrateLegacyVoiceRules();
  });

  $effect(() => {
    const voice = SETTINGS.voice.state;
    const bindings = activeBindings;
    const index = phraseIndex;
    const selected = playbackHistory(bindings, index);
    const requests = [
      ...phraseRequests(bindings),
      ...countdownPhraseRequests(digitLanguages, voice.countdownVoice),
    ];
    const missing = requests.filter((request) => {
      const known = index[request.name];
      return (
        known?.text !== request.text || known.language !== request.language
      );
    });
    const busy = voiceOperationActive();
    const snapshot = {
      enabled: voice.enabled,
      volume: voice.volume,
      queuePolicy: voice.queuePolicy,
      rules: voice.enabled ? compileVoiceRules(bindings, index, selected) : [],
      minimapCues: voice.enabled
        ? compileMinimapCues(bindings, index, selected)
        : {},
      countdownPhraseIds: [],
      countdownPhraseIdsByLanguage: {
        zhCn: countdownPhraseIds(voice.countdownVoice, "zhCn", index),
        jaJp: countdownPhraseIds(voice.countdownVoice, "jaJp", index),
        enUs: countdownPhraseIds(voice.countdownVoice, "enUs", index),
      },
    };
    untrack(() => {
      fallbacks = selected;
      resolver.sync(missing, busy);
      snapshots.queue(snapshot);
    });
  });

  const cleanup = () => {
    resolver.cancelBackground();
    snapshots.dispose();
  };
  $effect(() => cleanup);
  return cleanup;
}
