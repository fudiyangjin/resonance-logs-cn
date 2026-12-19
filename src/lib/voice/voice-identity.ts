/**
 * @file Which voice spoke each piece of audio, and which voice a binding
 * should be spoken with, so the UI can name the voice behind every clip
 * and flag audio made with a voice other than the one now in use.
 *
 * Everything is derived from data the catalog already records
 * (`VoiceAssetMeta.source`, `VoiceProfileMeta.preset`) and from the
 * existing voice settings; nothing here is persisted.
 */
import type {
  FineTunedVoiceMeta,
  FineTunedVoiceState,
  HttpProviderMeta,
  VoiceAssetMeta,
  VoiceCatalog,
  VoiceLanguage,
  VoicePhraseMeta,
  VoiceProfileMeta,
} from "$lib/bindings";
import { LOCALE_NATIVE_NAMES, type AppLocale } from "$lib/i18n/locales";
import { canPlayAsset } from "./phrase-index";
import { localeForVoiceLanguage } from "./voice-language";
import type {
  VoicePhraseBinding,
  VoiceSettingsConfig,
} from "$lib/settings-store";
import {
  CLOUD_CALM,
  CLOUD_PERSONAL,
  CLOUD_PRESET,
  type CloneDraft,
} from "./generation-source";

export type VoiceIdentity =
  /** The bundled reference voice of a UI language (a profile tagged `preset`). */
  | { kind: "preset"; locale: AppLocale }
  | { kind: "clone"; profileId: string }
  /** A clone voice added but not generated with yet (no profile so far). */
  | { kind: "cloneDraft" }
  | { kind: "fineTuned"; modelSha256: string }
  | { kind: "http"; providerId: string }
  /** A recording shipped with the app (alert lines, countdown digits). */
  | { kind: "bundled" }
  /** Audio the user imported into the phrase library. */
  | { kind: "imported" };

export type VoiceSelection = Pick<
  VoiceSettingsConfig,
  "selectedSource" | "selectedProfileId" | "selectedHttpProviderId"
>;

export function sameVoice(a: VoiceIdentity, b: VoiceIdentity): boolean {
  switch (a.kind) {
    case "preset":
      return b.kind === "preset" && b.locale === a.locale;
    case "clone":
      return b.kind === "clone" && b.profileId === a.profileId;
    case "fineTuned":
      return b.kind === "fineTuned" && b.modelSha256 === a.modelSha256;
    case "http":
      return b.kind === "http" && b.providerId === a.providerId;
    default:
      return a.kind === b.kind;
  }
}

/** Audio that never comes from a text-to-speech voice. */
function isRecording(voice: VoiceIdentity): boolean {
  return voice.kind === "bundled" || voice.kind === "imported";
}

/**
 * The voice the settings select. A selection whose voice no longer exists
 * (no profile and no draft, no provider, no fine-tuned voice) speaks with
 * the preset, which `applyReconciledVoiceSettings` also writes back.
 */
export function selectedVoice(
  selection: VoiceSelection,
  context: {
    locale: AppLocale;
    hasCloneDraft: boolean;
    fineTuned: FineTunedVoiceMeta | null;
  },
): VoiceIdentity {
  const preset: VoiceIdentity = { kind: "preset", locale: context.locale };
  switch (selection.selectedSource) {
    case "clone":
      if (selection.selectedProfileId) {
        return { kind: "clone", profileId: selection.selectedProfileId };
      }
      return context.hasCloneDraft ? { kind: "cloneDraft" } : preset;
    case "fineTuned":
      return context.fineTuned
        ? { kind: "fineTuned", modelSha256: context.fineTuned.modelSha256 }
        : preset;
    case "http":
      return selection.selectedHttpProviderId
        ? { kind: "http", providerId: selection.selectedHttpProviderId }
        : preset;
    default:
      return preset;
  }
}

/** The settings fields that select `voice` (others are left as they are). */
export function selectionFor(voice: VoiceIdentity): Partial<VoiceSelection> {
  switch (voice.kind) {
    case "clone":
      return { selectedSource: "clone", selectedProfileId: voice.profileId };
    case "cloneDraft":
      return { selectedSource: "clone", selectedProfileId: null };
    case "fineTuned":
      return { selectedSource: "fineTuned" };
    case "http":
      return {
        selectedSource: "http",
        selectedHttpProviderId: voice.providerId,
      };
    default:
      return { selectedSource: "preset" };
  }
}

/**
 * The voice a binding's audio should be in: the voice it pins, else the
 * default. A phrase picked from the library has no expected voice.
 */
export function expectedVoice(
  binding: VoicePhraseBinding,
  defaultVoice: VoiceIdentity,
  language?: VoiceLanguage,
): VoiceIdentity | null {
  if (binding.source === "phrase") return null;
  const pinned = binding.generationSource;
  if (!pinned) {
    const actual = language ?? binding.language;
    return defaultVoice.kind === "preset" && actual
      ? { kind: "preset", locale: localeForVoiceLanguage(actual) }
      : defaultVoice;
  }
  return pinned.mode === "http"
    ? { kind: "http", providerId: pinned.providerId }
    : { kind: "preset", locale: pinned.locale };
}

