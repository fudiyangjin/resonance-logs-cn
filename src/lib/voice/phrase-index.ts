import type {
  VoiceAssetMeta,
  VoicePhraseMeta,
  VoiceCatalog,
  VoiceLanguage,
} from "$lib/bindings";
import type { BindingPhrase } from "./phrase-key";

export type ResolvedPhrase = {
  phraseId: string;
  text: string;
  language: VoiceLanguage;
  /** The phrase has an active asset to play. */
  hasAudio?: boolean;
  imported?: boolean;
  /** Length of that asset; 0 or absent when unknown. */
  durationMs?: number;
  updatedAtMs?: number;
};

/** Managed phrase name -> what the backend last confirmed for it. */
export type PhraseIndex = Readonly<Record<string, ResolvedPhrase>>;

/** Only an active recording of this phrase and language is eligible. */
export function canPlayAsset(
  phrase: VoicePhraseMeta,
  asset: VoiceAssetMeta | null | undefined,
): boolean {
  return (
    !!asset &&
    asset.id === phrase.activeAssetId &&
    asset.phraseId === phrase.id &&
    (asset.synthesisLanguage == null ||
      asset.synthesisLanguage === phrase.language)
  );
}

const byIdCache = new WeakMap<PhraseIndex, Map<string, ResolvedPhrase>>();
/** Build both lookups in one pass. User-created phrases can share a name,
 * while library references and the player's recordings are identified by ID. */
export function indexCatalog(
  catalog: Pick<VoiceCatalog, "assets" | "phrases"> | undefined,
): PhraseIndex {
  const assets = new Map(catalog?.assets.map((asset) => [asset.id, asset]));
  const index: Record<string, ResolvedPhrase> = Object.create(null);
  const byId = new Map<string, ResolvedPhrase>();
  for (const phrase of catalog?.phrases ?? []) {
    const asset = phrase.activeAssetId
      ? assets.get(phrase.activeAssetId)
      : undefined;
    const item = {
      phraseId: phrase.id,
      text: phrase.text,
      language: phrase.language,
      hasAudio: canPlayAsset(phrase, asset),
      imported: asset?.source.kind === "imported",
      durationMs: Math.round((asset?.durationSec ?? 0) * 1000),
      updatedAtMs: phrase.updatedAtMs,
    };
    index[phrase.name] = item;
    byId.set(phrase.id, item);
  }
  byIdCache.set(index, byId);
  return index;
}

export function phraseById(
  index: PhraseIndex,
  id: string,
): ResolvedPhrase | undefined {
  let byId = byIdCache.get(index);
  if (!byId) {
    byId = new Map(
      Object.values(index).map((phrase) => [phrase.phraseId, phrase]),
    );
    byIdCache.set(index, byId);
  }
  return byId.get(id.trim());
}

export function exactPhrase(
  target: BindingPhrase,
  index: PhraseIndex,
): ResolvedPhrase | undefined {
  const known = index[target.name];
  return known?.language === target.language && known.text === target.text
    ? known
    : undefined;
}
