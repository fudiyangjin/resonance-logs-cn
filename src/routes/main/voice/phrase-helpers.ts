/** @file Small shared pieces of the phrase library tab. */
import { open } from "@tauri-apps/plugin-dialog";
import type {
  VoiceAssetMeta,
  VoiceLanguage,
  VoicePhraseMeta,
} from "$lib/bindings";
import { t, type MessageKey } from "$lib/i18n/index.svelte";

export const VOICE_LANGUAGES: { value: VoiceLanguage; labelKey: MessageKey }[] =
  [
    { value: "zhCn", labelKey: "voice.language.zhCN" },
    { value: "enUs", labelKey: "voice.language.enUS" },
    { value: "jaJp", labelKey: "voice.language.jaJP" },
  ];

export function languageLabel(language: VoiceLanguage): string {
  return t(
    VOICE_LANGUAGES.find((item) => item.value === language)?.labelKey ??
      "voice.language.zhCN",
  );
}

export type PhraseStatus = "ready" | "stale" | "pending" | "imported";

export function phraseStatus(asset: VoiceAssetMeta | null): PhraseStatus {
  if (!asset) return "pending";
  if (asset.source.kind === "imported") return "imported";
  return asset.stale ? "stale" : "ready";
}

/** Imported clips have no text to synthesize, so they are never generated. */
export function isGeneratable(status: PhraseStatus): boolean {
  return status !== "imported";
}

export async function pickAudioFile(): Promise<string | null> {
  const selected = await open({
    title: t("voice.phrases.import.pickTitle"),
    multiple: false,
    filters: [
      { name: "Audio", extensions: ["wav", "mp3", "flac", "ogg", "m4a"] },
    ],
  });
  return typeof selected === "string" ? selected : null;
}

/** What a phrase says, for its list title; a clip without text shows its name. */
export function phraseTitle(phrase: VoicePhraseMeta): string {
  return phrase.text.trim() || phrase.name;
}
