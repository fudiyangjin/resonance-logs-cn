import { resolveFantasyDisplayName } from "$lib/fantasy-icons";
import { ensureTeammateFantasyVoiceConfigs } from "$lib/settings-store";
import {
  mergeVoiceConfigPatch,
  type MonsterVoiceSlice,
  type VoiceBindingSubject,
  type VoiceBindingView,
  type VoiceSubjectAdapter,
} from "../subject-types";
import { localeForVoiceLanguage } from "../voice-language";
import { spokenText } from "./spoken-text";

type TeammateFantasySubject = Extract<
  VoiceBindingSubject,
  { kind: "teammateFantasy" }
>;

/** A fantasy as the teammate fantasy panel names it: alias, else its name. */
export function teammateFantasyLabel(
  view: VoiceBindingView,
  skillId: number,
  locale = view.locale,
): string {
  return (
    view.monster.fantasyAliases?.[String(skillId)]?.trim() ||
    resolveFantasyDisplayName(skillId, locale)
  );
}

/** Fantasy skill ids that carry a teammate-cast binding. */
export function teammateFantasyConfigIds(
  monster: Pick<MonsterVoiceSlice, "teammateFantasyVoiceConfigs">,
): number[] {
  return Object.keys(
    ensureTeammateFantasyVoiceConfigs(monster.teammateFantasyVoiceConfigs),
  )
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0);
}

/**
 * A teammate cast this fantasy. The bindings form their own list, like local
 * buffs, so they are always associated: neither the fantasy panel's
 * whitelist nor whether the panel shows plays a part. The cast carries the
 * caster's remodel stage, so the event takes per-tier phrases.
 */
export const teammateFantasyAdapter: VoiceSubjectAdapter<TeammateFantasySubject> =
  {
    kind: "teammateFantasy",
    runtime: "backend",
    overview: {
      group: "teammateFantasy",
      titleKey: "monsterMonitor.fantasy.voice.group",
      navigateKey: "voice.bindings.navigate.teammateFantasy",
      route: "/main/monster-monitor?tab=fantasy",
    },
    ruleKey: (subject, eventKind) =>
      `voice:teammateFantasy:${subject.skillId}:${eventKind}`,
    label: (view, subject) => teammateFantasyLabel(view, subject.skillId),
    events: (view, subject) => {
      return [
        {
          eventKind: "cast",
          labelKey: "voice.binding.event.cast",
          expiring: false,
          supportsTier: true,
          autoText: (_, _config, language) =>
            spokenText(
              language,
              "voice.auto.teammateFantasy.cast",
              teammateFantasyLabel(
                view,
                subject.skillId,
                localeForVoiceLanguage(language),
              ),
            ),
        },
      ];
    },
    readyWithoutPhrase: () => false,
    enumerate: (view) =>
      teammateFantasyConfigIds(view.monster).map((skillId) => ({
        kind: "teammateFantasy",
        skillId,
      })),
    read: (view, subject, eventKind) =>
      eventKind === "cast"
        ? ensureTeammateFantasyVoiceConfigs(
            view.monster.teammateFantasyVoiceConfigs,
          )[String(subject.skillId)]?.cast
        : undefined,
    write: (writer, subject, eventKind, next) => {
      if (eventKind !== "cast") return;
      writer.patchMonster((current) => ({
        teammateFantasyVoiceConfigs: mergeVoiceConfigPatch(
          ensureTeammateFantasyVoiceConfigs(
            current.teammateFantasyVoiceConfigs,
          ),
          { [String(subject.skillId)]: { cast: next } },
        ),
      }));
    },
    trigger: (subject, eventKind) =>
      eventKind === "cast"
        ? {
            subject: { kind: "teammateFantasy", skillId: subject.skillId },
            event: { kind: "started" },
          }
        : null,
  };
