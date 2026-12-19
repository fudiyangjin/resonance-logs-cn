/**
 * @file Pure compile pipeline: settings view -> bindings -> phrase requests
 * -> `VoiceRule[]`. No runes, no IPC; the reactive layer (`sync.svelte.ts`)
 * owns phrase materialization and feeds the resulting `PhraseIndex` back in.
 */
import type {
  VoiceLanguage,
  VoiceRule,
  VoiceTrigger,
  MinimapVoiceCue,
} from "$lib/bindings";
import { ensureMonsterSkillEntries } from "$lib/monster-skill-entries";
import {
  exactPhrase,
  phraseById,
  type PhraseIndex,
  type ResolvedPhrase,
} from "./phrase-index";
import { usesCountdown } from "./countdown";
import {
  resolveVoicePriority,
  type VoicePhraseBinding,
} from "$lib/settings-store";
import {
  bindingLanguage,
  normalizeBinding,
  managedSlotOf,
  planPhrases,
  tierPlan,
  type BindingPhrase,
  type BindingPhraseInput,
  type TierPlan,
} from "./phrase-key";
import { VOICE_SUBJECT_ADAPTERS } from "./registry";
import type {
  OverviewGroup,
  VoiceBindingEventKind,
  VoiceBindingSubject,
  VoiceBindingView,
  VoiceEventConfigAny,
  VoiceEventSpec,
} from "./subject-types";

export {
  bindingPhrases,
  type BindingPhrase,
  type BindingPhraseInput,
} from "./phrase-key";
export type { PhraseIndex, ResolvedPhrase } from "./phrase-index";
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
  plan: TierPlan;
  phraseInput: BindingPhraseInput;
  /** The managed phrases this binding speaks through (no preview variant). */
  phrases: readonly BindingPhrase[];
};

export type PhraseRequest = {
  name: string;
  text: string;
  language: VoiceLanguage;
};

export function secondsBeforeOf(config: VoiceEventConfigAny): number {
  const raw =
    "secondsBefore" in config ? config.secondsBefore : DEFAULT_SECONDS_BEFORE;
  return Math.max(1, Math.round(raw));
}

/** Shared by the editor, live rules, shares and cleanup. Render the same
 * normalized lead time and language even when a setting came from an import. */