/** Audio in `actual` should be regenerated to be in `expected`. */
export function voiceMismatch(
  actual: VoiceIdentity,
  expected: VoiceIdentity | null,
): boolean {
  return (
    expected !== null && !isRecording(actual) && !sameVoice(actual, expected)
  );
}

export function assetVoice(
  asset: VoiceAssetMeta,
  profilesById: ReadonlyMap<string, VoiceProfileMeta>,
): VoiceIdentity {
  const source = asset.source;
  switch (source.kind) {
    case "cloneProfile": {
      const preset = profilesById.get(source.profileId)?.preset;
      return preset
        ? { kind: "preset", locale: preset.locale }
        : { kind: "clone", profileId: source.profileId };
    }
    case "fineTuned":
      return { kind: "fineTuned", modelSha256: source.modelSha256 };
    case "http":
      return { kind: "http", providerId: source.providerId };
    case "bundledPrompt":
      return { kind: "bundled" };
    case "imported":
      return { kind: "imported" };
  }
}

export type VoiceLabelKey =
  | "voice.voices.label.preset"
  | "voice.voices.label.clone"
  | "voice.voices.label.fineTuned"
  | "voice.cloud.calm"
  | "voice.cloud.preset"
  | "voice.cloud.personal"
  | "voice.voices.label.http"
  | "voice.voices.label.bundled"
  | "voice.voices.label.imported"
  | "voice.voices.label.removed";

export type Translate = (
  key: VoiceLabelKey,
  params?: Record<string, string>,
) => string;

export type VoiceLookup = {
  phrase(id: string): VoicePhraseMeta | undefined;
  activeAssetOf(phraseId: string): VoiceAssetMeta | null;
  canGenerate(phraseId: string): boolean;
  /** The voice of the phrase's active audio; `null` while it has none. */
  activeVoiceOf(phraseId: string): VoiceIdentity | null;
  label(voice: VoiceIdentity): string;
};

/** Lookup tables over one catalog snapshot; build once per catalog change. */
export function createVoiceLookup(
  catalog: VoiceCatalog | null | undefined,
  context: { cloneDraft: CloneDraft | null; translate: Translate },
): VoiceLookup {
  const profiles = new Map(
    (catalog?.profiles ?? []).map((profile) => [profile.id, profile]),
  );
  const providers = new Map<string, HttpProviderMeta>(
    (catalog?.httpProviders ?? []).map((provider) => [provider.id, provider]),
  );
  const assets = new Map(
    (catalog?.assets ?? []).map((asset) => [asset.id, asset]),
  );
  const activeAssets = new Map<string, VoiceAssetMeta>();
  const phrases = new Map<string, VoicePhraseMeta>();
  for (const phrase of catalog?.phrases ?? []) {
    phrases.set(phrase.id, phrase);
    const asset = phrase.activeAssetId && assets.get(phrase.activeAssetId);
    if (asset && canPlayAsset(phrase, asset))
      activeAssets.set(phrase.id, asset);
  }
  const fineTuned = catalog?.fineTunedVoice ?? null;
  const { translate } = context;
  const removed = () => translate("voice.voices.label.removed");
  return {
    phrase: (id) => phrases.get(id),
    activeAssetOf: (id) => activeAssets.get(id) ?? null,
    canGenerate(id) {
      const phrase = phrases.get(id);
      if (!phrase) return false;
      // A built-in recording can be awaiting refresh after a language change.
      if (
        phrase.name.startsWith("auto:voice:alert:") ||
        phrase.name.startsWith("auto:voice:countdown:")
      )
        return false;
      const kind = activeAssets.get(id)?.source.kind;
      return kind !== "imported" && kind !== "bundledPrompt";
    },
    activeVoiceOf(phraseId) {
      const asset = activeAssets.get(phraseId);
      return asset ? assetVoice(asset, profiles) : null;
    },
    label(voice) {
      switch (voice.kind) {
        case "preset":
          return translate("voice.voices.label.preset", {
            language: LOCALE_NATIVE_NAMES[voice.locale],
          });
        case "clone": {
          const profile = profiles.get(voice.profileId);
          return profile
            ? translate("voice.voices.label.clone", { name: profile.name })
            : removed();
        }
        case "cloneDraft":
          return translate("voice.voices.label.clone", {
            name: context.cloneDraft?.name ?? "",
          });
        case "fineTuned":
          return fineTuned?.modelSha256 === voice.modelSha256
            ? translate("voice.voices.label.fineTuned", {
                name: fineTuned.displayName,
              })
            : removed();
        case "http": {
          if (voice.providerId === CLOUD_CALM)
            return translate("voice.cloud.calm");
          if (voice.providerId === CLOUD_PRESET)
            return translate("voice.cloud.preset");
          if (voice.providerId === CLOUD_PERSONAL)
            return translate("voice.cloud.personal");
          const provider = providers.get(voice.providerId);
          return provider
            ? translate("voice.voices.label.http", { name: provider.name })
            : removed();
        }
        case "bundled":
          return translate("voice.voices.label.bundled");
        case "imported":
          return translate("voice.voices.label.imported");
      }
    },
  };
}

