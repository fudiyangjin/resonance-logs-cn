/**
 * @file Naming contract for auto-managed catalog phrases.
 *
 * A binding's phrase is looked up by *name* in the backend catalog. The name
 * encodes who owns it (`auto` / `custom` source), which rule it belongs to
 * (`voice:buff:101:gained`, ...), for tier-placeholder text which variant it
 * is (`:tier3`, `:previewTier5`), and a hash of the spoken text
 * (`~76ddfb4a`). Hashing the text makes every distinct text its own phrase:
 * loadouts that speak different words for the same subject each keep their
 * audio instead of overwriting one shared phrase, and identical texts share
 * one. Bundled prompts (`auto:voice:alert:*`) keep fixed, hash-less names.
 *
 * The Rust side mirrors this in `voice/phrase_name.rs` (hash, slot and the
 * one-time rename of pre-hash names) and `prompts.rs::managed_name`, so the
 * format here is part of the wire contract and must not drift.
 */
import { formatTier } from "./voice-language";
import type { VoiceLanguage } from "$lib/bindings";
import type { AppLocale } from "$lib/i18n/locales";
import type {
  VoiceBindingGenerationSource,
  VoicePhraseBinding,
  VoiceTierRange,
} from "$lib/settings-store";
import {
  normalizeTierRanges,
  TIER_LEVELS,
  uncoveredTiers,
} from "./tier-ranges";

export { TIER_LEVELS } from "./tier-ranges";

export type ManagedPhraseSource = "auto" | "custom";

export type ManagedPhraseVariant =
  | { kind: "tier"; tier: number }
  | { kind: "previewTier"; tier: number };

export type ManagedPhraseName = {
  source: ManagedPhraseSource;
  ruleKey: string;
  variant?: ManagedPhraseVariant;
  /** `contentHash` of the spoken text; absent on fixed and pre-hash names. */
  hash?: string;
};

const TIER_PLACEHOLDER = /\$\{(?:remodelLevel|阶数)\}/g;
const MANAGED_NAME_PATTERN =
  /^(auto|custom):(voice:.+?)(?::(tier|previewTier)(\d+))?(?:~([0-9a-f]{8}))?$/;

/**
 * FNV-1a 32-bit over the UTF-8 of `"{language}\0{text}"`, as 8 lowercase hex
 * digits. Pinned by the same golden vectors as `phrase_name.rs`.
 */