export function eventPhraseInput(
  ruleKey: string,
  spec: Pick<VoiceEventSpec, "autoText" | "supportsTier">,
  config: VoiceEventConfigAny | undefined,
  defaultLanguage: VoiceLanguage,
  fixedName = false,
): BindingPhraseInput {
  const seconds = config ? secondsBeforeOf(config) : DEFAULT_SECONDS_BEFORE;
  const phrase = normalizeBinding(config?.phrase ?? { source: "auto" });
  const autoTextForLanguage = (language: VoiceLanguage) =>
    spec.autoText(seconds, config, language);
  return {
    ruleKey,
    phrase,
    language: defaultLanguage,
    fixedName,
    autoText: autoTextForLanguage(bindingLanguage(phrase, defaultLanguage)),
    autoTextForLanguage,
    supportsTier: spec.supportsTier,
    tierRanges: config?.tierRanges,
  };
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
      for (const spec of specs) {
        const config = adapter.read(view, subject, spec.eventKind);
        if (!config || (!includeDisabled && !config.enabled)) continue;
        const seconds = secondsBeforeOf(config);
        const ruleKey = adapter.ruleKey(subject, spec.eventKind);
        const phraseInput = eventPhraseInput(
          ruleKey,
          spec,
          config,
          view.defaultLanguage,
          adapter.fixedPhraseName,
        );
        const { phrase, autoText } = phraseInput;
        const language = bindingLanguage(phrase, view.defaultLanguage);
        const plan = tierPlan(phraseInput);
        bindings.push({
          ruleKey,
          subject,
          eventKind: spec.eventKind,
          group: adapter.overview.group,
          subjectLabel,
          config,
          phrase,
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
          plan,
          phrases: planPhrases(plan),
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

export type PlaybackFallbacks = ReadonlyMap<string, ResolvedPhrase>;

/** A text edit may retain only the previously selected audio for this slot.
 * Never infer selection from timestamps: an older request can finish late. */
export function createPlaybackHistory() {
  let previous = new Map<string, BindingPhrase>();
  return (
    bindings: readonly VoiceBinding[],
    index: PhraseIndex,
  ): PlaybackFallbacks => {
    const next = new Map<string, BindingPhrase>();
    const fallbacks = new Map<string, ResolvedPhrase>();
    for (const { phrases } of bindings) {
      for (const target of phrases) {
        const slot = managedSlotOf(target.name);
        if (!slot) continue;
        if (exactPhrase(target, index)?.hasAudio) {
          next.set(slot, target);
          continue;
        }
        const last = previous.get(slot);
        if (!last || last.language !== target.language) continue;
        const prior = exactPhrase(last, index);
        if (!prior?.hasAudio) continue;
        next.set(slot, last);
        fallbacks.set(target.name, prior);
      }
    }
    previous = next;
    return fallbacks;
  };
}

function playable(
  target: BindingPhrase,
  index: PhraseIndex,
  fallbacks?: PlaybackFallbacks,
) {
  const exact = exactPhrase(target, index);
  return exact?.hasAudio ? exact : fallbacks?.get(target.name);
}

export function countdownLanguages(
  bindings: readonly VoiceBinding[],
  index: PhraseIndex,
): VoiceLanguage[] {
  const languages = new Set<VoiceLanguage>();
  for (const binding of bindings) {
    if (!usesCountdown(binding.config)) continue;
    const language =
      binding.phrase.source === "phrase"
        ? phraseById(index, binding.phrase.phraseId)?.language
        : binding.language;
    if (language) languages.add(language);
  }
  return [...languages];
}

function playableBase(
  binding: VoiceBinding,
  index: PhraseIndex,
  fallbacks?: PlaybackFallbacks,
) {
  if (binding.phrase.source === "phrase") {
    const ref = phraseById(index, binding.phrase.phraseId);
    return ref?.hasAudio ? ref : undefined;
  }
  const base = binding.phrases.find((phrase) => !phrase.variant);
  return base ? playable(base, index, fallbacks) : undefined;
}

/** A defined empty id deliberately silences an unready override. */
function resolveTierPhraseIds(
  binding: VoiceBinding,
  index: PhraseIndex,
  language: VoiceLanguage,
  fallbacks?: PlaybackFallbacks,
) {
  const languages: Record<number, VoiceLanguage> = {};
  const byTier: Record<number, string> = {};
  for (const [tier, target] of Object.entries(binding.plan.targets)) {
    if (!target) continue;
    let resolved: ResolvedPhrase | undefined;
    if ("phraseId" in target) {
      resolved = phraseById(index, target.phraseId);
    } else {
      const phrase = binding.phrases.find(
        (phrase) => phrase.name === target.name,
      );
      if (phrase) resolved = playable(phrase, index, fallbacks);
    }
    byTier[Number(tier)] = resolved?.hasAudio ? resolved.phraseId : "";
    if (resolved?.hasAudio && resolved.language !== language)
      languages[Number(tier)] = resolved.language;
  }
  return { byTier, languages };
}

export function compileMinimapCues(
  bindings: readonly VoiceBinding[],
  index: PhraseIndex,
  fallbacks?: PlaybackFallbacks,
): Record<string, MinimapVoiceCue> {
  const cues: Record<string, MinimapVoiceCue> = {};
  for (const binding of bindings) {
    if (binding.subject.kind !== "minimapCue" || !binding.config.enabled)
      continue;
    const base = playableBase(binding, index, fallbacks);
    if (base)
      cues[binding.subject.cueId] = {
        phraseId: base.phraseId,
        language: base.language,
        priority: resolveVoicePriority(binding.config.priority),
      };
  }
  return cues;
}

/** Backend rules for every enabled binding with a trigger and a phrase. */
export function compileVoiceRules(
  bindings: readonly VoiceBinding[],
  index: PhraseIndex,
  fallbacks?: PlaybackFallbacks,
): VoiceRule[] {
  const rules: VoiceRule[] = [];
  for (const binding of bindings) {
    if (!binding.trigger || !binding.config.enabled) continue;
    const base = playableBase(binding, index, fallbacks);
    const { byTier, languages } = resolveTierPhraseIds(
      binding,
      index,
      base?.language ?? binding.language,
      fallbacks,
    );
    if (!base && !Object.values(byTier).some(Boolean)) continue;
    const rule: VoiceRule = {
      id: binding.ruleKey,
      enabled: true,
      trigger: binding.trigger,
      phraseId: base?.phraseId ?? "",
      language: base?.language ?? binding.language,
      priority: resolveVoicePriority(binding.config.priority),
      cooldownMs: DEFAULT_COOLDOWN_MS,
    };
    if (Object.keys(languages).length > 0) rule.languageByTier = languages;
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
        base?.durationMs ?? 0,
      );
      // Left out when 0, the backend's default.
      if (timing.leadAdvanceMs > 0) rule.leadAdvanceMs = timing.leadAdvanceMs;
      if (timing.countdownFrom > 0) rule.countdownFrom = timing.countdownFrom;
    }
    rules.push(rule);
  }
  return rules;
}
