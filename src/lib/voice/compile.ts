/**
 * @file Pure compile pipeline: settings view -> bindings -> phrase requests
 * -> `VoiceRule[]`. No runes, no IPC; the reactive layer (`sync.svelte.ts`)
 * owns phrase materialization and feeds the resulting `PhraseIndex` back in.
 */
import type { VoiceLanguage, VoiceRule, VoiceTrigger } from "$lib/bindings";
import { ensureMonsterSkillEntries } from "$lib/monster-skill-entries";
import { usesCountdown } from "./countdown";
import {
  resolveVoicePriority,
  type VoicePhraseBinding,
} from "$lib/settings-store";
import {
  managedSlotOf,
  planPhrases,
  tierPlan,
  type BindingPhrase,
  type BindingPhraseInput,
  type TierTarget,
} from "./phrase-key";
import { VOICE_SUBJECT_ADAPTERS } from "./registry";
import type {
  OverviewGroup,
  VoiceBindingEventKind,
  VoiceBindingSubject,
  VoiceBindingView,
  VoiceEventConfigAny,
} from "./subject-types";

export {
  bindingPhrases,
  type BindingPhrase,
  type BindingPhraseInput,
} from "./phrase-key";
export type { TierTarget } from "./phrase-key";

export const DEFAULT_COOLDOWN_MS = 2000;
const DEFAULT_SECONDS_BEFORE = 5;

/** One configured (subject, event) pair with everything needed downstream. */
export type VoiceBinding = {
  ruleKey: string;
  subject: VoiceBindingSubject;
  eventKind: VoiceBindingEventKind;
  group: OverviewGroup;
  subjectLabel: string;
  config: VoiceEventConfigAny;
  phrase: VoicePhraseBinding;
  /** Auto text with `secondsBefore` already substituted. */
  autoText: string;
  language: VoiceLanguage;
  /** `null` for frontend-played subjects (minimap cues). */
  trigger: VoiceTrigger | null;
  castDisplayMs?: number | undefined;
  bundledFallback: boolean;
  /** What `phrases` were planned from; GC re-plans it with the preview. */
  phraseInput: BindingPhraseInput;
  /** The managed phrases this binding speaks through (no preview variant). */
  phrases: readonly BindingPhrase[];
  /**
   * Tiers that speak something other than the base phrase: tier-placeholder
   * text and per-tier rows. Empty otherwise.
   */
  tierTargets: Partial<Record<number, TierTarget>>;
};

export type PhraseRequest = {
  name: string;
  text: string;
  language: VoiceLanguage;
};

export type ResolvedPhrase = {
  phraseId: string;
  text: string;
  language: VoiceLanguage;
  /** The phrase has an active asset to play. */
  hasAudio?: boolean;
  /** Length of that asset; 0 or absent when unknown. */
  durationMs?: number;
  updatedAtMs?: number;
};

/** Managed phrase name -> what the backend last confirmed for it. */
export type PhraseIndex = Readonly<Record<string, ResolvedPhrase>>;

export function secondsBeforeOf(config: VoiceEventConfigAny): number {
  const raw =
    "secondsBefore" in config ? config.secondsBefore : DEFAULT_SECONDS_BEFORE;
  return Math.max(1, Math.round(raw));
}

/** Highest number a countdown starts from (`MAX_COUNTDOWN_FROM` in Rust). */
export const MAX_COUNTDOWN_FROM = 10;
/** Pause between the end of the phrase and the first counted digit. */
const COUNTDOWN_GAP_MS = 200;

export type LeadTiming = {
  /** How much earlier than `secondsBefore` the phrase starts. */
  leadAdvanceMs: number;
  /** The digit the countdown starts from; 0 does not count. */
  countdownFrom: number;
};

/**
 * When an expiring event speaks, from its two switches and the length of
 * its audio. `finishBefore` starts the phrase early enough to be done at
 * `secondsBefore`; `countdown` then counts whatever whole seconds are left
 * once the phrase is over, so a digit never talks over the phrase it
 * follows. An unknown length counts as 0.
 */
