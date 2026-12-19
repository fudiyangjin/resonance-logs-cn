<script lang="ts">
  /** @file Adds a phrase to the library: typed text to generate, or an imported clip. */
  import FileAudioIcon from "virtual:icons/lucide/file-audio";
  import PlusIcon from "virtual:icons/lucide/plus";
  import { commands, type VoiceLanguage } from "$lib/bindings";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import {
    runVoiceOperation,
    VOICE,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import { voiceLanguageForLocale } from "$lib/voice/phrase-key";
  import { VOICE_LANGUAGES } from "$lib/voice/voice-actions.svelte";
  import { pickAudioFile } from "./phrase-helpers";

  interface Props {
    onfeedback: (feedback: {
      error?: string | null;
      message?: string | null;
    }) => void;
  }

  let { onfeedback }: Props = $props();

  let name = $state("");
  let text = $state("");
  let selected = $state<VoiceLanguage | null>(null);
  const language = $derived(
    selected ??
      SETTINGS.voice.state.defaultLanguage ??
      voiceLanguageForLocale(getLocale()),
  );
  let busy = $state(false);
  const operationActive = $derived(VOICE.operation.kind !== "idle");

  async function create() {
    if (!name.trim() || !text.trim() || busy) return;
    busy = true;
    onfeedback({ error: null, message: null });
    try {
      const res = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
        commands.voiceCreatePhrase(name.trim(), text.trim(), language),
      );
      if (res.status === "error")
        onfeedback({ error: voiceErrorMessage(res.error) });
      else {
        name = "";
        text = "";
      }
    } finally {
      busy = false;
    }
  }

  async function importAudio() {
    if (busy || operationActive) return;
    const trimmed = name.trim();
    if (!trimmed) {
      onfeedback({ error: t("voice.phrases.import.nameRequired") });
      return;
    }
    const sourcePath = await pickAudioFile();
    if (!sourcePath) return;
    busy = true;
    onfeedback({ error: null, message: null });
    try {
      const knownIds = new Set(
        (VOICE.status?.catalog.phrases ?? []).map((phrase) => phrase.id),
      );
      const res = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
        commands.voiceImportPhraseAudio(
          { kind: "newPhrase", name: trimmed, language },
          sourcePath,
        ),
      );
      if (res.status === "error") {
        onfeedback({ error: voiceErrorMessage(res.error) });
        return;
      }
      name = "";
      // The same clip was imported before: the backend renamed that phrase.
      if (knownIds.has(res.data.id)) {
        onfeedback({ message: t("voice.phrases.import.renamedExisting") });
      }
    } finally {
      busy = false;
    }
  }
</script>

<div class="grid gap-2 md:grid-cols-[160px_minmax(0,1fr)_120px_auto_auto]">
  <input
    class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground rounded border px-3 py-2 text-sm"
    placeholder={t("voice.phrases.namePlaceholder")}
    aria-label={t("voice.phrases.namePlaceholder")}
    bind:value={name}
  />
  <input
    class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground rounded border px-3 py-2 text-sm"
    placeholder={t("voice.phrases.textPlaceholder")}
    aria-label={t("voice.phrases.textPlaceholder")}
    bind:value={text}
  />
  <select
    class="px-3 py-2 text-sm"
    aria-label={t("voice.phrases.language")}
    value={language}
    onchange={(ev) => (selected = ev.currentTarget.value as VoiceLanguage)}
  >
    {#each VOICE_LANGUAGES as lang (lang.value)}
      <option value={lang.value}>{t(lang.labelKey)}</option>
    {/each}
  </select>
  <button
    type="button"
    class="bg-primary text-primary-foreground hover:bg-primary/90 flex items-center justify-center gap-1.5 rounded px-3 py-2 text-sm font-medium disabled:opacity-50"
    disabled={operationActive || busy || !name.trim() || !text.trim()}
    onclick={create}
  >
    <PlusIcon class="h-4 w-4" />
    {t("voice.phrases.add")}
  </button>
  <button
    type="button"
    class="border-border/60 hover:bg-muted/40 flex items-center justify-center gap-1.5 rounded border px-3 py-2 text-sm font-medium disabled:opacity-50"
    disabled={operationActive || busy}
    title={t("voice.phrases.import.newHint")}
    onclick={importAudio}
  >
    <FileAudioIcon class="h-4 w-4" />
    {t("voice.phrases.import.newButton")}
  </button>
</div>
