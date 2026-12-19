import type { VoiceLanguage } from "$lib/bindings";
import { translateForLocale, type MessageKey } from "$lib/i18n/index.svelte";
import { localeForVoiceLanguage } from "../voice-language";

/** Render the event directly in its spoken language, independent of the UI. */
export function spokenText(
  language: VoiceLanguage = "zhCn",
  key: Extract<MessageKey, `voice.auto.${string}`>,
  name: string,
  amount?: string,
): string {
  return translateForLocale(localeForVoiceLanguage(language), key, {
    name,
    amount,
  });
}
