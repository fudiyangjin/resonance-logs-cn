/**
 * @file Turns the saved voice generation source (voice settings) into the
 * `source` of a `voiceGenerate` request, so the phrase library and the
 * bindings tab resolve it the same way.
 */
import type { VoiceGenerateRequestDto, VoiceProfileMeta } from "$lib/bindings";
import { isAppLocale, type AppLocale } from "$lib/i18n/locales";
import type {
  VoiceBindingGenerationSource,
  VoicePhraseBinding,
  VoiceSourceSetting,
} from "$lib/settings-store";

export type GenerationSource = VoiceGenerateRequestDto["source"];

/** A matching embedding or a locally available WAV can be used without prompting. */
export function needsCloneReference(
  profile: Pick<
    VoiceProfileMeta,
    "modelSha256" | "cachedModelSha256" | "preset" | "refAudioRetained"
  >,
  selectedHash: string | null,
): boolean {
  if (!selectedHash || profile.preset || profile.refAudioRetained) return false;
  // New status snapshots validate every cached profile, including the
  // original. Older snapshots have only the original model fingerprint.
  return !(profile.cachedModelSha256 ?? [profile.modelSha256]).includes(
    selectedHash,
  );
}

/** Text source changes keep the spoken language and an explicitly pinned voice.
 * Library items have their own language and audio, bundled alerts their own voice. */
export function switchPhraseSource(
  binding: VoicePhraseBinding,
  source: VoicePhraseBinding["source"],
  firstPhraseId: string,
  bundledAuto = false,
): VoicePhraseBinding {
  if (source === "phrase") return { source, phraseId: firstPhraseId };
  const options = binding.source === "phrase" ? undefined : binding;
  const language = options?.language ? { language: options.language } : {};
  const voice =
    options?.generationSource && !(source === "auto" && bundledAuto)
      ? { generationSource: options.generationSource }
      : {};
  return source === "auto"
    ? { source, ...language, ...voice }
    : { source, text: "", ...language, ...voice };
}

// These reserved IDs are persisted in settings and in generated audio metadata.
export const CLOUD_CALM = "bptimer-cloud";
export const CLOUD_PRESET = "bptimer-preset";
export const CLOUD_PERSONAL = "bptimer-personal";
type CloudProvider =
  | typeof CLOUD_CALM
  | typeof CLOUD_PRESET
  | typeof CLOUD_PERSONAL;
export function isCloudProvider(
  id: string | null | undefined,
): id is CloudProvider {
  return id === CLOUD_CALM || id === CLOUD_PRESET || id === CLOUD_PERSONAL;
}

type CloudSendNotice = "voice.cloud.calmNotice" | "voice.cloud.sendNotice";

export function cloudNoticeKey(id: CloudProvider): CloudSendNotice {
  return id === CLOUD_CALM
    ? "voice.cloud.calmNotice"
    : "voice.cloud.sendNotice";
}

export type CloudNotice = CloudSendNotice | "voice.cloud.batchNotice";

export function mergeCloudNotice(
  previous: CloudNotice | undefined,
  id: CloudProvider,
): CloudNotice {
  const notice = cloudNoticeKey(id);
  return previous && previous !== notice ? "voice.cloud.batchNotice" : notice;
}

export function isCloudGeneration(source: GenerationSource | null): source is {
  mode: "http";
  providerId: CloudProvider;
} {
  return source?.mode === "http" && isCloudProvider(source.providerId);
}

/**
 * A preset uses the resolved speech locale unless the user pinned a
 * reference voice. Rust's VoicePresetLocale uses the same identifiers.
 */
export function presetSourceForLocale(locale: AppLocale): GenerationSource {
  return { mode: "preset", locale };
}

/** HTTP providers synthesize remotely; every other source runs the local model. */
export function sourceNeedsLocalModel(source: VoiceSourceSetting): boolean {
  return source !== "http";
}

/**
 * A clone voice the user added (a name and a reference clip) that has no
 * profile yet: like the old "新建音色", its profile is extracted by the
 * first generation that uses it. Kept in memory only.
 */
export type CloneDraft = {
  name: string;
  referenceWavPath: string;
  keepReference: boolean;
};

