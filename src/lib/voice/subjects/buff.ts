import type { VoiceLanguage, VoiceSubject } from "$lib/bindings";
import { resolveBuffDisplayName } from "$lib/config/buff-name-table";
import {
  createDefaultVoiceStacksEventConfig,
  ensureBuffVoiceConfigs,
  type BuffVoiceConfig,
  type BuffVoiceConfigMap,
  type VoiceStacksEventConfig,
} from "$lib/settings-store";
import {
  mergeVoiceConfigPatch,
  type VoiceBindingEventKind,
  type VoiceBindingSubject,
  type VoiceBindingView,
  type VoiceEventConfigAny,
  type VoiceEventSpec,
  type VoiceSubjectAdapter,
} from "../subject-types";
import { skillBuffVoiceKeeper } from "../association";
import {
  localeForVoiceLanguage,
  spokenSeconds,
  spokenStacks,
} from "../voice-language";
import { spokenText } from "./spoken-text";

export type BuffEventKind = "gained" | "expiring" | "lost";

/** A local buff also speaks on its layer count; a target's buff does not. */
export type LocalBuffEventKind = BuffEventKind | "stacks";

export function isBuffEventKind(
  kind: VoiceBindingEventKind,
): kind is BuffEventKind {
  return kind === "gained" || kind === "expiring" || kind === "lost";
}

function isLocalBuffEventKind(
  kind: VoiceBindingEventKind,
): kind is LocalBuffEventKind {
  return isBuffEventKind(kind) || kind === "stacks";
}

/** Highest layer minimum a stack event takes. */
export const MAX_BUFF_STACKS = 999;

export type BuffStacks = Pick<VoiceStacksEventConfig, "minStacks" | "repeat">;

/** `value` as a layer minimum: a whole number from 1 to `MAX_BUFF_STACKS`. */
export function clampMinStacks(value: number): number {
  return Math.min(MAX_BUFF_STACKS, Math.max(1, Math.round(value) || 1));
}

/**
 * The stack settings of `config`, normalized: the one place a hand-edited
 * or imported value is brought into range. Defaults until configured.
 */
export function stacksOf(config: VoiceEventConfigAny | undefined): BuffStacks {
  const stacks =
    config && "minStacks" in config
      ? config
      : createDefaultVoiceStacksEventConfig();
  return {
    minStacks: clampMinStacks(stacks.minStacks),
    repeat: stacks.repeat === "everyLayer" ? "everyLayer" : "once",
  };
}

export function buffStacksAutoText(
  name: string,
  { minStacks, repeat }: BuffStacks,
  language?: VoiceLanguage,
): string {
  return repeat === "once"
    ? spokenText(
        language,
        "voice.auto.buff.stacks",
        name,
        spokenStacks(minStacks, language),
      )
    : spokenText(language, "voice.auto.buff.stacked", name);
}

export function buffLabel(
  view: VoiceBindingView,
  buffId: number,
  locale = view.locale,
): string {
  return resolveBuffDisplayName(buffId, view.buffAliases, locale);
}

export function buffAutoText(
  name: string,
  event: BuffEventKind,
  secondsBefore = 5,
  language?: VoiceLanguage,
): string {
  return spokenText(
    language,
    `voice.auto.buff.${event}`,
    name,
    event === "expiring" ? spokenSeconds(secondsBefore, language) : undefined,
  );
}

/** Buff-shaped events shared by `buff` and `monsterBuff`. */
export function buffEventSpecs(
  autoText: (
    event: BuffEventKind,
    seconds: number,
    language?: VoiceLanguage,
  ) => string,
): readonly VoiceEventSpec[] {
  return [
    {
      eventKind: "gained",
      labelKey: "voice.binding.event.gained",
      expiring: false,
      supportsTier: true,
      autoText: (_, _config, language) => autoText("gained", 0, language),
    },
    {
      eventKind: "expiring",
      labelKey: "voice.binding.event.expiring",
      expiring: true,
      supportsTier: false,
      autoText: (s, _config, language) => autoText("expiring", s, language),
    },
    {
      eventKind: "lost",
      labelKey: "voice.binding.event.lost",
      expiring: false,
      supportsTier: true,
      autoText: (_, _config, language) => autoText("lost", 0, language),
    },
  ];
}

