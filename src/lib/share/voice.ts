/**
 * @file Voice bindings across machines (`docs/SCHEME_SHARING_DESIGN.md` §5.8).
 *
 * A bundle carries bindings as text, so the importer speaks them with their
 * own voice. The one exception is custom audio the author imported into the
 * phrase library (a recording, a sound effect): text cannot reproduce it, so
 * it travels as a clip — all clips or none, the author's choice — and
 * bindings point at it as `{ source: "phrase", phraseId: "clip:<id>" }`.
 */
import type { VoiceCatalog, VoiceLanguage } from "$lib/bindings";
import type { VoicePhraseBinding } from "$lib/settings-store";
import type { ShareAsset } from "./types";

export const CLIP_PREFIX = "clip:";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isPhraseBinding(value: unknown): value is VoicePhraseBinding {
  if (!isRecord(value)) return false;
  const source = value["source"];
  return source === "auto" || source === "custom" || source === "phrase";
}

/** Deep copy of `value` with every `phrase` binding passed through `map`. */
export function mapPhraseBindings<T>(
  value: T,
  map: (binding: VoicePhraseBinding) => VoicePhraseBinding,
): T {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (!isRecord(node)) return node;
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(node)) {
      out[key] =
        key === "phrase" && isPhraseBinding(child) ? map(child) : walk(child);
    }
    return out;
  };
  return walk(value) as T;
}

/** Ids of the clips `value`'s bindings play. */
export function collectClipIds(value: unknown): string[] {
  const ids = new Set<string>();
  mapPhraseBindings(value, (binding) => {
    if (
      binding.source === "phrase" &&
      binding.phraseId.startsWith(CLIP_PREFIX)
    ) {
      ids.add(binding.phraseId.slice(CLIP_PREFIX.length));
    }
    return binding;
  });
  return [...ids];
}

/** Drops a pinned http provider: its id names a provider of one machine. */
function withoutHttpPin(binding: VoicePhraseBinding): VoicePhraseBinding {
  if (binding.source === "phrase") return binding;
  if (binding.generationSource?.mode !== "http") return binding;
  const { generationSource: _pin, ...rest } = binding;
  void _pin;
  return rest as VoicePhraseBinding;
}

function textBinding(
  text: string,
  language: VoiceLanguage | null,
): VoicePhraseBinding {
  const trimmed = text.trim();
  if (!trimmed) return { source: "auto" };
  return language
    ? { source: "custom", text: trimmed, httpLanguage: language }
    : { source: "custom", text: trimmed };
}

// --- Export -------------------------------------------------------------------

export type CatalogPhrase = {
  id: string;
  name: string;
  text: string;
  language: VoiceLanguage;
  /** Its active audio was imported by the player, not generated. */
  customAudio: boolean;
  durationMs: number;
};

export function catalogPhrases(
  catalog: VoiceCatalog | null | undefined,
): Map<string, CatalogPhrase> {
  const assets = new Map(
    (catalog?.assets ?? []).map((asset) => [asset.id, asset]),
  );
  const phrases = new Map<string, CatalogPhrase>();
  for (const phrase of catalog?.phrases ?? []) {
    const asset = phrase.activeAssetId
      ? assets.get(phrase.activeAssetId)
      : undefined;
    phrases.set(phrase.id, {
      id: phrase.id,
      name: phrase.name,
      text: phrase.text,
      language: phrase.language,
      customAudio: asset?.source.kind === "imported",
      durationMs: Math.round((asset?.durationSec ?? 0) * 1000),
    });
  }
  return phrases;
}

/** The phrase-library clips `values` would carry as custom audio. */
export function customAudioPhrases(
  values: readonly unknown[],
  phrases: ReadonlyMap<string, CatalogPhrase>,
): CatalogPhrase[] {
  const found = new Map<string, CatalogPhrase>();
  for (const value of values) {
    mapPhraseBindings(value, (binding) => {
      if (binding.source === "phrase") {
        const phrase = phrases.get(binding.phraseId.trim());
        if (phrase?.customAudio) found.set(phrase.id, phrase);
      }
      return binding;
    });
  }
  return [...found.values()];
}

/**
 * A binding as it goes into a bundle. Library phrases become text; with
 * `includeAudio`, custom audio becomes a clip reference instead.
 */
export function exportBinding(
  binding: VoicePhraseBinding,
  phrases: ReadonlyMap<string, CatalogPhrase>,
  includeAudio: boolean,
): VoicePhraseBinding {
  if (binding.source !== "phrase") return withoutHttpPin(binding);
  const phrase = phrases.get(binding.phraseId.trim());
  if (!phrase) return { source: "auto" };
  if (includeAudio && phrase.customAudio) {
    return { source: "phrase", phraseId: `${CLIP_PREFIX}${phrase.id}` };
  }
  return textBinding(phrase.text, phrase.language);
}

// --- Import -------------------------------------------------------------------

/**
 * A bundled binding as this machine stores it. `clipPhraseIds` maps clips to
 * the local phrases they were imported into; without an entry (or when the
 * player chose their own voice) a clip falls back to its text. A plain phrase
 * binding (an old loadout file) keeps its phrase when this machine has it
 * (`localPhrases`), else it reads the name.
 */
export function importBinding(
  binding: VoicePhraseBinding,
  assets: ReadonlyMap<string, ShareAsset>,
  clipPhraseIds: ReadonlyMap<string, string> | null,
  localPhrases: ReadonlySet<string>,
): VoicePhraseBinding {
  if (binding.source !== "phrase") return withoutHttpPin(binding);
  if (!binding.phraseId.startsWith(CLIP_PREFIX)) {
    return localPhrases.has(binding.phraseId.trim())
      ? binding
      : { source: "auto" };
  }
  const clipId = binding.phraseId.slice(CLIP_PREFIX.length);
  const local = clipPhraseIds?.get(clipId);
  if (local) return { source: "phrase", phraseId: local };
  const asset = assets.get(clipId);
  return asset
    ? textBinding(asset.text || asset.name, asset.language)
    : { source: "auto" };
}
