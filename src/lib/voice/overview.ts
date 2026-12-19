import type { MonsterBuffSourceScope, VoiceLanguage } from "$lib/bindings";
import type { MessageKey } from "$lib/i18n/index.svelte";
import {
  resolveVoicePriority,
  type VoicePhraseBinding,
} from "$lib/settings-store";
import {
  collectBindings,
  type BindingPhrase,
  type PhraseIndex,
  type VoiceBinding,
} from "./compile";
import { exactPhrase, phraseById } from "./phrase-index";
import { bindingLanguage } from "./phrase-key";
import { byKind } from "./registry";
import type {
  OverviewGroup,
  OverviewGroupMeta,
  VoiceBindingView,
} from "./subject-types";

/**
 * Audio generated with one voice: the binding's own phrase, or one of its
 * per-tier rows (which may pin a voice of its own).
 */
export type VoiceBindingPart = {
  language: VoiceLanguage;
  binding: VoicePhraseBinding;
  /** Its managed phrases (none for a library phrase). */
  phrases: readonly BindingPhrase[];
  /** The ids of those that exist, or the picked library phrase. */
  phraseIds: string[];
};

export type VoiceBindingOverviewEntry = {
  id: string;
  subjectLabel: string;
  eventLabelKey: MessageKey;
  binding: VoicePhraseBinding;
  /** Auto text for `binding.source === "auto"` (seconds already substituted). */
  autoText: string;
  /**
   * The binding's own phrase, `null` until it exists. Status is exact: a
   * binding whose edited text still plays the previous audio is pending.
   */
  phraseId: string | null;
  language: VoiceLanguage;
  /** True when the app bundle already contains playable audio for this binding. */
  bundledFallback: boolean;
  /** The base phrase, then each per-tier row; generated and judged apart. */
  parts: VoiceBindingPart[];
  priority: number;
  navigateTo: OverviewGroup;
  monsterBuffSourceScope?: MonsterBuffSourceScope;
};

function partOf(
  binding: VoicePhraseBinding,
  phrases: readonly BindingPhrase[],
  index: PhraseIndex,
  defaultLanguage: VoiceLanguage,
): VoiceBindingPart {
  const phraseIds =
    binding.source === "phrase"
      ? [binding.phraseId.trim()].filter(Boolean)
      : phrases.flatMap((phrase) => exactPhrase(phrase, index)?.phraseId ?? []);
  const language =
    binding.source === "phrase"
      ? (phraseById(index, binding.phraseId)?.language ?? defaultLanguage)
      : bindingLanguage(binding, defaultLanguage);
  return { binding, phrases, phraseIds, language };
}

export function overviewEntryOf(
  binding: VoiceBinding,
  index: PhraseIndex,
): VoiceBindingOverviewEntry {
  const { plan } = binding;
  const part = (
    source: VoicePhraseBinding,
    phrases: readonly BindingPhrase[],
  ) => partOf(source, phrases, index, binding.phraseInput.language);
  const base = part(binding.phrase, plan.base);
  const main = plan.base.find((phrase) => !phrase.variant);
  return {
    id: binding.ruleKey,
    subjectLabel: binding.subjectLabel,
    eventLabelKey: `voice.binding.event.${binding.eventKind}`,
    binding: binding.phrase,
    autoText: binding.autoText,
    phraseId:
      binding.phrase.source === "phrase"
        ? (base.phraseIds[0] ?? null)
        : ((main && exactPhrase(main, index)?.phraseId) ?? null),
    language: base.language,
    bundledFallback: binding.bundledFallback,
    parts: [
      base,
      ...plan.rows.map((row) => part(row.range.phrase, row.phrases)),
    ],
    priority: resolveVoicePriority(binding.config.priority),
    navigateTo: binding.group,
    ...(binding.subject.kind === "monsterBuff"
      ? { monsterBuffSourceScope: binding.subject.sourceScope }
      : {}),
  };
}

/**
 * Every enabled binding (whether or not its phrase has resolved yet), for
 * the read-only "播报总览" tab so pending entries stay visible.
 */
export function listVoiceBindingOverview(
  view: VoiceBindingView,
  index: PhraseIndex,
): VoiceBindingOverviewEntry[] {
  return collectBindings(view).map((binding) =>
    overviewEntryOf(binding, index),
  );
}

/** Group metadata (title / navigation) in display order. */
export function overviewGroups(): readonly OverviewGroupMeta[] {
  return (
    [
      "buff",
      "skill",
      "monsterBuff",
      "counter",
      "dbm",
      "entity",
      "monsterSkill",
      "rosterSkill",
      "teammateFantasy",
      "minimap",
      "alerts",
    ] as const
  ).map((group) => {
    const kind = (
      {
        buff: "buff",
        skill: "skill",
        monsterBuff: "monsterBuff",
        counter: "counterSlot",
        dbm: "dbm",
        entity: "entity",
        monsterSkill: "monsterSkill",
        rosterSkill: "rosterSkill",
        teammateFantasy: "teammateFantasy",
        minimap: "minimapCue",
        alerts: "gameAlert",
      } as const
    )[group];
    return byKind(kind).overview;
  });
}
