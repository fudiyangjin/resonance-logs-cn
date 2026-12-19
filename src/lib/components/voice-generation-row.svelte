<script lang="ts">
  /** One editor for the event's base line and every tier range. */
  import PlayIcon from "virtual:icons/lucide/play";
  import type { VoiceLanguage } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import type { VoicePhraseBinding } from "$lib/settings-store";
  import {
    bindingGenerationSource,
    generationBlocked,
    VOICE,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";
  import { blurOnEnter } from "$lib/utils.svelte";
  import { exactPhrase } from "$lib/voice/phrase-index";
  import { bindingLanguage, type BindingPhrase } from "$lib/voice/phrase-key";
  import { previewCandidate } from "$lib/voice/preview.svelte";
  import { currentFallback, currentPhraseIndex } from "$lib/voice/sync.svelte";
  import {
    currentDefaultVoice,
    currentVoiceLookup,
    defaultVoiceProblem,
    describeOutcome,
    generateTargets,
    languageLabel,
  } from "$lib/voice/voice-actions.svelte";
  import { entryVoiceState, expectedVoice } from "$lib/voice/voice-identity";
  import {
    cloudNoticeKey,
    isCloudGeneration,
  } from "$lib/voice/generation-source";
  import VoiceLanguageSelect from "./voice-language-select.svelte";
  import VoiceSourceSelect from "./voice-source-select.svelte";

  interface Props {
    binding: VoicePhraseBinding;
    phrases: readonly BindingPhrase[];
    /** Default inherited independently by this line, including a tier override. */
    language: VoiceLanguage;
    bundled?: boolean;
    usesNameFallback?: ((language: VoiceLanguage) => boolean) | undefined;
    placeholder?: string;
    onpreview: () => Promise<void>;
    onchange: (next: VoicePhraseBinding) => void;
  }

  let {
    binding,
    phrases,
    language,
    bundled = false,
    usesNameFallback,
    placeholder,
    onpreview,
    onchange,
  }: Props = $props();

  let busy = $state(false);
  let feedback = $state<string | null>(null);

  const lookup = $derived(currentVoiceLookup());
  const reference = $derived(
    binding.source === "phrase"
      ? lookup.phrase(binding.phraseId.trim())
      : undefined,
  );
  const actual = $derived(
    reference?.language ?? bindingLanguage(binding, language),
  );
  const managed = $derived(!bundled && binding.source !== "phrase");
  const source = $derived(
    managed ? bindingGenerationSource(binding, actual) : null,
  );
  const expected = $derived(
    managed ? expectedVoice(binding, currentDefaultVoice(), actual) : null,
  );
  const blocked = $derived.by(() => {
    if (source || !VOICE.status || bundled || binding.source === "phrase")
      return null;
    if (!binding.generationSource) return defaultVoiceProblem();
    return t(
      binding.generationSource.mode === "http"
        ? "voice.binding.generationUnavailable"
        : "voice.voices.badge.needsModel",
    );
  });
  const audio = $derived.by(() => {
    const index = currentPhraseIndex();
    return entryVoiceState({
      phraseIds: reference
        ? [reference.id]
        : phrases.flatMap(
            (phrase) => exactPhrase(phrase, index)?.phraseId ?? [],
          ),
      expectedCount: reference ? 1 : phrases.length,
      bundledFallback: bundled,
      expected,
      activeVoiceOf: lookup.activeVoiceOf,
    });
  });
  // Preview only the selected text. A same-language fallback is for live play.
  const preview = $derived(previewCandidate(phrases) ?? phrases.at(-1));
  const previewReady = $derived(bundled || audio.done > 0);
  const pending = $derived(audio.done < audio.total);
  const usesFallback = $derived(
    managed &&
      pending &&
      phrases.some((phrase) => currentFallback(phrase.name)),
  );

  function change(next: VoicePhraseBinding) {
    feedback = null;
    onchange(next);
  }

  async function run(action: "generate" | "preview") {
    if (busy) return;
    busy = true;
    feedback = null;
    try {
      if (action === "preview") {
        await onpreview();
      } else if (!generationBlocked(source)) {
        const outcome = await generateTargets([{ binding, phrases }]);
        if (outcome.failed || outcome.skipped || outcome.error) {
          feedback = describeOutcome(outcome);
        }
      }
    } catch (error) {
      feedback = voiceErrorMessage(error);
    } finally {
      busy = false;
    }
  }
</script>

{#if binding.source === "phrase"}
  <select
    aria-label={t("voice.binding.pickPhrase")}
    class="w-full min-w-0 truncate px-2 py-1 text-xs"
    value={reference?.id ?? ""}
    onchange={(ev) =>
      change({ source: "phrase", phraseId: ev.currentTarget.value })}
  >
    <option value="">{t("voice.binding.pickPhrase")}</option>
    {#each VOICE.status?.catalog.phrases ?? [] as option (option.id)}
      <option value={option.id}
        >{languageLabel(option.language)} · {option.name}</option
      >
    {/each}
  </select>
{:else}
  {@const line = binding}
  <div class="flex flex-wrap items-center gap-2">
    {#if !bundled}
      <VoiceSourceSelect
        language={actual}
        value={line.generationSource}
        onchange={(generationSource) => change({ ...line, generationSource })}
      />
    {/if}
    <VoiceLanguageSelect
      scope="binding"
      value={line.language}
      inherited={language}
      onchange={(language) => change({ ...line, language })}
    />
  </div>
  {#if line.source === "custom"}
    <input
      class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground w-full rounded border px-2 py-1 text-xs"
      aria-label={t("voice.binding.source.custom")}
      placeholder={placeholder ?? t("voice.binding.customPlaceholder")}
      value={line.text}
      {@attach blurOnEnter}
      onchange={(ev) => change({ ...line, text: ev.currentTarget.value })}
    />
    <p class="text-muted-foreground text-[11px]">
      {t("voice.binding.customLanguageHint")}
    </p>
  {/if}
  {#if preview && (line.source === "auto" || preview.text !== line.text.trim())}
    <p class="text-muted-foreground text-xs break-words">
      {t("voice.binding.autoPreview", { text: preview.text })}
    </p>
    {#if line.source === "auto" && usesNameFallback?.(actual)}
      <p class="text-muted-foreground text-[11px]">
        {t("voice.binding.nameFallback")}
      </p>
    {/if}
  {/if}
{/if}

<div class="flex flex-wrap items-center gap-2 text-xs">
  <span
    role="status"
    class="mr-auto break-words {audio.mismatched
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-muted-foreground'}"
    title={audio.mismatched && expected
      ? t("voice.voices.mismatchHint", { voice: lookup.label(expected) })
      : undefined}
  >
    {#if binding.source === "phrase" && !reference}
      {t(
        binding.phraseId
          ? "voice.binding.missingPhrase"
          : "voice.binding.pickPhrase",
      )}
    {:else if managed && !phrases.length}
      {t("voice.binding.customPlaceholder")}
    {:else if bundled && pending}
      {t("voice.binding.bundledPending")}
    {:else if pending}
      {#if audio.done}
        {t("voice.bindings.status.partial", {
          done: audio.done,
          total: audio.total,
        })}
      {:else if usesFallback}
        {t("voice.binding.usingFallback")}
      {:else}
        {t("voice.binding.silent", { language: languageLabel(actual) })}
      {/if}
    {:else if audio.voice}
      {@const label =
        audio.voice === "mixed"
          ? t("voice.voices.label.mixed")
          : lookup.label(audio.voice)}
      {managed ? t("voice.binding.generatedWith", { voice: label }) : label}
    {/if}
  </span>
  {#if managed}
    <button
      type="button"
      class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50"
      disabled={generationBlocked(source) || busy || !phrases.length}
      onclick={() => run("generate")}>{t("voice.binding.generate")}</button
    >
  {/if}
  <button
    type="button"
    class="border-border/60 hover:bg-muted/40 flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50"
    disabled={busy || !previewReady}
    onclick={() => run("preview")}
  >
    <PlayIcon class="h-3 w-3" />
    {t("voice.binding.tryPlay")}
  </button>
</div>
{#if blocked}
  <p class="text-muted-foreground text-xs">{blocked}</p>
{:else if isCloudGeneration(source)}
  <p class="text-muted-foreground text-xs">
    {t(cloudNoticeKey(source.providerId))}
  </p>
{/if}
{#if feedback}
  <p role="alert" class="text-destructive text-xs break-all">{feedback}</p>
{/if}