export function leadTiming(
  config: VoiceEventConfigAny,
  secondsBefore: number,
  durationMs: number,
): LeadTiming {
  const expiring = "secondsBefore" in config ? config : null;
  const duration = Math.max(0, Math.round(durationMs));
  const finishBefore = expiring?.finishBefore === true && duration > 0;
  if (!expiring || !usesCountdown(expiring)) {
    return { leadAdvanceMs: finishBefore ? duration : 0, countdownFrom: 0 };
  }
  // Finished ahead of `secondsBefore`, the phrase leaves a short pause and
  // the count starts at the top. Otherwise it starts at `secondsBefore`
  // and the count picks up at the first whole second after it ends.
  const secondsLeftAfterPhrase = finishBefore
    ? secondsBefore
    : Math.floor((secondsBefore * 1000 - duration) / 1000);
  return {
    leadAdvanceMs: finishBefore ? duration + COUNTDOWN_GAP_MS : 0,
    countdownFrom: Math.max(
      0,
      Math.min(MAX_COUNTDOWN_FROM, secondsLeftAfterPhrase),
    ),
  };
}

export type CollectOptions = {
  /** Include switched-off events too (GC keeps their phrases). */
  includeDisabled?: boolean;
};

/** The configured bindings visible in `view`, in registry order. */
export function collectBindings(
  view: VoiceBindingView,
  { includeDisabled = false }: CollectOptions = {},
): VoiceBinding[] {
  const bindings: VoiceBinding[] = [];
  const castDisplayTimes = new Map(
    ensureMonsterSkillEntries(view.monster.monsterSkillEntries).map(
      ({ skillId, displayMs }) => [skillId, displayMs],
    ),
  );
  for (const adapter of VOICE_SUBJECT_ADAPTERS) {
    for (const subject of adapter.enumerate(view)) {
      const specs = adapter.events(view, subject);
      if (specs.length === 0) continue;
      const subjectLabel = adapter.label(view, subject);
      const language = adapter.language(view);
      for (const spec of specs) {
        const config = adapter.read(view, subject, spec.eventKind);
        if (!config || (!includeDisabled && !config.enabled)) continue;
        const seconds = secondsBeforeOf(config);
        const ruleKey = adapter.ruleKey(subject, spec.eventKind);
        const autoText = spec.autoText(seconds, config);
        const phraseInput: BindingPhraseInput = {
          ruleKey,
          phrase: config.phrase,
          autoText,
          language,
          supportsTier: spec.supportsTier,
          tierRanges: config.tierRanges,
          fixedName: adapter.fixedPhraseName === true,
        };
        const plan = tierPlan(phraseInput);
        bindings.push({
          ruleKey,
          subject,
          eventKind: spec.eventKind,
          group: adapter.overview.group,
          subjectLabel,
          config,
          phrase: config.phrase,
          autoText,
          language,
          castDisplayMs:
            subject.kind === "monsterSkill"
              ? castDisplayTimes.get(subject.skillId)
              : undefined,
          trigger:
            adapter.runtime === "backend"
              ? adapter.trigger(subject, spec.eventKind, seconds, config)
              : null,
          bundledFallback: adapter.readyWithoutPhrase(
            view,
            subject,
            spec.eventKind,
          ),
          phraseInput,
          phrases: planPhrases(plan),
          tierTargets: plan.targets,
        });
      }
    }
  }
  return bindings;
}

/** Every catalog phrase the bindings need, deduplicated by name. */
export function phraseRequests(
  bindings: readonly VoiceBinding[],
): PhraseRequest[] {
  const byName = new Map<string, PhraseRequest>();
  for (const binding of bindings) {
    for (const { name, text, language } of binding.phrases) {
      if (!byName.has(name)) byName.set(name, { name, text, language });
    }
  }
  return [...byName.values()];
}

/**
 * How to resolve a phrase name: `exact` (status views) finds that phrase or
 * nothing; `playable` (compiled rules) falls back, while the phrase does not
 * exist yet, to the newest phrase of the same binding slot that has audio —
 * so an edited text keeps its old voice until the new phrase lands. The
 * backend applies the same rule while a landed phrase still lacks audio.
 */
export type PhraseResolution = "exact" | "playable";

const playableBySlotCache = new WeakMap<
  PhraseIndex,
  ReadonlyMap<string, ResolvedPhrase>
>();

/** Newest phrase with audio per binding slot, built once per index. */
function playableBySlot(
  index: PhraseIndex,
): ReadonlyMap<string, ResolvedPhrase> {
  const cached = playableBySlotCache.get(index);
  if (cached) return cached;
  const bySlot = new Map<string, ResolvedPhrase>();
  for (const [name, phrase] of Object.entries(index)) {
    if (!phrase.hasAudio) continue;
    const slot = managedSlotOf(name);
    if (!slot) continue;
    const newest = bySlot.get(slot);
    if (!newest || (phrase.updatedAtMs ?? 0) > (newest.updatedAtMs ?? 0)) {
      bySlot.set(slot, phrase);
    }
  }
  playableBySlotCache.set(index, bySlot);
  return bySlot;
}

