<script lang="ts">
  import { onMount } from "svelte";
  import { commands, type BptimerLanguage } from "$lib/bindings";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import {
    fetchCalmVoice,
    fetchCloudVoices,
    refreshVoiceStatus,
    runVoiceOperation,
    setCloudVoices,
    VOICE,
    cloudErrorMessage,
    voiceOperationActive,
  } from "$lib/stores/voice-store.svelte";
  import {
    CLOUD_CALM,
    CLOUD_PERSONAL,
    CLOUD_PRESET,
  } from "$lib/voice/generation-source";
  import {
    currentDefaultVoice,
    setDefaultVoice,
  } from "$lib/voice/voice-actions.svelte";
  import { sameVoice } from "$lib/voice/voice-identity";
  import { pickAudioFile } from "./phrase-helpers";
  import VoiceOptionRow from "./voice-option-row.svelte";

  const examples = {
    zh: { label: "中文", text: "破甲还有两秒失效。" },
    ja: { label: "日本語", text: "通常攻撃、あと二秒で使用可能。" },
    en: { label: "English", text: "Armor break expires in two seconds." },
  };
  const locale = $derived(getLocale().slice(0, 2) as BptimerLanguage);
  const calm = { kind: "http", providerId: CLOUD_CALM } as const;
  const calmVoice = $derived(VOICE.calmVoice);
  const preset = { kind: "http", providerId: CLOUD_PRESET } as const;
  const personal = { kind: "http", providerId: CLOUD_PERSONAL } as const;
  const selected = $derived(currentDefaultVoice());
  const voices = $derived(VOICE.cloudVoices);
  const personalRevision = $derived(voices?.personal?.revision);
  const buttonClass =
    "border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50";
  let message = $state<string | null>(null);
  let error = $state<string | null>(null);
  let calmError = $state<string | null>(null);
  let busy = $state(false);
  let dialog = $state(false);
  let action = $state<"upload" | "delete">("upload");
  let confirmedOwner = $state("");
  let confirmedRevision = $state("");
  const blocked = $derived(busy || voiceOperationActive());
  const uploadLabel = $derived(
    t(personalRevision ? "voice.cloud.replace" : "voice.cloud.upload"),
  );

  async function work(task: () => Promise<void>, useCalm = false) {
    if (blocked) return;
    busy = true;
    error = null;
    message = null;
    try {
      await task();
    } catch (e) {
      error = cloudErrorMessage(e);
      if (
        typeof e === "object" &&
        e &&
        "code" in e &&
        (e.code === "voice_changed" || (useCalm && e.code === "unauthorized"))
      ) {
        if (useCalm) {
          await fetchCalmVoice(true).catch(() => {});
        } else {
          setCloudVoices(null);
          await refreshVoiceStatus(true);
          await fetchCloudVoices().catch(() => {});
        }
      }
    } finally {
      busy = false;
    }
  }

  function refresh(force = true) {
    return work(async () => {
      calmError = null;
      try {
        await fetchCalmVoice(force);
      } catch (e) {
        calmError = cloudErrorMessage(e);
      }
      // A legacy service outage must not hide a successful calm lookup.
      try {
        await fetchCloudVoices();
      } catch (e) {
        error = [
          t("voice.cloud.preset"),
          t("voice.cloud.personal"),
          cloudErrorMessage(e),
        ].join(" · ");
      }
    });
  }
  onMount(() => {
    void refresh(false);
  });

  async function preview(language: BptimerLanguage, providerId: string) {
    const useCalm = providerId === CLOUD_CALM;
    await work(async () => {
      const owner = useCalm ? calmVoice?.owner : voices?.owner;
      const revision = useCalm
        ? calmVoice?.revision
        : providerId === CLOUD_PERSONAL
          ? personalRevision
          : voices?.presets.find((item) => item.language === language)
              ?.revision;
      if (!owner || !revision) return;
      const res = await runVoiceOperation(
        { kind: "generating", cancelling: false },
        () =>
          commands.voiceBptimerPreview({
            providerId,
            revision,
            owner,
            language,
            text: examples[language].text,
          }),
      );
      if (res.status === "error") throw res.error;
    }, useCalm);
  }

  function ask(next: "upload" | "delete") {
    if (!voices || blocked) return;
    confirmedOwner = voices.owner;
    confirmedRevision = personalRevision ?? "new";
    action = next;
    dialog = true;
  }
  async function confirm() {
    await work(async () => {
      const deleting = action === "delete";
      const path = deleting ? null : await pickAudioFile();
      if (!deleting && !path) return;
      if (
        confirmedOwner !== voices?.owner ||
        confirmedRevision !== (personalRevision ?? "new") ||
        voiceOperationActive()
      )
        throw new Error(t("voice.cloud.changed"));
      const result = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
        deleting
          ? commands.voiceBptimerDelete(confirmedRevision, confirmedOwner)
          : commands.voiceBptimerUpload(
              path!,
              confirmedRevision,
              confirmedOwner,
            ),
      );
      if (result.status === "error") throw result.error;
      setCloudVoices(result.data);
      message = t(deleting ? "voice.cloud.deleted" : "voice.cloud.saved");
    });
  }
