/**
 * @file The voice UI's actions on the live store: reading and setting the
 * default voice, adding a clone voice, and generating the audio behind a
 * set of bindings. Shared by the voice page, the inline binding controls
 * and the countdown control so they all generate the same way.
 */
import { getLocale, t, type MessageKey } from "$lib/i18n/index.svelte";
import { SETTINGS, type VoicePhraseBinding } from "$lib/settings-store";
import {
  bindingGenerationSource,
  generationBackendPreference,
  lastGenerationError,
  runVoiceGeneration,
  savedGenerationSource,
  VOICE,
} from "$lib/stores/voice-store.svelte";
import { groupBySource, type CloneDraft } from "./generation-source";
import type { BindingPhrase } from "./phrase-key";
import { materializeBindingPhraseIds } from "./preview.svelte";
import {
  createVoiceLookup,
  selectedVoice,
  selectionFor,
  type VoiceIdentity,
  type VoiceLookup,
} from "./voice-identity";

/** The voice "跟随默认" bindings are generated with. */
export function currentDefaultVoice(): VoiceIdentity {
  return selectedVoice(SETTINGS.voice.state, {
    locale: getLocale(),
    hasCloneDraft: VOICE.cloneDraft !== null,
    fineTuned: VOICE.status?.catalog.fineTunedVoice ?? null,
  });
}

export function setDefaultVoice(voice: VoiceIdentity): void {
  Object.assign(SETTINGS.voice.state, selectionFor(voice));
}

/** Adds a clone voice and makes it the default, as creating one always did. */
export function addCloneDraft(draft: CloneDraft): void {
  VOICE.cloneDraft = draft;
  setDefaultVoice({ kind: "cloneDraft" });
}

export function discardCloneDraft(): void {
  VOICE.cloneDraft = null;
  const state = SETTINGS.voice.state;
  if (state.selectedSource === "clone" && !state.selectedProfileId) {
    state.selectedSource = "preset";
  }
}

/** Why the default voice can't generate right now; `null` when it can. */
export function defaultVoiceProblem(): string | null {
  const status = VOICE.status;
  if (!status || savedGenerationSource()) return null;
  const voice = currentDefaultVoice();
  if (voice.kind === "fineTuned" && status.fineTunedVoice.kind === "missing") {
    return t("voice.model.finetuned.missing");
  }
  if (voice.kind === "fineTuned" && status.fineTunedVoice.kind === "modified") {
    return t("voice.model.finetuned.modified");
  }
  if (voice.kind !== "http" && status.model.kind !== "ready") {
    return t("voice.voices.badge.needsModel");
  }
  return t("voice.voices.problem.unavailable");
}

// One set of lookup tables per catalog snapshot, shared by every binding
// control on a page (like `sync.svelte.ts`'s phrase index).
const voiceLookup = $derived(
  createVoiceLookup(VOICE.status?.catalog, {
    cloneDraft: VOICE.cloneDraft,
    translate: (key, params) => t(key as MessageKey, params),
  }),
);

/** Lookup over the current catalog. */
export function currentVoiceLookup(): VoiceLookup {
  return voiceLookup;
}

export type GenerationTarget = {
  binding: VoicePhraseBinding;
  /** The managed phrases behind the binding (empty for a picked phrase). */
  phrases: readonly BindingPhrase[];
};

export type GenerationOutcome = {
  completed: number;
  failed: number;
  /** Targets whose voice can't generate right now (e.g. no local model). */
  skipped: number;
  /** A fatal error, else the first failed phrase's error. */
  error: string | null;
};

/**
 * Generates the phrases behind `targets` that `include` accepts, one
 * request per voice. Creates managed phrases that don't exist yet first.
 */
export async function generateTargets(
  targets: readonly GenerationTarget[],
  include: (phraseId: string, target: GenerationTarget) => boolean = () => true,
): Promise<GenerationOutcome> {
  const items = [];
  let skipped = 0;
  for (const target of targets) {
    const source = bindingGenerationSource(target.binding);
    if (!source) {
      skipped++;
      continue;
    }
    const ids = await materializeBindingPhraseIds(
      target.binding,
      target.phrases,
    );
    items.push({
      source,
      phraseIds: ids.filter((id) => include(id, target)),
    });
  }
  const outcome: GenerationOutcome = {
    completed: 0,
    failed: 0,
    skipped,
    error: null,
  };
  for (const batch of groupBySource(items)) {
    const summary = await runVoiceGeneration({
      source: batch.source,
      phraseIds: batch.phraseIds,
      backendPreference: generationBackendPreference(),
    });
    if (!summary) {
      // Fatal or cancelled: later batches would fail the same way.
      outcome.error = VOICE.generationError;
      return outcome;
    }
    outcome.completed += summary.completed;
    outcome.failed += summary.failed;
    if (summary.failed > 0) outcome.error ??= lastGenerationError();
  }
  return outcome;
}

/** A one-line report of `outcome`, or `null` when there is nothing to say. */
export function describeOutcome(outcome: GenerationOutcome): string | null {
  const parts: string[] = [];
  if (outcome.completed + outcome.failed > 0) {
    parts.push(
      t("voice.phrases.generate.summary", {
        completed: outcome.completed,
        failed: outcome.failed,
      }),
    );
  }
  if (outcome.skipped > 0) {
    parts.push(t("voice.generate.skipped", { count: outcome.skipped }));
  }
  if (outcome.error) parts.push(outcome.error);
  return parts.length ? parts.join(" · ") : null;
}
