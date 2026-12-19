<script lang="ts">
  /**
   * @file Picker of the voice some managed phrases are generated with:
   * the default voice (`undefined`, named so it's clear which one), a
   * bundled preset voice or an HTTP provider. A pinned provider that was
   * removed stays listed, disabled.
   */
  import ArrowUpRightIcon from "virtual:icons/lucide/arrow-up-right";
  import type { VoiceLanguage } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import { APP_LOCALES, LOCALE_NATIVE_NAMES } from "$lib/i18n/locales";
  import type { VoiceBindingGenerationSource } from "$lib/settings-store";
  import { VOICE } from "$lib/stores/voice-store.svelte";
  import {
    CLOUD_CALM,
    CLOUD_PERSONAL,
    CLOUD_PRESET,
    decodeBindingSource,
    encodeBindingSource,
    isCloudProvider,
  } from "$lib/voice/generation-source";
  import {
    currentDefaultVoice,
    currentVoiceLookup,
    defaultVoiceLabel,
  } from "$lib/voice/voice-actions.svelte";
  import { openVoiceTab } from "$lib/voice/voice-page.svelte";

  interface Props {
    value: VoiceBindingGenerationSource | undefined;
    language?: VoiceLanguage;
    onchange: (next: VoiceBindingGenerationSource | undefined) => void;
  }

  let { value, language, onchange }: Props = $props();

  const httpProviders = $derived(VOICE.status?.catalog.httpProviders ?? []);
  const defaultLabel = $derived(
    language
      ? currentVoiceLookup().label(currentDefaultVoice(language))
      : defaultVoiceLabel(),
  );
</script>

<div class="flex min-w-0 flex-[1_1_18rem] items-center gap-1">
  <label class="flex min-w-0 flex-1 items-center gap-2 text-xs">
    {t("voice.binding.generationSource")}
    <select
      class="min-w-0 flex-1 truncate px-2 py-1 text-xs"
      title={value ? undefined : defaultLabel}
      value={encodeBindingSource(value)}
      onchange={(ev) => onchange(decodeBindingSource(ev.currentTarget.value))}
    >
      <option value="default"
        >{t("voice.binding.generationDefaultOf", {
          voice: defaultLabel,
        })}</option
      >
      <optgroup label={t("voice.voices.preset.title")}>
        {#each APP_LOCALES as locale (locale)}
          <option value={encodeBindingSource({ mode: "preset", locale })}
            >{t("voice.voices.label.preset", {
              language: LOCALE_NATIVE_NAMES[locale],
            })}</option
          >
        {/each}
      </optgroup>
      <optgroup label={t("voice.cloud.title")}>
        <option
          disabled={VOICE.calmDisabled}
          value={encodeBindingSource({
            mode: "http",
            providerId: CLOUD_CALM,
          })}>{t("voice.cloud.calm")}</option
        >
        <option
          disabled={VOICE.cloudVoices?.presets.length === 0}
          value={encodeBindingSource({
            mode: "http",
            providerId: CLOUD_PRESET,
          })}>{t("voice.cloud.preset")}</option
        >
        <option
          disabled={VOICE.cloudVoices !== null && !VOICE.cloudVoices.personal}
          value={encodeBindingSource({
            mode: "http",
            providerId: CLOUD_PERSONAL,
          })}>{t("voice.cloud.personal")}</option
        >
      </optgroup>
      <optgroup label={t("voice.http.title")}>
        {#if value?.mode === "http" && !isCloudProvider(value.providerId) && !httpProviders.some((provider) => provider.id === value.providerId)}
          <option value={encodeBindingSource(value)} disabled
            >{t("voice.binding.generationUnavailable")}</option
          >
        {/if}
        {#each httpProviders as provider (provider.id)}
          <option
            value={encodeBindingSource({
              mode: "http",
              providerId: provider.id,
            })}>{provider.name}</option
          >
        {/each}
      </optgroup>
    </select>
  </label>
  <button
    type="button"
    class="text-muted-foreground hover:text-foreground hover:bg-muted/40 rounded p-1"
    title={t("voice.binding.manageVoices")}
    aria-label={t("voice.binding.manageVoices")}
    onclick={() => openVoiceTab("voices")}
  >
    <ArrowUpRightIcon class="h-3.5 w-3.5" />
  </button>
</div>
