/**
 * @file The voice lines a share speaks, for its details page: every enabled
 * binding of the share's items, collected the way the voice overview reads
 * the settings, so the displayed text matches the imported configuration.
 */
import type { MessageKey } from "$lib/i18n/index.svelte";
import { collectBindings } from "$lib/voice/compile";
import type { VoiceLanguage } from "$lib/bindings";
import type { VoicePhraseBinding } from "$lib/settings-store";
import type { BindingPhrase } from "$lib/voice/phrase-key";
import { CLIP_PREFIX } from "./voice";
import type { VoiceBindingView } from "$lib/voice/subject-types";
import type { ProfileSet, ShareAsset } from "./types";

export type ShareVoiceLine = {
  id: string;
  subjectLabel: string;
  eventLabelKey: MessageKey;
  text: string;
  language: VoiceLanguage | null;
};

/**
 * `base` (labels, locale, aliases) with the share's monitoring in place of the
 * current loadout's. Minimap and game-alert bindings are global settings, not
 * part of a share.
 */
export function voiceViewOfSet(
  set: ProfileSet,
  base: VoiceBindingView,
): VoiceBindingView {
  return {
    ...base,
    skillProfile: set.skill,
    monster: set.monster,
    mechanicVoiceConfigs: {},
    alertConfigs: {},
    minimapCues: [],
    buffAliases: { ...base.buffAliases, ...set.globals.buffAliases },
    buffComposites: set.globals.composites,
  };
}

export function shareVoiceLines(
  set: ProfileSet,
  base: VoiceBindingView,
  assets: readonly ShareAsset[] = [],
): ShareVoiceLine[] {
  const clips = new Map(assets.map((clip) => [CLIP_PREFIX + clip.id, clip]));
  return collectBindings(voiceViewOfSet(set, base)).flatMap((binding) => {
    const line = (
      source: VoicePhraseBinding,
      phrases: readonly BindingPhrase[],
      tiers?: string,
    ): ShareVoiceLine => {
      // Preview the last covered tier, just like a freshly generated row.
      const sample =
        source.source === "phrase"
          ? clips.get(source.phraseId)
          : phrases.at(-1);
      return {
        id: tiers ? binding.ruleKey + ":" + tiers : binding.ruleKey,
        subjectLabel: tiers
          ? binding.subjectLabel +
            " · " +
            base.t("voice.binding.tierRanges.tier", { tier: tiers })
          : binding.subjectLabel,
        eventLabelKey: `voice.binding.event.${binding.eventKind}`,
        text: sample?.text ?? "",
        language: sample?.language ?? null,
      };
    };
    return [
      line(binding.phrase, binding.plan.base),
      ...binding.plan.rows.map(({ range, phrases }) =>
        line(
          range.phrase,
          phrases,
          range.fromTier === range.toTier
            ? String(range.fromTier)
            : `${range.fromTier}–${range.toTier}`,
        ),
      ),
    ];
  });
}