export type SavedSourceContext = {
  selectedSource: VoiceSourceSetting;
  selectedProfileId: string | null;
  selectedHttpProviderId: string | null;
  modelReady: boolean;
  locale: AppLocale;
  /** Generates the clone voice while `clone` has no profile selected. */
  cloneDraft?: CloneDraft | null;
};

/**
 * The saved source as a request source, or `null` while it cannot generate:
 * the local model is missing, or no profile / provider is picked.
 */
export function resolveSavedGenerationSource(
  context: SavedSourceContext,
): GenerationSource | null {
  if (sourceNeedsLocalModel(context.selectedSource) && !context.modelReady) {
    return null;
  }
  switch (context.selectedSource) {
    case "preset":
      return presetSourceForLocale(context.locale);
    case "clone":
      if (context.selectedProfileId) {
        return { mode: "cloneExisting", profileId: context.selectedProfileId };
      }
      return context.cloneDraft
        ? {
            mode: "cloneNew",
            name: context.cloneDraft.name,
            referenceWavPath: context.cloneDraft.referenceWavPath,
            keepReference: context.cloneDraft.keepReference,
          }
        : null;
    case "http":
      return context.selectedHttpProviderId
        ? { mode: "http", providerId: context.selectedHttpProviderId }
        : null;
  }
}

/** `<select>` value of a binding's voice: `default`, `preset:<locale>` or `http:<id>`. */
export function encodeBindingSource(
  source: VoiceBindingGenerationSource | undefined,
): string {
  if (!source) return "default";
  return source.mode === "http"
    ? `http:${source.providerId}`
    : `preset:${source.locale}`;
}

/** Inverse of `encodeBindingSource`; `undefined` follows the voice settings. */
export function decodeBindingSource(
  value: string,
): VoiceBindingGenerationSource | undefined {
  if (value.startsWith("http:")) {
    const providerId = value.slice("http:".length);
    return providerId ? { mode: "http", providerId } : undefined;
  }
  if (value.startsWith("preset:")) {
    const locale = value.slice("preset:".length);
    return isAppLocale(locale) ? { mode: "preset", locale } : undefined;
  }
  return undefined;
}

export type BindingSourceContext = {
  /** The voice settings' source (`resolveSavedGenerationSource`). */
  saved: GenerationSource | null;
  modelReady: boolean;
  httpProviderIds: readonly string[];
};

/**
 * What a binding generates with: the voice it pins, else the saved source;
 * `null` while that can't generate (no local model for a preset, a removed
 * HTTP provider, nothing saved). A library phrase pins nothing.
 */
export function resolveBindingGenerationSource(
  binding: VoicePhraseBinding,
  context: BindingSourceContext,
): GenerationSource | null {
  const pinned =
    binding.source === "phrase" ? undefined : binding.generationSource;
  if (!pinned) return context.saved;
  if (pinned.mode === "preset") return context.modelReady ? pinned : null;
  return isCloudProvider(pinned.providerId) ||
    context.httpProviderIds.includes(pinned.providerId)
    ? pinned
    : null;
}

/** Identifies a source regardless of its fields' order (settings read back key-sorted). */
function sourceKey(source: GenerationSource): string {
  switch (source.mode) {
    case "preset":
      return `preset:${source.locale}`;
    case "cloneExisting":
      return `clone:${source.profileId}`;
    case "cloneRefresh":
      return `cloneRefresh:${source.profileId}`;
    case "cloneNew":
      return `cloneNew:${source.referenceWavPath}`;
    case "http":
      return `http:${source.providerId}`;
  }
}

/** One generation request per voice, each phrase once, in first-seen order. */
export function groupBySource(
  items: readonly { source: GenerationSource; phraseIds: readonly string[] }[],
): { source: GenerationSource; phraseIds: string[] }[] {
  const batches = new Map<
    string,
    { source: GenerationSource; phraseIds: Set<string> }
  >();
  for (const { source, phraseIds } of items) {
    const key = sourceKey(source);
    const batch = batches.get(key) ?? { source, phraseIds: new Set<string>() };
    for (const id of phraseIds) batch.phraseIds.add(id);
    batches.set(key, batch);
  }
  return [...batches.values()]
    .filter((batch) => batch.phraseIds.size > 0)
    .map((batch) => ({
      source: batch.source,
      phraseIds: [...batch.phraseIds],
    }));
}
