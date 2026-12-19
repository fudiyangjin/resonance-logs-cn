<script lang="ts">
  /** Every countdown using the same language shares one set of digits. */
  import PlayIcon from "virtual:icons/lucide/play";
  import { commands } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS, type CountdownVoiceSetting } from "$lib/settings-store";
  import {
    bindingGenerationSource,
    generationBlocked,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";
  import { exactPhrase } from "$lib/voice/phrase-index";
  import {
    countdownDigitBinding,
    countdownPhraseIds,
    countdownPhrases,
  } from "$lib/voice/countdown";
  import {
    currentCountdownLanguages,
    currentPhraseIndex,
  } from "$lib/voice/sync.svelte";
  import {
    currentDefaultVoice,
    currentVoiceLookup,
    describeOutcome,
    generateTargets,
    languageLabel,
  } from "$lib/voice/voice-actions.svelte";
  import { expectedVoice, voiceMismatch } from "$lib/voice/voice-identity";
  import {
    cloudNoticeKey,
    isCloudGeneration,
  } from "$lib/voice/generation-source";
  import VoiceSourceSelect from "./voice-source-select.svelte";

  const voice = $derived<CountdownVoiceSetting>(
    SETTINGS.voice.state.countdownVoice ?? { source: "auto" },
  );
  const binding = $derived(countdownDigitBinding(voice));
  const source = $derived(bindingGenerationSource(binding));
  const rows = $derived(
    currentCountdownLanguages().map((language) => {
      const phrases =
        voice.source === "custom" ? countdownPhrases(voice, language) : [];
      const expected = expectedVoice(binding, currentDefaultVoice(), language);
      const index = currentPhraseIndex();
      const lookup = currentVoiceLookup();
      const missing = phrases.filter((phrase) => {
        const item = exactPhrase(phrase, index);
        if (!item?.hasAudio) return true;
        const actual = lookup.activeVoiceOf(item.phraseId);
        return !actual || voiceMismatch(actual, expected);
      });
      return { language, phrases, missing, expected };
    }),
  );

  type DigitRow = (typeof rows)[number];
  let busy = $state(false);
  let feedback = $state<string | null>(null);

  function setVoice(next: CountdownVoiceSetting) {
    feedback = null;
    SETTINGS.voice.state.countdownVoice = next;
  }

  async function generate({ phrases, missing }: DigitRow) {
    if (generationBlocked(source) || busy) return;
    busy = true;
    feedback = null;
    try {
      const outcome = await generateTargets([
        { binding, phrases: missing.length ? missing : phrases },
      ]);
      if (outcome.failed || outcome.skipped || outcome.error)
        feedback = describeOutcome(outcome);
    } catch (error) {
      feedback = voiceErrorMessage(error);
    } finally {
      busy = false;
    }
  }

  /** No catalog upsert for the built-in fallback. The preview always uses
   * the clicked row's language, even if another setting changes mid-play. */
  async function tryPlay({ language }: DigitRow) {
    busy = true;
    feedback = null;
    try {
      const ids = countdownPhraseIds(voice, language, currentPhraseIndex());
      for (const digit of [3, 2, 1]) {
        const id = ids[digit - 1];
        const result = id
          ? await commands.voiceTestTrigger(id)
          : await commands.voicePreviewCountdownDigit(digit, language);
        if (result.status === "error") {
          feedback = voiceErrorMessage(result.error);
          break;
        }
        if (digit > 1)
          await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } catch (error) {
      feedback = voiceErrorMessage(error);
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
    {#if voice.source === "custom"}
      <VoiceSourceSelect
        value={voice.generationSource}
        onchange={(generationSource) =>
          setVoice({ source: "custom", generationSource })}
      />
    {/if}
  </div>

  {#each rows as row (row.language)}
    {@const language = languageLabel(row.language)}
    <div
      role="group"
      aria-label={language}
      class="border-border/40 flex flex-wrap items-center gap-2 border-t pt-2 text-xs"
    >
      <span class="font-medium">{language}</span>
      {#if voice.source === "custom"}
        {#if row.expected}
          <span class="text-muted-foreground"
            >{currentVoiceLookup().label(row.expected)}</span
          >
        {/if}
        <span class="text-muted-foreground">
          {t("voice.countdown.generated", {
            count: row.phrases.length - row.missing.length,
            total: row.phrases.length,
          })}
        </span>
      {/if}
      <div class="ml-auto flex items-center gap-2">
        {#if voice.source === "custom"}
          <button
            type="button"
            class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50"
            disabled={generationBlocked(source) || busy}
            onclick={() => generate(row)}
            >{t(
              row.missing.length
                ? "voice.binding.generate"
                : "voice.phrases.regenerateOne",
            )}</button
          >
        {/if}
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50"
          disabled={busy}
          onclick={() => tryPlay(row)}
        >
          <PlayIcon class="h-3 w-3" />
          {t("voice.binding.tryPlay")}
        </button>
      </div>
    </div>
  {/each}
  {#if voice.source === "custom"}
    {#if isCloudGeneration(source)}
      <p class="text-muted-foreground text-xs">
        {t(cloudNoticeKey(source.providerId))}
      </p>
    {:else if !source}
      <p class="text-muted-foreground text-xs">
        {t("voice.voices.problem.unavailable")}
      </p>
    {/if}
  {/if}
  {#if feedback}
    <p role="alert" class="text-destructive text-xs break-all">{feedback}</p>
  {/if}
  <p class="text-muted-foreground text-[11px]">
    {t(
      voice.source === "custom"
        ? "voice.countdown.customHint"
        : "voice.countdown.presetHint",
    )}
  </p>
</div>
