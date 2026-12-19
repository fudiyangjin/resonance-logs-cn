/** Custom countdown digits have one set per voice and language. Bundled
 * recordings are resolved directly from the Rust manifest during playback. */
import type { VoiceLanguage } from "$lib/bindings";
import type {
  CountdownVoiceSetting,
  VoicePhraseBinding,
} from "$lib/settings-store";
import type { PhraseIndex, PhraseRequest } from "./compile";
import type { VoiceEventConfigAny } from "./subject-types";
import { bindingPhrases, type BindingPhrase } from "./phrase-key";

/**
 * Spoken text of countdown digits 1-10, per language. Must match the
 * bundled prompts in `src-tauri/voice-prompts/prompts.json` so the bundled
 * recording binds to the phrase.
 */
const COUNTDOWN_DIGIT_TEXT: Record<VoiceLanguage, readonly string[]> = {
  zhCn: ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"],
  enUs: [
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
  ],
  jaJp: [
    "いち",
    "に",
    "さん",
    "よん",
    "ご",
    "ろく",
    "なな",
    "はち",
    "きゅう",
    "じゅう",
  ],
};

/**
 * `voice` as the phrase binding of one digit: what names its phrase and
 * picks the voice it is generated with.
 */
export function countdownDigitBinding(
  voice: CountdownVoiceSetting | undefined,
  text = "",
): VoicePhraseBinding {
  return voice?.source === "custom"
    ? { source: "custom", text, generationSource: voice.generationSource }
    : { source: "auto" };
}

/**
 * The ten digit phrases of `voice`, digit 1 first: the bundled recordings
 * for `auto` (or no setting), the user's own takes for `custom`.
 */
export function countdownPhrases(
  voice: CountdownVoiceSetting | undefined,
  language: VoiceLanguage,
): BindingPhrase[] {
  return COUNTDOWN_DIGIT_TEXT[language].flatMap((text, index) =>
    bindingPhrases({
      // Pinned names already include the language in their source hash.
      ruleKey:
        `voice:countdown:${index + 1}` +
        (voice?.source === "custom" &&
        !voice.generationSource &&
        language !== "zhCn"
          ? `:${language}`
          : ""),
      phrase: countdownDigitBinding(voice, text),
      autoText: text,
      language,
      supportsTier: false,
      fixedName: true,
    }),
  );
}

export function countdownPhraseRequests(
  languages: readonly VoiceLanguage[],
  voice?: CountdownVoiceSetting,
): PhraseRequest[] {
  return voice?.source === "custom"
    ? languages.flatMap((language) => countdownPhrases(voice, language))
    : [];
}

export function usesCountdown(config: VoiceEventConfigAny): boolean {
  return "secondsBefore" in config
    ? config.countdown === true
    : config.castCountdown === true;
}

/**
 * The phrase ids the backend counts with instead of the bundled digits
 * (`VoiceRuntimeSnapshot.countdownPhraseIdsByLanguage`): digit `n` at index `n - 1`,
 * `""` selects the same-language manifest recording. A user may have
 * replaced individual preset numbers with recordings in an older version.
 */
export function countdownPhraseIds(
  voice: CountdownVoiceSetting | undefined,
  language: VoiceLanguage,
  index: PhraseIndex,
): string[] {
  if (voice?.source !== "custom") {
    const ids = COUNTDOWN_DIGIT_TEXT[language].map((_, i) => {
      const name = `auto:voice:countdown:${i + 1}`;
      const main = index[name];
      const item =
        main?.language === language ? main : index[`${name}:${language}`];
      return item?.imported && item.hasAudio && item.language === language
        ? item.phraseId
        : "";
    });
    return ids.some(Boolean) ? ids : [];
  }
  const ids = countdownPhrases(voice, language).map((phrase) => {
    const known = index[phrase.name];
    return known?.hasAudio &&
      known.language === language &&
      known.text === phrase.text
      ? known.phraseId
      : "";
  });
  return ids.some(Boolean) ? ids : [];
}
