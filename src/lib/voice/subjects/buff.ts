import type { VoiceSubject } from "$lib/bindings";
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
): string {
  return repeat === "once" ? `${name}已叠到${minStacks}层` : `${name}叠层`;
}

export function buffLabel(view: VoiceBindingView, buffId: number): string {
  return resolveBuffDisplayName(buffId, view.buffAliases, view.locale);
}

export function buffAutoText(
  name: string,
  event: BuffEventKind,
  secondsBefore = 5,
): string {
  switch (event) {
    case "gained":
      return `${name}已生效`;
    case "expiring":
      return `${name}还有${secondsBefore}秒失效`;
    case "lost":
      return `${name}已失效`;
  }
}

/** Buff-shaped events shared by `buff` and `monsterBuff`. */
export function buffEventSpecs(
  autoText: (event: BuffEventKind, seconds: number) => string,
): readonly VoiceEventSpec[] {
  return [
    {
      eventKind: "gained",
      labelKey: "voice.binding.event.gained",
      expiring: false,
      supportsTier: true,
      autoText: () => autoText("gained", 0),
    },
    {
      eventKind: "expiring",
      labelKey: "voice.binding.event.expiring",
      expiring: true,
      supportsTier: false,
      autoText: (s) => autoText("expiring", s),
    },
    {
      eventKind: "lost",
      labelKey: "voice.binding.event.lost",
      expiring: false,
      supportsTier: true,
      autoText: () => autoText("lost", 0),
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
    const name = buffLabel(view, subject.buffId);
    return [
      ...buffEventSpecs((event, s) => buffAutoText(name, event, s)),
      {
        eventKind: "stacks",
        labelKey: "voice.binding.event.stacks",
        expiring: false,
        supportsTier: true,
        autoText: (_, config) => buffStacksAutoText(name, stacksOf(config)),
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
  language: () => "zhCn",
};
