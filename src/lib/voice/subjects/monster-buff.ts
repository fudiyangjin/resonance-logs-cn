import type { VoiceLanguage } from "$lib/bindings";
import { ensureBuffVoiceConfigs } from "$lib/settings-store";
import { resolveMonsterBuffSourceScope } from "../association";
import { localeForVoiceLanguage } from "../voice-language";
import { spokenText } from "./spoken-text";
import type {
  VoiceBindingSubject,
  VoiceSubjectAdapter,
} from "../subject-types";
import {
  buffAutoText,
  buffConfigIds,
  buffEventSpecs,
  buffLabel,
  buffTrigger,
  isBuffEventKind,
  writeBuffConfig,
  type BuffEventKind,
} from "./buff";

export { resolveMonsterBuffSourceScope } from "../association";

export function monsterBuffAutoText(
  name: string,
  event: BuffEventKind,
  secondsBefore = 5,
  language?: VoiceLanguage,
): string {
  return buffAutoText(
    spokenText(language, "voice.auto.target", name),
    event,
    secondsBefore,
    language,
  );
}

type MonsterBuffSubject = Extract<VoiceBindingSubject, { kind: "monsterBuff" }>;

export const monsterBuffAdapter: VoiceSubjectAdapter<MonsterBuffSubject> = {
  kind: "monsterBuff",
  runtime: "backend",
  overview: {
    group: "monsterBuff",
    titleKey: "monsterMonitor.buff.title",
    navigateKey: "voice.bindings.navigate.monsterBuff",
    route: "/main/monster-monitor?tab=buffSettings",
  },
  ruleKey: (subject, eventKind) =>
    `voice:monsterBuff:${subject.sourceScope}:${subject.buffId}:${eventKind}`,
  label: (view, subject) => buffLabel(view, subject.buffId),
  events: (view, subject) => {
    return buffEventSpecs((event, s, language) =>
      monsterBuffAutoText(
        buffLabel(view, subject.buffId, localeForVoiceLanguage(language)),
        event,
        s,
        language,
      ),
    );
  },
  readyWithoutPhrase: () => false,
  enumerate: (view) =>
    buffConfigIds(view.monster.monsterBuffVoiceConfigs).flatMap((buffId) => {
      const sourceScope = resolveMonsterBuffSourceScope(view.monster, buffId);
      return sourceScope
        ? [{ kind: "monsterBuff" as const, buffId, sourceScope }]
        : [];
    }),
  read: (view, subject, eventKind) => {
    if (!isBuffEventKind(eventKind)) return undefined;
    const configs = ensureBuffVoiceConfigs(
      view.monster.monsterBuffVoiceConfigs,
    );
    return configs[String(subject.buffId)]?.[eventKind];
  },
  write: (writer, subject, eventKind, next) => {
    if (!isBuffEventKind(eventKind)) return;
    writer.patchMonster((current) => ({
      monsterBuffVoiceConfigs: writeBuffConfig(
        current.monsterBuffVoiceConfigs,
        subject.buffId,
        eventKind,
        next,
      ),
    }));
  },
  trigger: (subject, eventKind, secondsBefore) =>
    buffTrigger(
      {
        kind: "monsterBuff",
        buffId: subject.buffId,
        sourceScope: subject.sourceScope,
      },
      eventKind,
      secondsBefore,
    ),
};
