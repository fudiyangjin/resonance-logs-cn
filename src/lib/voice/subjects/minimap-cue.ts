import { translateForLocale } from "$lib/i18n/index.svelte";
import { ensureMechanicVoiceConfigs } from "$lib/settings-store";
import { localeForVoiceLanguage } from "../voice-language";
import type {
  VoiceBindingSubject,
  VoiceSubjectAdapter,
} from "../subject-types";

type MinimapCueSubject = Extract<VoiceBindingSubject, { kind: "minimapCue" }>;

export function minimapCueRuleKey(cueId: string): string {
  return `voice:minimapCue:${cueId}`;
}

/**
 * The HUD decides when to fire. The main window supplies the resolved
 * phrase for each cue in the runtime snapshot.
 */
export const minimapCueAdapter: VoiceSubjectAdapter<MinimapCueSubject> = {
  kind: "minimapCue",
  runtime: "frontend",
  overview: {
    group: "minimap",
    titleKey: "minimap.settings.voiceCues.title",
    navigateKey: "voice.bindings.navigate.minimap",
    route: "/main/minimap",
  },
  ruleKey: (subject) => minimapCueRuleKey(subject.cueId),
  label: (view, subject) => {
    const cue = view.minimapCues.find(
      (candidate) => candidate.id === subject.cueId,
    );
    return cue ? view.t(cue.labelKey) : subject.cueId;
  },
  events: (view, subject) => {
    const cue = view.minimapCues.find(
      (candidate) => candidate.id === subject.cueId,
    );
    return [
      {
        eventKind: "onCast",
        labelKey: "voice.binding.event.onCast",
        expiring: false,
        supportsTier: false,
        autoText: (_, _config, language = view.defaultLanguage) =>
          cue
            ? translateForLocale(
                localeForVoiceLanguage(language),
                cue.autoTextKey ?? cue.labelKey,
              )
            : "",
      },
    ];
  },
  readyWithoutPhrase: () => false,
  // Every registered cue is a subject: the overview lists cues in scene
  // order, configured or not (only enabled ones end up shown).
  enumerate: (view) =>
    view.minimapCues.map((cue) => ({ kind: "minimapCue", cueId: cue.id })),
  read: (view, subject, eventKind) =>
    eventKind === "onCast"
      ? ensureMechanicVoiceConfigs(view.mechanicVoiceConfigs)[subject.cueId]
      : undefined,
  write: (writer, subject, eventKind, next) => {
    if (eventKind !== "onCast") return;
    writer.updateMechanicVoiceConfigs((current) => ({
      ...ensureMechanicVoiceConfigs(current),
      [subject.cueId]: next,
    }));
  },
  trigger: () => null,
};