function phraseIdFor(
  name: string,
  index: PhraseIndex,
  resolution: PhraseResolution,
): string | null {
  const exact = index[name];
  if (exact) return exact.phraseId;
  if (resolution === "exact") return null;
  const slot = managedSlotOf(name);
  return slot ? (playableBySlot(index).get(slot)?.phraseId ?? null) : null;
}

/**
 * Length of the audio a binding's base phrase plays: its own, or while it
 * has none, the same-slot phrase the backend falls back to. 0 when unknown.
 */
export function playableDurationMs(
  binding: VoiceBinding,
  index: PhraseIndex,
): number {
  if (binding.phrase.source === "phrase") {
    const phraseId = binding.phrase.phraseId.trim();
    const picked = Object.values(index).find(
      (phrase) => phrase.phraseId === phraseId,
    );
    return picked?.durationMs ?? 0;
  }
  const base = binding.phrases.find((phrase) => !phrase.variant);
  if (!base) return 0;
  const exact = index[base.name];
  if (exact?.hasAudio) return exact.durationMs ?? 0;
  const slot = managedSlotOf(base.name);
  return (slot ? playableBySlot(index).get(slot)?.durationMs : 0) ?? 0;
}

/** Phrase id a binding compiles to (its base phrase). */
export function resolvePhraseId(
  binding: VoiceBinding,
  index: PhraseIndex,
  resolution: PhraseResolution = "playable",
): string | null {
  if (binding.phrase.source === "phrase")
    return binding.phrase.phraseId.trim() || null;
  const base = binding.phrases.find((phrase) => !phrase.variant);
  return base ? phraseIdFor(base.name, index, resolution) : null;
}

/** Phrase id per tier that speaks something other than the base phrase. */
export function resolveTierPhraseIds(
  binding: VoiceBinding,
  index: PhraseIndex,
  resolution: PhraseResolution = "playable",
): Record<number, string> {
  const byTier: Record<number, string> = {};
  for (const [tier, target] of Object.entries(binding.tierTargets)) {
    if (!target) continue;
    const id =
      "phraseId" in target
        ? target.phraseId
        : phraseIdFor(target.name, index, resolution);
    if (id) byTier[Number(tier)] = id;
  }
  return byTier;
}

/** Backend rules for every enabled binding with a trigger and a phrase. */
export function compileVoiceRules(
  bindings: readonly VoiceBinding[],
  index: PhraseIndex,
): VoiceRule[] {
  const rules: VoiceRule[] = [];
  for (const binding of bindings) {
    if (!binding.trigger || !binding.config.enabled) continue;
    const phraseId = resolvePhraseId(binding, index);
    if (!phraseId) continue;
    const rule: VoiceRule = {
      id: binding.ruleKey,
      enabled: true,
      trigger: binding.trigger,
      phraseId,
      priority: resolveVoicePriority(binding.config.priority),
      cooldownMs: DEFAULT_COOLDOWN_MS,
    };
    const byTier = resolveTierPhraseIds(binding, index);
    if (Object.keys(byTier).length > 0) rule.phraseIdByTier = byTier;
    if (
      binding.subject.kind === "monsterSkill" &&
      rule.trigger.event.kind === "started"
    ) {
      const delayMs =
        Math.min(
          60_000,
          Math.max(
            0,
            Math.round((binding.config.castDelaySeconds ?? 0) * 1000),
          ),
        ) || 0;
      const counts = usesCountdown(binding.config);
      const countdownWindowMs = counts
        ? (binding.castDisplayMs ?? 0) - delayMs
        : 0;
      if (counts && countdownWindowMs <= 0) continue;
      if (delayMs > 0 || counts) {
        const countdownFrom = Math.min(
          MAX_COUNTDOWN_FROM,
          Math.floor(countdownWindowMs / 1000),
        );
        rule.trigger = {
          ...rule.trigger,
          event: { kind: "monsterSkillCast", delayMs, countdownWindowMs },
        };
        if (countdownFrom > 0) rule.countdownFrom = countdownFrom;
      }
    }
    if (binding.trigger.event.kind === "expiringIn") {
      const timing = leadTiming(
        binding.config,
        binding.trigger.event.secondsBefore,
        playableDurationMs(binding, index),
      );
      // Left out when 0, the backend's default.
      if (timing.leadAdvanceMs > 0) rule.leadAdvanceMs = timing.leadAdvanceMs;
      if (timing.countdownFrom > 0) rule.countdownFrom = timing.countdownFrom;
    }
    rules.push(rule);
  }
  return rules;
}
