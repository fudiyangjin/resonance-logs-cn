/** @file Small shared pieces of the phrase library tab. */
import { open } from "@tauri-apps/plugin-dialog";
import type { VoiceAssetMeta, VoicePhraseMeta } from "$lib/bindings";
import { t } from "$lib/i18n/index.svelte";

export type PhraseStatus =
  | "ready"
  | "stale"
  | "pending"
  | "imported"
  | "bundled";

export function phraseStatus(asset: VoiceAssetMeta | null): PhraseStatus {
  if (!asset) return "pending";
  if (asset.source.kind === "bundledPrompt") return "bundled";
  if (asset.source.kind === "imported") return "imported";
  return asset.stale ? "stale" : "ready";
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
