/**
 * @file The voice lines a share speaks, for its details page: every enabled
 * binding of the share's items, collected the way the voice overview reads
 * the settings, so a player can hear each line before importing. Pure.
 */
import type { MessageKey } from "$lib/i18n/index.svelte";
import { collectBindings } from "$lib/voice/compile";
import type { BindingPhraseInput } from "$lib/voice/phrase-key";
import { adapterFor } from "$lib/voice/registry";
import type { VoiceBindingView } from "$lib/voice/subject-types";
import type { ProfileSet } from "./types";

export type ShareVoiceLine = {
  id: string;
  subjectLabel: string;
  eventLabelKey: MessageKey;
  /** What it says: the custom text or the automatic one ("" for a picked phrase). */
  text: string;
  /** For `previewPhraseBinding`, which speaks it with this install's voice. */
  input: BindingPhraseInput;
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
    buffAliases: { ...base.buffAliases, ...set.globals.skillBuffAliases },
  };
}

export function shareVoiceLines(
  set: ProfileSet,
  base: VoiceBindingView,
): ShareVoiceLine[] {
  return collectBindings(voiceViewOfSet(set, base)).map((binding) => ({
    id: binding.ruleKey,
    subjectLabel: binding.subjectLabel,
    eventLabelKey: `voice.binding.event.${binding.eventKind}` as MessageKey,
    text:
      binding.phrase.source === "custom"
        ? binding.phrase.text
        : binding.phrase.source === "auto"
          ? binding.autoText
          : "",
    input: {
      ruleKey: binding.ruleKey,
      phrase: binding.phrase,
      autoText: binding.autoText,
      language: binding.language,
      supportsTier: binding.tiered,
      fixedName: adapterFor(binding.subject).fixedPhraseName === true,
    },
  }));
}
