import type { VoiceLanguage } from "$lib/bindings";
import {
  ensureCounterVoiceConfigs,
  ensurePresetCounterVoiceConfigs,
  type CounterSlotVoiceConfig,
} from "$lib/settings-store";
import { findCounterRule } from "$lib/skill-mappings";
import {
  counterSlotLabel,
  counterSlotSupportsExpiry,
  counterSlotSupportsThreshold,
  findCounterVoiceRule,
  findCounterVoiceSlot,
  resolveCounterVoiceRules,
  type ResolvedCounterVoiceRule,
} from "$lib/voice-binding-counter";
import type { CounterEventKind } from "../association";
import {
  mergeVoiceConfigPatch,
  type SkillProfileVoiceSlice,
  type VoiceBindingEventKind,
  type VoiceBindingSubject,
  type VoiceEventSpec,
  type VoiceSubjectAdapter,
} from "../subject-types";
import { localeForVoiceLanguage, spokenSeconds } from "../voice-language";
import { spokenText } from "./spoken-text";

export type { CounterEventKind } from "../association";

function isCounterEventKind(
  kind: VoiceBindingEventKind,
): kind is CounterEventKind {
  return kind === "threshold" || kind === "expiring";
}

export function counterAutoText(
  label: string,
  event: CounterEventKind,
  secondsBefore = 5,
  language?: VoiceLanguage,
): string {
  return event === "threshold"
    ? spokenText(language, "voice.auto.threshold", label)
    : spokenText(
        language,
        "voice.auto.expiring",
        label,
        spokenSeconds(secondsBefore, language),
      );
}

type CounterSubject = Extract<VoiceBindingSubject, { kind: "counterSlot" }>;

function ruleFor(
  profile: SkillProfileVoiceSlice | null,
  ruleId: number,
): ResolvedCounterVoiceRule | undefined {
  // `resolveCounterVoiceRules` only reads the three voice-related fields.
  return findCounterVoiceRule(
    profile as Parameters<typeof findCounterVoiceRule>[0],
    ruleId,
  );
}

export const counterSlotAdapter: VoiceSubjectAdapter<CounterSubject> = {
  kind: "counterSlot",
  runtime: "backend",
  overview: {
    group: "counter",
    titleKey: "skillMonitor.customPanel.counter.title",
    navigateKey: "voice.bindings.navigate.counter",
    route: "/main/skill-monitor?tab=custom-panel",
  },
  ruleKey: (subject, eventKind) =>
    `voice:counter:${subject.ruleId}:${subject.slotId}:${eventKind}`,
  label: (view, subject) => {
    const rule = ruleFor(view.skillProfile, subject.ruleId);
    return rule ? counterSlotLabel(rule, subject.slotId) : `#${subject.slotId}`;
  },
  events: (view, subject) => {
    const rule = ruleFor(view.skillProfile, subject.ruleId);
    const slot = rule ? findCounterVoiceSlot(rule, subject.slotId) : undefined;
    if (!rule || !slot) return [];
    const label = (language?: VoiceLanguage) => {
      const preset =
        rule.origin === "preset"
          ? findCounterRule(rule.ruleId, localeForVoiceLanguage(language))
          : undefined;
      return counterSlotLabel(
        preset ? { ...rule, name: preset.name } : rule,
        subject.slotId,
      );
    };
    const events: VoiceEventSpec[] = [];
    if (counterSlotSupportsThreshold(slot)) {
      events.push({
        eventKind: "threshold",
        labelKey: "voice.binding.event.threshold",
        expiring: false,
        supportsTier: false,
        autoText: (_, _config, language) =>
          counterAutoText(label(language), "threshold", undefined, language),
      });
    }
    if (counterSlotSupportsExpiry(slot)) {
      events.push({
        eventKind: "expiring",
        labelKey: "voice.binding.event.expiring",
        expiring: true,
        supportsTier: false,
        autoText: (s, _config, language) =>
          counterAutoText(label(language), "expiring", s, language),
      });
    }
    return events;
  },
  readyWithoutPhrase: () => false,
  enumerate: (view) => {
    if (!view.skillProfile) return [];
    const subjects: CounterSubject[] = [];
    for (const rule of resolveCounterVoiceRules(
      view.skillProfile as Parameters<typeof resolveCounterVoiceRules>[0],
    )) {
      for (const slot of rule.effectSlots) {
        if (!rule.voice[String(slot.slotId)]) continue;
        subjects.push({
          kind: "counterSlot",
          ruleId: rule.ruleId,
          slotId: slot.slotId,
        });
      }
    }
    return subjects;
  },
  read: (view, subject, eventKind) => {
    if (!isCounterEventKind(eventKind)) return undefined;
    const rule = ruleFor(view.skillProfile, subject.ruleId);
    return rule?.voice[String(subject.slotId)]?.[eventKind];
  },
  write: (writer, subject, eventKind, next) => {
    if (!isCounterEventKind(eventKind)) return;
    writer.updateSkillProfile((profile) => {
      const resolvedRule = findCounterVoiceRule(profile, subject.ruleId);
      const slot = resolvedRule
        ? findCounterVoiceSlot(resolvedRule, subject.slotId)
        : undefined;
      const supported =
        slot &&
        (eventKind === "threshold"
          ? counterSlotSupportsThreshold(slot)
          : counterSlotSupportsExpiry(slot));
      if (!resolvedRule || !supported) return profile;

      const slotKey = String(subject.slotId);
      const nextConfigs = mergeVoiceConfigPatch(
        ensureCounterVoiceConfigs(resolvedRule.voice),
        { [slotKey]: { [eventKind]: next } as Partial<CounterSlotVoiceConfig> },
      );

      if (resolvedRule.origin === "user") {
        return {
          ...profile,
          userCounterRules: (profile.userCounterRules ?? []).map((rule) =>
            rule.ruleId === subject.ruleId
              ? { ...rule, voice: nextConfigs }
              : rule,
          ),
        };
      }
      return {
        ...profile,
        presetCounterVoiceConfigs: {
          ...ensurePresetCounterVoiceConfigs(profile.presetCounterVoiceConfigs),
          [String(subject.ruleId)]: nextConfigs,
        },
      };
    });
  },
  trigger: (subject, eventKind, secondsBefore) => {
    const voiceSubject = {
      kind: "counter" as const,
      ruleId: subject.ruleId,
      slotId: subject.slotId,
    };
    switch (eventKind) {
      case "threshold":
        return { subject: voiceSubject, event: { kind: "threshold" } };
      case "expiring":
        return {
          subject: voiceSubject,
          event: { kind: "expiringIn", secondsBefore },
        };
      default:
        return null;
    }
  },
};
