import type { VoiceLanguage } from "$lib/bindings";
import { lookupDbmDefaultName } from "$lib/config/dbm-table";
import { APP_LOCALES } from "$lib/i18n/locales";
import {
  ensureDbmVoiceConfigs,
  type DbmVoiceConfig,
  type DbmVoiceConfigMap,
} from "$lib/settings-store";
import { dbmEntryIds } from "../association";
import {
  mergeVoiceConfigPatch,
  type VoiceBindingEventKind,
  type VoiceBindingSubject,
  type VoiceBindingView,
  type VoiceSubjectAdapter,
} from "../subject-types";
import { localeForVoiceLanguage, spokenSeconds } from "../voice-language";
import { spokenText } from "./spoken-text";

export type DbmEventKind = "onCast" | "expiring";

function isDbmEventKind(kind: VoiceBindingEventKind): kind is DbmEventKind {
  return kind === "onCast" || kind === "expiring";
}

// DBM stores the default name in the alias list when the watch is added.
export function customDbmAlias(
  view: VoiceBindingView,
  baseSkillId: number,
): string | undefined {
  const alias = view.monster.dbmAliases?.[String(baseSkillId)]?.trim();
  if (
    !alias ||
    APP_LOCALES.some(
      (locale) => alias === lookupDbmDefaultName(baseSkillId, locale)?.trim(),
    )
  )
    return undefined;
  return alias;
}

export function dbmLabel(
  view: VoiceBindingView,
  baseSkillId: number,
  locale = view.locale,
): string {
  return (
    customDbmAlias(view, baseSkillId) ||
    lookupDbmDefaultName(baseSkillId, locale)?.trim() ||
    view.monster.dbmAliases?.[String(baseSkillId)]?.trim() ||
    `#${baseSkillId}`
  );
}

export function dbmAutoText(
  name: string,
  event: DbmEventKind,
  secondsBefore = 5,
  language?: VoiceLanguage,
): string {
  return event === "onCast"
    ? name
    : spokenText(
        language,
        "voice.auto.expiring",
        name,
        spokenSeconds(secondsBefore, language),
      );
}

function writeDbmConfig(
  configs: DbmVoiceConfigMap | null | undefined,
  baseSkillId: number,
  eventKind: DbmEventKind,
  next: DbmVoiceConfig[DbmEventKind],
): DbmVoiceConfigMap {
  return mergeVoiceConfigPatch(ensureDbmVoiceConfigs(configs), {
    [String(baseSkillId)]: { [eventKind]: next },
  });
}

type DbmSubject = Extract<VoiceBindingSubject, { kind: "dbm" }>;

export const dbmAdapter: VoiceSubjectAdapter<DbmSubject> = {
  kind: "dbm",
  runtime: "backend",
  overview: {
    group: "dbm",
    titleKey: "monsterMonitor.bossDbm.title",
    navigateKey: "voice.bindings.navigate.dbm",
    route: "/main/monster-monitor?tab=bossDbm",
  },
  ruleKey: (subject, eventKind) =>
    `voice:dbm:${subject.baseSkillId}:${eventKind}`,
  label: (view, subject) => dbmLabel(view, subject.baseSkillId),
  events: (view, subject) => {
    const name = (language?: VoiceLanguage) =>
      dbmLabel(view, subject.baseSkillId, localeForVoiceLanguage(language));
    return [
      {
        eventKind: "onCast",
        labelKey: "voice.binding.event.onCast",
        expiring: false,
        supportsTier: false,
        autoText: (_, _config, language) => name(language),
      },
      {
        eventKind: "expiring",
        labelKey: "voice.binding.event.expiring",
        expiring: true,
        supportsTier: false,
        autoText: (s, _config, language) =>
          dbmAutoText(name(language), "expiring", s, language),
      },
    ];
  },
  readyWithoutPhrase: () => false,
  // The DBM list is the alias list: a binding lives as long as its entry.
  enumerate: (view) => {
    const entries = dbmEntryIds(view.monster);
    return Object.keys(ensureDbmVoiceConfigs(view.monster.dbmVoiceConfigs))
      .map(Number)
      .filter((id) => Number.isInteger(id) && entries.has(id))
      .map((baseSkillId) => ({ kind: "dbm", baseSkillId }));
  },
  read: (view, subject, eventKind) => {
    if (!isDbmEventKind(eventKind)) return undefined;
    const configs = ensureDbmVoiceConfigs(view.monster.dbmVoiceConfigs);
    return configs[String(subject.baseSkillId)]?.[eventKind];
  },
  write: (writer, subject, eventKind, next) => {
    if (!isDbmEventKind(eventKind)) return;
    writer.patchMonster((current) => ({
      dbmVoiceConfigs: writeDbmConfig(
        current.dbmVoiceConfigs,
        subject.baseSkillId,
        eventKind,
        next,
      ),
    }));
  },
  trigger: (subject, eventKind, secondsBefore) => {
    const voiceSubject = {
      kind: "bossDbm" as const,
      baseSkillId: subject.baseSkillId,
    };
    switch (eventKind) {
      case "onCast":
        return { subject: voiceSubject, event: { kind: "started" } };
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
