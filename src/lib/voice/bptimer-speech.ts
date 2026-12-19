import type { VoicePhraseMeta } from "$lib/bindings";
import type { AppLocale } from "$lib/i18n/locales";
import { parseManagedPhraseName } from "./phrase-key";

const languages = { zhCn: "zh", jaJp: "ja", enUs: "en" } as const;

/** The catalog already contains the final words. Rust reads them by phrase id. */
export function bptimerSpeech(
  phrase: Pick<VoicePhraseMeta, "name" | "text" | "language">,
  legacyUiLocale?: AppLocale,
) {
  // Kept for callers of the old signature. The phrase owns its language.
  void legacyUiLocale;
  const managed = parseManagedPhraseName(phrase.name);
  const short =
    managed?.source === "auto" &&
    /^voice:(?:buff|monsterBuff|monsterSkill|rosterSkill|skill|teammateFantasy|dbm):/.test(
      managed.ruleKey,
    ) &&
    Array.from(phrase.text).length <= 32 &&
    !/[。！？!?]/.test(phrase.text);
  return {
    language: languages[phrase.language],
    spokenText: null,
    mode: short ? ("short" as const) : ("auto" as const),
  };
}