</script>

{#snippet previews(
  providerId: string,
  label: string,
  languages: BptimerLanguage[],
)}
  {#if languages.length}
    <div class="flex flex-wrap items-center gap-1">
      <span class="text-foreground/75 mr-1 text-xs"
        >{t("voice.binding.tryPlay")}</span
      >
      {#each languages as language (language)}
        <button
          type="button"
          class={buttonClass}
          disabled={blocked}
          aria-label={`${t("voice.binding.tryPlay")} · ${label} · ${examples[language].label}`}
          onclick={() => preview(language, providerId)}
        >
          {examples[language].label}
        </button>
      {/each}
    </div>
  {/if}
{/snippet}

<div class="space-y-2">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h3 class="text-sm font-medium">{t("voice.cloud.title")}</h3>
    <button
      type="button"
      class={buttonClass}
      disabled={blocked}
      onclick={() => refresh()}
    >
      {t(busy ? "voice.cloud.working" : "voice.cloud.refresh")}
    </button>
  </div>
  <p class="text-foreground/75 text-xs">{t("voice.cloud.hint")}</p>
  <VoiceOptionRow
    title={t("voice.cloud.calm")}
    subtitle={t("voice.cloud.calmHint")}
    selected={sameVoice(selected, calm)}
    disabled={blocked || !calmVoice}
    onselect={() => setDefaultVoice(calm)}
  >
    <span class="text-foreground/75 block text-xs"
      >{t("voice.cloud.calmNotice")}</span
    >
    {#if calmError}
      <span class="text-destructive block text-xs" role="alert"
        >{calmError}</span
      >
    {/if}
    {#snippet actions()}
      {@render previews(
        CLOUD_CALM,
        t("voice.cloud.calm"),
        calmVoice?.languages ?? [],
      )}
    {/snippet}
  </VoiceOptionRow>
  <VoiceOptionRow
    title={t("voice.cloud.preset")}
    subtitle={t(
      voices?.presets.length === 0
        ? "voice.cloud.noPresets"
        : "voice.cloud.presetHint",
    )}
    selected={sameVoice(selected, preset)}
    disabled={blocked || !voices?.presets.length}
    onselect={() => setDefaultVoice(preset)}
  >
    {#snippet actions()}
      {@render previews(
        CLOUD_PRESET,
        t("voice.cloud.preset"),
        voices?.presets.map((item) => item.language) ?? [],
      )}
    {/snippet}
  </VoiceOptionRow>
  <VoiceOptionRow
    title={t("voice.cloud.personal")}
    subtitle={t(
      personalRevision ? "voice.cloud.registered" : "voice.cloud.registerFirst",
    )}
    selected={sameVoice(selected, personal)}
    disabled={blocked || !personalRevision}
    onselect={() => setDefaultVoice(personal)}
  >
    {#snippet actions()}
      {#if personalRevision}
        <button
          type="button"
          class={buttonClass}
          disabled={blocked}
          onclick={() => preview(locale, CLOUD_PERSONAL)}
        >
          {t("voice.binding.tryPlay")}
        </button>
      {/if}
      <button
        type="button"
        class={buttonClass}
        disabled={blocked || !voices}
        onclick={() => ask("upload")}>{uploadLabel}</button
      >
      {#if personalRevision}
        <button
          type="button"
          class={buttonClass + " text-destructive"}
          disabled={blocked}
          onclick={() => ask("delete")}>{t("common.delete")}</button
        >
      {/if}
    {/snippet}
  </VoiceOptionRow>
  {#if error}<p class="text-destructive text-xs break-all" role="alert">
      {error}
    </p>
  {:else if message}<p class="text-xs text-emerald-500" role="status">
      {message}
    </p>{/if}
</div>

<ConfirmDialog
  bind:open={dialog}
  title={action === "delete" ? t("voice.cloud.delete") : uploadLabel}
  description={action === "delete"
    ? t("voice.cloud.deleteConfirm")
    : t("voice.cloud.consent")}
  confirmText={action === "delete"
    ? t("common.delete")
    : t("voice.cloud.agree")}
  cancelText={t("common.cancel")}
  variant={action === "delete" ? "destructive" : "default"}
  onconfirm={() => void confirm()}
/>
