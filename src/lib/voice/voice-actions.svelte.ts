/**
 * @file The voice UI's actions on the live store: reading and setting the
 * default voice, adding a clone voice, and generating the audio behind a
 * set of bindings. Shared by the voice page, the inline binding controls
 * and the countdown control so they all generate the same way.
 */
import { message, open } from "@tauri-apps/plugin-dialog";
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import type { VoiceLanguage } from "$lib/bindings";
import { SETTINGS, type VoicePhraseBinding } from "$lib/settings-store";
import {
  bindingGenerationSource,
  currentPresetLocale,
  generationBackendPreference,
  generateCloud,
  type CloudInput,
  lastGenerationError,
  runVoiceGeneration,
  savedGenerationSource,
  VOICE,
  voiceErrorMessage,
} from "$lib/stores/voice-store.svelte";
import {
  groupBySource,
  isCloudGeneration,
  needsCloneReference,
  type CloneDraft,
  type GenerationSource,
} from "./generation-source";
import type { BindingPhrase } from "./phrase-key";
import { exactPhrase } from "./phrase-index";
import { currentPhraseIndex } from "./sync.svelte";
import { materializeBindingPhraseIds } from "./preview.svelte";
import {
  createVoiceLookup,
  selectedVoice,
  selectionFor,
  type VoiceIdentity,
  type VoiceLookup,
} from "./voice-identity";

/** The voice "跟随默认" bindings are generated with. */
export function currentDefaultVoice(language?: VoiceLanguage): VoiceIdentity {
  return selectedVoice(SETTINGS.voice.state, {
    locale: currentPresetLocale(language),
    hasCloneDraft: VOICE.cloneDraft !== null,
  });
}

/** Global and batch labels must not imply that every phrase uses a single preset. */
export function defaultVoiceLabel(): string {
  const voice = currentDefaultVoice();
  return voice.kind === "preset"
    ? t("voice.voices.preset.automatic")
    : currentVoiceLookup().label(voice);
}

export const VOICE_LANGUAGES = [
  { value: "zhCn", labelKey: "voice.language.zhCN" },
  { value: "enUs", labelKey: "voice.language.enUS" },
  { value: "jaJp", labelKey: "voice.language.jaJP" },
] as const;

export function languageLabel(language: VoiceLanguage): string {
  const option = VOICE_LANGUAGES.find((item) => item.value === language);
  return option ? t(option.labelKey) : language;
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

async function refreshClone(
  profileId: string,
  name: string,
  model: string,
): Promise<GenerationSource | null> {
  const once = t("voice.cloneRefresh.once");
  const keep = t("voice.cloneRefresh.keep");
  const choice = await message(
    t("voice.cloneRefresh.prompt", { name, model }),
    {
      title: t("voice.cloneRefresh.title"),
      buttons: { yes: once, no: keep, cancel: t("voice.cloneRefresh.skip") },
    },
  );
  if (choice !== once && choice !== keep) return null;
  const file = await open({
    title: t("voice.voices.clone.pickReferenceTitle"),
    multiple: false,
    filters: [{ name: "WAV", extensions: ["wav"] }],
  });
  return typeof file === "string" && file
    ? {
        mode: "cloneRefresh",
        profileId,
        referenceWavPath: file,
        keepReference: choice === keep,
      }
    : null;
}

/**
 * Generates the phrases behind `targets` that `include` accepts, one
 * request per voice. Creates managed phrases that don't exist yet first.
 */
export async function generateTargets(
  targets: readonly GenerationTarget[],
  include: (phraseId: string, target: GenerationTarget) => boolean = () => true,
  priority: "interactive" | "batch" = "interactive",
): Promise<GenerationOutcome> {
  const cloud: CloudInput[] = [];
  const items = [];
  const outcome: GenerationOutcome = {
    completed: 0,
    failed: 0,
    skipped: 0,
    error: null,
  };
  // Capture the voice plan before the first upsert can yield to a settings
  // change. A target is one base phrase, tier range or set of digits.
  const backendPreference = generationBackendPreference();
  const status = VOICE.status;
  const expectedModelSha256 = status?.catalog.installedModelSha256 ?? null;
  const model = status?.selectedModel === "base17b" ? "1.7B" : "0.6B";
  const missingReferences = (status?.catalog.profiles ?? [])
    .filter((profile) => needsCloneReference(profile, expectedModelSha256))
    .map(({ id, name }) => ({ id, name }));
  const lookup = currentVoiceLookup();
  const planned = targets.map((target) => {
    const reference =
      target.binding.source === "phrase"
        ? lookup.phrase(target.binding.phraseId.trim())
        : undefined;
    const language = reference?.language ?? target.phrases[0]?.language;
    return {
      target,
      reference,
      source: language
        ? bindingGenerationSource(target.binding, language)
        : null,
    };
  });
  for (const { target, reference, source } of planned) {
    if (!source) {
      outcome.skipped++;
      continue;
    }
    if (reference) {
      const { id, name } = reference;
      if (!lookup.canGenerate(id) || !include(id, target)) continue;
      if (isCloudGeneration(source)) {
        cloud.push({ providerId: source.providerId, name, phraseId: id });
      } else {
        items.push({ source, phraseIds: [id] });
      }
      continue;
    }
    if (isCloudGeneration(source)) {
      const providerId = source.providerId;
      const binding = target.binding;
      for (const phrase of target.phrases) {
        const id = exactPhrase(phrase, currentPhraseIndex())?.phraseId;
        if (!include(id ?? "", target)) continue;
        cloud.push({
          providerId,
          name: phrase.name,
          phraseId: id,
          materialize: async () => {
            const [created] = await materializeBindingPhraseIds(binding, [
              phrase,
            ]);
            if (!created)
              throw {
                code: "materialization",
                message: VOICE.phraseError ?? t("voice.operation.conflict"),
              };
            return created;
          },
        });
      }
      continue;
    }
    const ids = await materializeBindingPhraseIds(
      target.binding,
      target.phrases,
    );
    if (ids.length < target.phrases.length) {
      outcome.failed += target.phrases.length - ids.length;
      outcome.error ??= VOICE.phraseError ?? t("voice.operation.conflict");
    }
    items.push({
      source,
      phraseIds: ids.filter((id) => include(id, target)),
    });
  }
  if (cloud.length) {
    const result = await generateCloud(cloud, priority);
    outcome.completed += result.completed;
    outcome.failed += result.failed;
    outcome.skipped += result.skipped;
    outcome.error ??= result.error;
    if (result.cancelled) return outcome;
  }
  for (const batch of groupBySource(items)) {
    let source = batch.source;
    const local = source.mode !== "http";
    if (local && !expectedModelSha256) {
      outcome.skipped += batch.phraseIds.length;
      outcome.error ??= t("voice.model.missingIdentity");
      continue;
    }
    if (source.mode === "cloneExisting") {
      const { profileId } = source;
      const name = missingReferences.find((p) => p.id === profileId)?.name;
      if (name !== undefined) {
        try {
          const refreshed = await refreshClone(profileId, name, model);
          if (!refreshed) {
            outcome.skipped += batch.phraseIds.length;
            continue;
          }
          source = refreshed;
        } catch (error) {
          outcome.failed += batch.phraseIds.length;
          outcome.error ??= voiceErrorMessage(error);
          continue;
        }
      }
    }
    const summary = await runVoiceGeneration({
      source,
      phraseIds: batch.phraseIds,
      backendPreference,
      ...(local ? { expectedModelSha256 } : {}),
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