export function buffTrigger(
  subject: VoiceSubject,
  eventKind: VoiceBindingEventKind,
  secondsBefore: number,
) {
  switch (eventKind) {
    case "gained":
      return { subject, event: { kind: "started" as const } };
    case "lost":
      return { subject, event: { kind: "ended" as const } };
    case "expiring":
      return {
        subject,
        event: { kind: "expiringIn" as const, secondsBefore },
      };
    default:
      return null;
  }
}

export function buffConfigIds(
  configs: BuffVoiceConfigMap | null | undefined,
): number[] {
  return Object.keys(ensureBuffVoiceConfigs(configs))
    .map(Number)
    .filter((id) => Number.isInteger(id));
}

export function writeBuffConfig(
  configs: BuffVoiceConfigMap | null | undefined,
  buffId: number,
  eventKind: LocalBuffEventKind,
  next: BuffVoiceConfig[LocalBuffEventKind],
): BuffVoiceConfigMap {
  return mergeVoiceConfigPatch(ensureBuffVoiceConfigs(configs), {
    [String(buffId)]: { [eventKind]: next },
  });
}

type BuffSubject = Extract<VoiceBindingSubject, { kind: "buff" }>;

/** Local buff bindings form their own list, so they are always associated. */
export const buffAdapter: VoiceSubjectAdapter<BuffSubject> = {
  kind: "buff",
  runtime: "backend",
  overview: {
    group: "buff",
    titleKey: "skillMonitor.buff.title",
    navigateKey: "voice.bindings.navigate.buff",
    route: "/main/skill-monitor?tab=buff-settings",
  },
  ruleKey: (subject, eventKind) => `voice:buff:${subject.buffId}:${eventKind}`,
  label: (view, subject) => buffLabel(view, subject.buffId),
  events: (view, subject) => {
    const name = (language?: VoiceLanguage) =>
      buffLabel(view, subject.buffId, localeForVoiceLanguage(language));
    return [
      ...buffEventSpecs((event, s, language) =>
        buffAutoText(name(language), event, s, language),
      ),
      {
        eventKind: "stacks",
        labelKey: "voice.binding.event.stacks",
        expiring: false,
        supportsTier: true,
        autoText: (_, config, language) =>
          buffStacksAutoText(name(language), stacksOf(config), language),
      },
    ];
  },
  readyWithoutPhrase: () => false,
  // Only buffs the page shows (members of its composites included): the
  // test that prunes the others.
  enumerate: (view) => {
    const profile = view.skillProfile;
    if (!profile) return [];
    const shown = skillBuffVoiceKeeper(profile, view.buffComposites);
    return buffConfigIds(profile.buffVoiceConfigs)
      .filter(shown)
      .map((buffId) => ({ kind: "buff" as const, buffId }));
  },
  read: (view, subject, eventKind) => {
    if (!isLocalBuffEventKind(eventKind)) return undefined;
    const configs = ensureBuffVoiceConfigs(view.skillProfile?.buffVoiceConfigs);
    return configs[String(subject.buffId)]?.[eventKind];
  },
  write: (writer, subject, eventKind, next) => {
    if (!isLocalBuffEventKind(eventKind)) return;
    writer.updateSkillProfile((profile) => ({
      ...profile,
      buffVoiceConfigs: writeBuffConfig(
        profile.buffVoiceConfigs,
        subject.buffId,
        eventKind,
        next,
      ),
    }));
  },
  trigger: (subject, eventKind, secondsBefore, config) => {
    const target = { kind: "buff" as const, buffId: subject.buffId };
    if (eventKind !== "stacks") {
      return buffTrigger(target, eventKind, secondsBefore);
    }
    const { minStacks, repeat } = stacksOf(config);
    return {
      subject: target,
      event: { kind: "buffStacksReached", minStacks, repeat },
    };
  },
};
