import type { VoiceLanguage, VoiceSubject } from "$lib/bindings";
import {
  ensureSkillVoiceConfigs,
  type SkillVoiceConfig,
  type SkillVoiceConfigMap,
} from "$lib/settings-store";
import { findAnySkillByBaseId } from "$lib/skill-mappings";
import { localeForVoiceLanguage, spokenSeconds } from "../voice-language";
import { spokenText } from "./spoken-text";
import {
  mergeVoiceConfigPatch,
  type VoiceBindingEventKind,
  type VoiceBindingSubject,
  type VoiceBindingView,
  type VoiceEventSpec,
  type VoiceSubjectAdapter,
} from "../subject-types";

export type SkillEventKind = "cast" | "ready" | "readyIn";

export function isSkillEventKind(
  kind: VoiceBindingEventKind,
): kind is SkillEventKind {
  return kind === "cast" || kind === "ready" || kind === "readyIn";
}

export function skillLabel(
  view: VoiceBindingView,
  skillId: number,
  locale = view.locale,
): string {
  const classKey = view.skillProfile?.selectedClass ?? "";
  return (
    findAnySkillByBaseId(classKey, skillId, locale)?.name?.trim() ||
    `#${skillId}`
  );
}

export function skillAutoText(
  name: string,
  event: SkillEventKind,
  secondsBefore = 5,
  language?: VoiceLanguage,
): string {
  return spokenText(
    language,
    `voice.auto.skill.${event}`,
    name,
    event === "readyIn" ? spokenSeconds(secondsBefore, language) : undefined,
  );
}

export function skillEventSpecs(
  autoText: (
    event: SkillEventKind,
    seconds: number,
    language?: VoiceLanguage,
  ) => string,
): readonly VoiceEventSpec[] {
  return [
    {
      eventKind: "cast",
      labelKey: "voice.binding.event.cast",
      expiring: false,
      supportsTier: false,
      autoText: (_, _config, language) => autoText("cast", 0, language),
    },
    {
      eventKind: "ready",
      labelKey: "voice.binding.event.ready",
      expiring: false,
      supportsTier: false,
      autoText: (_, _config, language) => autoText("ready", 0, language),
    },
    {
      eventKind: "readyIn",
      labelKey: "voice.binding.event.readyIn",
      expiring: true,
      supportsTier: false,
      autoText: (s, _config, language) => autoText("readyIn", s, language),
    },
  ];
}

export function skillConfigIds(
  configs: SkillVoiceConfigMap | null | undefined,
): number[] {
  return Object.keys(ensureSkillVoiceConfigs(configs))
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0);
}

function writeSkillConfig(
  configs: SkillVoiceConfigMap | null | undefined,
  skillId: number,
  eventKind: SkillEventKind,
  next: SkillVoiceConfig[SkillEventKind],
): SkillVoiceConfigMap {
  return mergeVoiceConfigPatch(ensureSkillVoiceConfigs(configs), {
    [String(skillId)]: { [eventKind]: next },
  });
}

type SkillSubject = Extract<VoiceBindingSubject, { kind: "skill" }>;

/**
 * Skill bindings form their own list, like local buffs, so they are always
 * associated: voicing a skill does not need its cooldown on the HUD.
 */
export const skillAdapter: VoiceSubjectAdapter<SkillSubject> = {
  kind: "skill",
  runtime: "backend",
  overview: {
    group: "skill",
    titleKey: "skillMonitor.tabs.skillCd",
    navigateKey: "voice.bindings.navigate.skill",
    route: "/main/skill-monitor?tab=skill-cd",
  },
  ruleKey: (subject, eventKind) =>
    `voice:skill:${subject.skillId}:${eventKind}`,
  label: (view, subject) => skillLabel(view, subject.skillId),
  events: (view, subject) => {
    return skillEventSpecs((event, s, language) =>
      skillAutoText(
        skillLabel(view, subject.skillId, localeForVoiceLanguage(language)),
        event,
        s,
        language,
      ),
    );
  },
  readyWithoutPhrase: () => false,
  enumerate: (view) =>
    skillConfigIds(view.skillProfile?.skillVoiceConfigs).map((skillId) => ({
      kind: "skill",
      skillId,
    })),
  read: (view, subject, eventKind) => {
    if (!isSkillEventKind(eventKind)) return undefined;
    const configs = ensureSkillVoiceConfigs(
      view.skillProfile?.skillVoiceConfigs,
    );
    return configs[String(subject.skillId)]?.[eventKind];
  },
  write: (writer, subject, eventKind, next) => {
    if (!isSkillEventKind(eventKind)) return;
    writer.updateSkillProfile((profile) => ({
      ...profile,
      skillVoiceConfigs: writeSkillConfig(
        profile.skillVoiceConfigs,
        subject.skillId,
        eventKind,
        next,
      ),
    }));
  },
  trigger: (subject, eventKind, secondsBefore) => {
    const voiceSubject: VoiceSubject = {
      kind: "skill",
      skillId: subject.skillId,
    };
    switch (eventKind) {
      case "cast":
        return { subject: voiceSubject, event: { kind: "started" } };
      case "ready":
        return { subject: voiceSubject, event: { kind: "ended" } };
      case "readyIn":
        return {
          subject: voiceSubject,
          event: { kind: "expiringIn", secondsBefore },
        };
      default:
        return null;
    }
  },
};
