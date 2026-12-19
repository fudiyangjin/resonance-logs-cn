<script lang="ts">
  import type { VoiceLanguage } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import {
    languageLabel,
    VOICE_LANGUAGES,
  } from "$lib/voice/voice-actions.svelte";

  interface Props {
    scope: "global" | "binding";
    value: VoiceLanguage | null | undefined;
    inherited: VoiceLanguage;
    onchange: (language: VoiceLanguage | undefined) => void;
  }

  let { scope, value, inherited, onchange }: Props = $props();
</script>

<label class="flex min-w-0 flex-[1_1_14rem] items-center gap-2 text-xs">
  {t(
    scope === "global"
      ? "voice.overview.defaultLanguage"
      : "voice.binding.generationLanguage",
  )}
  <select
    class="min-w-0 flex-1 truncate px-2 py-1 text-xs"
    value={value ?? ""}
    onchange={(ev) =>
      onchange(
        VOICE_LANGUAGES.find((item) => item.value === ev.currentTarget.value)
          ?.value,
      )}
  >
    <option value="">
      {t(
        scope === "global"
          ? "voice.language.followUI"
          : "voice.language.followDefault",
        { language: languageLabel(inherited) },
      )}
    </option>
    {#each VOICE_LANGUAGES as language (language.value)}
      <option value={language.value}>{t(language.labelKey)}</option>
    {/each}
  </select>
</label>