export type EntryVoiceState = {
  /** Phrases with audio, out of `total`. */
  done: number;
  total: number;
  /** The voice of the audio there is; `"mixed"` when phrases differ. */
  voice: VoiceIdentity | "mixed" | null;
  /** Some audio is in a voice other than the expected one. */
  mismatched: boolean;
};

/**
 * One binding's audio across its phrases (seven for fantasy-tier text):
 * how many have audio, which voice made it, and whether any of it should
 * be regenerated in the expected voice.
 */
export function entryVoiceState(input: {
  phraseIds: readonly string[];
  /** Phrases the binding compiles to, including ones not created yet. */
  expectedCount: number;
  /** The app ships playable audio for this binding (an alert's line). */
  bundledFallback: boolean;
  expected: VoiceIdentity | null;
  activeVoiceOf: (phraseId: string) => VoiceIdentity | null;
}): EntryVoiceState {
  let done = 0;
  let voice: VoiceIdentity | "mixed" | null = null;
  let mismatched = false;
  for (const phraseId of input.phraseIds) {
    const actual = input.activeVoiceOf(phraseId);
    if (!actual) continue;
    done++;
    if (voice === null) voice = actual;
    else if (voice !== "mixed" && !sameVoice(voice, actual)) voice = "mixed";
    if (voiceMismatch(actual, input.expected)) mismatched = true;
  }
  return {
    done,
    total: Math.max(input.expectedCount, input.phraseIds.length),
    voice,
    mismatched: !input.bundledFallback && mismatched,
  };
}

/** The audio of several parts of one binding, judged as one. */
export function mergeVoiceStates(
  states: readonly EntryVoiceState[],
): EntryVoiceState {
  let done = 0;
  let total = 0;
  let voice: VoiceIdentity | "mixed" | null = null;
  let mismatched = false;
  for (const state of states) {
    done += state.done;
    total += state.total;
    mismatched ||= state.mismatched;
    if (state.voice === null) continue;
    if (voice === null) voice = state.voice;
    else if (
      voice !== "mixed" &&
      (state.voice === "mixed" || !sameVoice(voice, state.voice))
    ) {
      voice = "mixed";
    }
  }
  return { done, total, voice, mismatched };
}

export type VoiceOption =
  | { key: string; voice: { kind: "preset"; locale: AppLocale } }
  | {
      key: string;
      voice: { kind: "clone"; profileId: string };
      profile: VoiceProfileMeta;
    }
  | { key: string; voice: { kind: "cloneDraft" }; draft: CloneDraft }
  | {
      key: string;
      voice: { kind: "fineTuned"; modelSha256: string };
      state: Exclude<FineTunedVoiceState, { kind: "notConfigured" }>;
    }
  | {
      key: string;
      voice: { kind: "http"; providerId: string };
      provider: HttpProviderMeta;
    };

/**
 * Every voice the default can be set to, in display order: the preset,
 * the user's clone profiles (the preset's own cached profiles excluded),
 * a clone not generated with yet, the fine-tuned voice and HTTP services.
 */
export function selectableVoices(input: {
  catalog: VoiceCatalog | null | undefined;
  fineTuned: FineTunedVoiceState | null | undefined;
  cloneDraft: CloneDraft | null;
  locale: AppLocale;
}): VoiceOption[] {
  const options: VoiceOption[] = [
    { key: "preset", voice: { kind: "preset", locale: input.locale } },
  ];
  for (const profile of input.catalog?.profiles ?? []) {
    if (profile.preset) continue;
    options.push({
      key: `clone:${profile.id}`,
      voice: { kind: "clone", profileId: profile.id },
      profile,
    });
  }
  if (input.cloneDraft) {
    options.push({
      key: "cloneDraft",
      voice: { kind: "cloneDraft" },
      draft: input.cloneDraft,
    });
  }
  const fineTuned = input.fineTuned;
  if (fineTuned && fineTuned.kind !== "notConfigured") {
    options.push({
      key: "fineTuned",
      voice: { kind: "fineTuned", modelSha256: fineTuned.voice.modelSha256 },
      state: fineTuned,
    });
  }
  for (const provider of input.catalog?.httpProviders ?? []) {
    options.push({
      key: `http:${provider.id}`,
      voice: { kind: "http", providerId: provider.id },
      provider,
    });
  }
  return options;
}
