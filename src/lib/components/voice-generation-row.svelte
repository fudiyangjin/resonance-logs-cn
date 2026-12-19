<script
  lang="ts"
  generics="B extends Exclude<VoicePhraseBinding, { source: 'phrase' }>"
>
  /**
   * @file The voice row of one generated phrase binding: the voice it is
   * pinned to, for custom text through HTTP the generation language, a
   * "生成语音" button and which voice its current audio is in. Shared by an
   * event's own phrase and each of its per-tier rows; the caller owns the
   * binding and commits `onchange`.
   */
  import type { VoiceLanguage } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import type { VoicePhraseBinding } from "$lib/settings-store";
  import {
    bindingGenerationSource,
    generationBlocked,
  } from "$lib/stores/voice-store.svelte";
  import type { BindingPhrase } from "$lib/voice/phrase-key";
  import { currentPhraseIndex } from "$lib/voice/sync.svelte";
  import {
    currentDefaultVoice,
    currentVoiceLookup,
    describeOutcome,
    generateTargets,
  } from "$lib/voice/voice-actions.svelte";
  import { entryVoiceState, expectedVoice } from "$lib/voice/voice-identity";
  import {
    cloudNoticeKey,
    isCloudGeneration,
  } from "$lib/voice/generation-source";
  import VoiceSourceSelect from "./voice-source-select.svelte";

  interface Props {
    binding: B;
    /** The managed phrases `binding` generates; none while its text is empty. */
    phrases: readonly BindingPhrase[];
    /** The event's language, for HTTP text that names none. */
    language: VoiceLanguage;
    /** Another action of the caller (a preview) is running. */
    busy?: boolean;
    onchange: (next: B) => void;
  }

  let { binding, phrases, language, busy = false, onchange }: Props = $props();

  let generating = $state(false);
  /** Why the last generation failed. */
  let feedback = $state<string | null>(null);

  const source = $derived(bindingGenerationSource(binding));
  const lookup = $derived(currentVoiceLookup());
  const expected = $derived(expectedVoice(binding, currentDefaultVoice()));
  const audio = $derived.by(() => {
    const index = currentPhraseIndex();
    return entryVoiceState({
      phraseIds: phrases.flatMap(
        (phrase) => index[phrase.name]?.phraseId ?? [],
      ),
      expectedCount: phrases.length,
      bundledFallback: false,
      expected,
      activeVoiceOf: lookup.activeVoiceOf,
    });
  });

  async function generate() {
    if (generationBlocked(source)) return;
    generating = true;
    feedback = null;
    try {
      const outcome = await generateTargets([{ binding, phrases }]);
      const failed = outcome.failed > 0 || outcome.error !== null;
      feedback = failed ? describeOutcome(outcome) : null;
    } finally {
      generating = false;
    }
  }
</script>

<div class="flex flex-wrap items-center gap-2">
  <VoiceSourceSelect
    value={binding.generationSource}
    onchange={(generationSource) => onchange({ ...binding, generationSource })}
  />
  {#if binding.source === "custom" && binding.generationSource?.mode === "http"}
    <label class="flex items-center gap-2 text-xs">
      {t("voice.binding.generationLanguage")}
      <select
        class="px-2 py-1 text-xs"
        value={binding.httpLanguage ?? language}
        onchange={(ev) =>
          onchange({
            ...binding,
            httpLanguage: ev.currentTarget.value as VoiceLanguage,
          })}
      >
        <option value="zhCn">{t("voice.language.zhCN")}</option>
        <option value="enUs">{t("voice.language.enUS")}</option>
        <option value="jaJp">{t("voice.language.jaJP")}</option>
      </select>
    </label>
  {/if}
  <button
    type="button"
    class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50"
    disabled={generationBlocked(source) ||
      busy ||
      generating ||
      phrases.length === 0}
    onclick={generate}>{t("voice.binding.generate")}</button
  >
  {#if isCloudGeneration(source)}
    <span class="text-muted-foreground text-xs"
      >{t(cloudNoticeKey(source.providerId))}</span
    >
  {/if}
  {#if audio.voice !== null}
    {@const voiceText =
      audio.voice === "mixed"
        ? t("voice.voices.label.mixed")
        : lookup.label(audio.voice)}
    <span
      class="rounded px-1.5 py-0.5 text-[11px] {audio.mismatched
        ? 'bg-amber-500/15 text-amber-500'
        : 'text-muted-foreground'}"
      title={audio.mismatched && expected
        ? t("voice.voices.mismatchHint", { voice: lookup.label(expected) })
        : undefined}
    >
      {t("voice.binding.generatedWith", { voice: voiceText })}
    </span>
  {/if}
</div>
{#if feedback}
  <p class="text-destructive text-xs break-all">{feedback}</p>
{/if}
