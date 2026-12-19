<script lang="ts">
  /**
   * @file The digits every countdown speaks: the recordings bundled with the
   * app, or the same ten digits generated with the user's own voice. Like an
   * alert's line, the bundled set is always one click away; unlike a
   * binding, the set is shared by every countdown, so it is chosen here and
   * not on the events that count down.
   */
  import PlayIcon from "virtual:icons/lucide/play";
  import { commands } from "$lib/bindings";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import { SETTINGS, type CountdownVoiceSetting } from "$lib/settings-store";
  import {
    bindingGenerationSource,
    generationBlocked,
  } from "$lib/stores/voice-store.svelte";
  import {
    countdownDigitBinding,
    countdownPhrases,
  } from "$lib/voice/countdown";
  import { voiceLanguageForLocale } from "$lib/voice/phrase-key";
  import {
    currentPhraseIndex,
    upsertManagedPhrase,
  } from "$lib/voice/sync.svelte";
  import {
    describeOutcome,
    generateTargets,
  } from "$lib/voice/voice-actions.svelte";
  import {
    cloudNoticeKey,
    isCloudGeneration,
  } from "$lib/voice/generation-source";
  import VoiceSourceSelect from "./voice-source-select.svelte";

  /** Digits the preview counts, one per second like a real countdown. */
  const PREVIEW_DIGITS = [3, 2, 1];

  const voice = $derived<CountdownVoiceSetting>(
    SETTINGS.voice.state.countdownVoice ?? { source: "auto" },
  );
  const binding = $derived(countdownDigitBinding(voice));
  const source = $derived(bindingGenerationSource(binding));
  const language = $derived(voiceLanguageForLocale(getLocale()));
  const bundledPhrases = $derived(countdownPhrases(undefined, language));
  const ownPhrases = $derived(
    voice.source === "custom" ? countdownPhrases(voice, language) : [],
  );
  const ownReadyCount = $derived(
    ownPhrases.filter((phrase) => currentPhraseIndex()[phrase.name]?.hasAudio)
      .length,
  );

  let busy = $state(false);
  let feedback = $state<string | null>(null);

  function setVoice(next: CountdownVoiceSetting) {
    feedback = null;
    SETTINGS.voice.state.countdownVoice = next;
  }

  async function generate() {
    if (generationBlocked(source)) return;
    busy = true;
    feedback = null;
    try {
      const outcome = await generateTargets([{ binding, phrases: ownPhrases }]);
      if (outcome.failed > 0 || outcome.error !== null) {
        feedback = describeOutcome(outcome);
      }
    } finally {
      busy = false;
    }
  }

  /** Counts "3, 2, 1" with what a countdown would play right now: the
   * user's digit when it has audio, else the bundled one. */
  async function tryPlay() {
    busy = true;
    try {
      for (const [position, digit] of PREVIEW_DIGITS.entries()) {
        const own = ownPhrases[digit - 1];
        const target =
          own && currentPhraseIndex()[own.name]?.hasAudio
            ? own
            : bundledPhrases[digit - 1];
        if (!target) continue;
        const phraseId = await upsertManagedPhrase(
          target.name,
          target.text,
          target.language,
        );
        if (phraseId) await commands.voiceTestTrigger(phraseId);
        if (position < PREVIEW_DIGITS.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    } finally {
      busy = false;
    }
  }
</script>

<div class="border-border/50 bg-muted/10 space-y-2 rounded border p-2.5">
  <div class="flex flex-wrap items-center gap-2">
    <label class="flex items-center gap-2 text-xs font-medium">
      {t("voice.countdown.source")}
      <select
        class="px-1.5 py-1 text-xs"
        value={voice.source}
        onchange={(ev) =>
          setVoice(
            ev.currentTarget.value === "custom"
              ? { source: "custom" }
              : { source: "auto" },
          )}
      >
        <option value="auto">{t("voice.binding.source.preset")}</option>
        <option value="custom">{t("voice.countdown.source.custom")}</option>
      </select>
    </label>

    <button
      type="button"
      class="border-border/60 hover:bg-muted/40 ml-auto flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50"
      disabled={busy}
      onclick={tryPlay}
    >
      <PlayIcon class="h-3 w-3" />
      {t("voice.binding.tryPlay")}
    </button>
  </div>

  {#if voice.source === "custom"}
    <div class="flex flex-wrap items-center gap-2">
      <VoiceSourceSelect
        value={voice.generationSource}
        onchange={(generationSource) =>
          setVoice({ source: "custom", generationSource })}
      />
      <button
        type="button"
        class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50"
        disabled={generationBlocked(source) || busy}
        onclick={generate}>{t("voice.binding.generate")}</button
      >
      {#if isCloudGeneration(source)}
        <span class="text-muted-foreground text-xs"
          >{t(cloudNoticeKey(source.providerId))}</span
        >
      {/if}
      <span class="text-muted-foreground text-xs">
        {t("voice.countdown.generated", {
          count: ownReadyCount,
          total: ownPhrases.length,
        })}
      </span>
    </div>
    {#if feedback}
      <p class="text-destructive text-xs break-all">{feedback}</p>
    {/if}
    <p class="text-muted-foreground text-[11px]">
      {t("voice.countdown.customHint")}
    </p>
  {:else}
    <p class="text-muted-foreground text-[11px]">
      {t("voice.countdown.presetHint")}
    </p>
  {/if}
</div>