export function contentHash(text: string, language: VoiceLanguage): string {
  const bytes = new TextEncoder().encode(`${language}\u0000${text}`);
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function managedPhraseName(name: ManagedPhraseName): string {
  const variant = name.variant
    ? `:${name.variant.kind}${name.variant.tier}`
    : "";
  const hash = name.hash ? `~${name.hash}` : "";
  return `${name.source}:${name.ruleKey}${variant}${hash}`;
}

/**
 * Inverse of `managedPhraseName`; `null` for phrases the user created by
 * hand (whose names don't follow the managed pattern).
 */
export function parseManagedPhraseName(name: string): ManagedPhraseName | null {
  const match = MANAGED_NAME_PATTERN.exec(name);
  if (!match) return null;
  const [, source, ruleKey, variantKind, tierText, hash] = match;
  const parsed: ManagedPhraseName = {
    source: source as ManagedPhraseSource,
    ruleKey: ruleKey!,
  };
  if (variantKind && tierText !== undefined) {
    parsed.variant = {
      kind: variantKind as ManagedPhraseVariant["kind"],
      tier: Number(tierText),
    };
  }
  if (hash) parsed.hash = hash;
  return parsed;
}

/** Stable slot across text edits. Pinned voices are separate slots. */
export function managedSlotOf(name: string): string | null {
  const parsed = parseManagedPhraseName(name);
  if (!parsed?.hash) return null;
  // Keep the source and tier, stripping only the content suffix.
  return name.slice(0, -(parsed.hash.length + 1));
}

/** Old exports could retain a language after the machine-local HTTP pin was stripped. */
export function normalizeBinding(
  binding: VoicePhraseBinding,
): VoicePhraseBinding {
  if (binding.source !== "custom" || !("httpLanguage" in binding))
    return binding;
  const { httpLanguage, ...next } = binding;
  if (
    !next.language &&
    httpLanguage &&
    next.generationSource?.mode !== "preset"
  )
    next.language = httpLanguage;
  return next;
}

export function bindingLanguage(
  binding: VoicePhraseBinding,
  defaultLanguage: VoiceLanguage,
): VoiceLanguage {
  const normalized = normalizeBinding(binding);
  return normalized.source === "phrase"
    ? defaultLanguage
    : (normalized.language ?? defaultLanguage);
}

export function hasTierPlaceholder(text: string): boolean {
  return /\$\{(?:remodelLevel|阶数)\}/.test(text);
}

/**
 * Replaces the placeholder with a localized tier (or removes it when `tier` is
 * null, for the no-tier-known fallback), collapsing any resulting double
 * spaces.
 */
export function expandTierPlaceholder(
  text: string,
  tier: number | null,
  language: VoiceLanguage = "zhCn",
): string {
  const replacement = tier === null ? "" : formatTier(tier, language);
  return text
    .replace(TIER_PLACEHOLDER, replacement)
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * The pinned voice as hashed into the slot name, `mode` first as names were
 * first minted. Spelled out because settings reload from disk with sorted
 * keys, which would otherwise rename a preset slot on every restart.
 */
function sourceSlotKey(source: VoiceBindingGenerationSource): string {
  return JSON.stringify(
    source.mode === "http"
      ? { mode: source.mode, providerId: source.providerId }
      : { mode: source.mode, locale: source.locale },
  );
}

/** One managed catalog phrase a binding speaks through. */
export type BindingPhrase = {
  name: string;
  text: string;
  language: VoiceLanguage;
  variant?: ManagedPhraseVariant;
};

export type BindingPhraseInput = {
  ruleKey: string;
  phrase: VoicePhraseBinding;
  /** Auto text with `secondsBefore` already substituted. */
  autoText: string;
  /** A tier row may override the default independently of the base. */
  autoTextForLanguage?: (language: VoiceLanguage) => string;
  /** Resolved global default, before any per-row override. */
  language: VoiceLanguage;
  /** The event may use the fantasy-tier placeholder and per-tier rows. */
  supportsTier: boolean;
  /** The event's per-tier rows; read only when `supportsTier`. */
  tierRanges?: readonly VoiceTierRange[] | undefined;
  /** Bundled-prompt subjects keep fixed names. */
  fixedName?: boolean;
};

/** What one tier speaks: a managed phrase (by name) or a library phrase. */
export type TierTarget = { name: string } | { phraseId: string };

export type TierRowPlan = {
  range: VoiceTierRange;
  /** The row's managed phrases, lowest tier first; none for a library phrase. */
  phrases: BindingPhrase[];
};

/** Every phrase behind one binding event, and which one each tier speaks. */
export type TierPlan = {
  /**
   * The event's own phrase: for tier-placeholder text the
   * placeholder-stripped fallback, the variants of the tiers no row covers
   * or the one plain phrase.
   */
  base: BindingPhrase[];
  /** The normalized rows, in tier order. */
  rows: TierRowPlan[];
  /** Tiers that speak something other than the base phrase. */
  targets: Partial<Record<number, TierTarget>>;
};

type ManagedPhraseBinding = Exclude<VoicePhraseBinding, { source: "phrase" }>;

/** Names the managed phrases of one phrase binding of the event. */
function phraseMaker(input: BindingPhraseInput, phrase: ManagedPhraseBinding) {
  const language = bindingLanguage(phrase, input.language);
  // A pinned voice is its own slot, so its audio never stands in for (or
  // overwrites) the audio generated with another voice.
  const ruleKey =
    phrase.generationSource && !(input.fixedName && phrase.source === "auto")
      ? `${input.ruleKey}:source${contentHash(sourceSlotKey(phrase.generationSource), language)}`
      : input.ruleKey;
  return (text: string, variant?: ManagedPhraseVariant): BindingPhrase => ({
    name: managedPhraseName({
      source: phrase.source,
      ruleKey,
      ...(variant ? { variant } : {}),
      ...(input.fixedName &&
      (phrase.source === "auto" || input.ruleKey.startsWith("voice:countdown:"))
        ? {}
        : { hash: contentHash(text, language) }),
    }),
    text,
    language,
    ...(variant ? { variant } : {}),
  });
}

function basePhrases(
  input: BindingPhraseInput,
  uncovered: readonly number[],
  targets: Partial<Record<number, TierTarget>>,
): BindingPhrase[] {
  const { phrase } = input;
  if (phrase.source === "phrase") return [];
  const language = bindingLanguage(phrase, input.language);
  const raw = (
    phrase.source === "custom" ? phrase.text : input.autoText
  ).trim();
  if (!raw) return [];
  const make = phraseMaker(input, phrase);
  const tiered =
    input.supportsTier && phrase.source === "custom" && hasTierPlaceholder(raw);
  if (!tiered) return [make(raw)];
  const phrases = [make(expandTierPlaceholder(raw, null))];
  for (const tier of uncovered) {
    const variant = make(expandTierPlaceholder(raw, tier, language), {
      kind: "tier",
      tier,
    });
    targets[tier] = { name: variant.name };
    phrases.push(variant);
  }
  return phrases.filter((candidate) => candidate.text);
}

/**
 * A row's phrases: plain text (or the auto text) is one phrase for the whole
 * row, named after its first tier; placeholder text one per tier; a library
 * phrase none.
 */
function rowPhrases(
  input: BindingPhraseInput,
  range: VoiceTierRange,
  targets: Partial<Record<number, TierTarget>>,
): BindingPhrase[] {
  const tiers = TIER_LEVELS.filter(
    (tier) => range.fromTier <= tier && tier <= range.toTier,
  );
  // An explicit empty/unresolved row must not fall through to the base.
  const phraseId =
    range.phrase.source === "phrase" ? range.phrase.phraseId.trim() : "";
  for (const tier of tiers) targets[tier] = { phraseId };
  if (range.phrase.source === "phrase") {
    return [];
  }
  const language = bindingLanguage(range.phrase, input.language);
  const raw = (
    range.phrase.source === "custom"
      ? range.phrase.text
      : (input.autoTextForLanguage?.(language) ?? input.autoText)
  ).trim();
  if (!raw) return [];
  const make = phraseMaker(input, range.phrase);
  if (range.phrase.source === "auto" || !hasTierPlaceholder(raw)) {
    const phrase = make(raw, { kind: "tier", tier: range.fromTier });
    for (const tier of tiers) targets[tier] = { name: phrase.name };
    return [phrase];
  }
  return tiers.map((tier) => {
    const phrase = make(expandTierPlaceholder(raw, tier, language), {
      kind: "tier",
      tier,
    });
    targets[tier] = { name: phrase.name };
    return phrase;
  });
}

/**
 * The one place phrase names are built, shared by compile, preview, the
 * HUD and GC. Names stay `:tier{N}` variants of the binding's rule key, so
 * the naming contract with the backend is unchanged.
 */
export function tierPlan(input: BindingPhraseInput): TierPlan {
  const ranges = input.supportsTier
    ? normalizeTierRanges(input.tierRanges)
    : [];
  const uncovered = uncoveredTiers(ranges);
  const targets: Partial<Record<number, TierTarget>> = {};
  const base = basePhrases(input, uncovered, targets);
  const rows = ranges.map((range) => ({
    range,
    phrases: rowPhrases(input, range, targets),
  }));
  return { base, rows, targets };
}

/**
 * Every managed phrase behind one binding event: the base phrase (for tier
 * text, the placeholder-stripped fallback plus the uncovered tiers), the
 * per-tier rows' phrases. A library
 * phrase and empty text yield none.
 */
export function bindingPhrases(input: BindingPhraseInput): BindingPhrase[] {
  return planPhrases(tierPlan(input));
}

/** A plan's phrases: the base phrase's, then each row's. */
export function planPhrases(plan: TierPlan): BindingPhrase[] {
  return [...plan.base, ...plan.rows.flatMap((row) => row.phrases)];
}

export function voiceLanguageForLocale(locale: AppLocale): VoiceLanguage {
  switch (locale) {
    case "en-US":
      return "enUs";
    case "ja-JP":
      return "jaJp";
    default:
      return "zhCn";
  }
}
