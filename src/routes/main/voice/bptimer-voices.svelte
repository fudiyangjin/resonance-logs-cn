<script lang="ts">
  import { onMount } from "svelte";
  import { commands } from "$lib/bindings";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import { t } from "$lib/i18n/index.svelte";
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

  async function work(task: () => Promise<void>) {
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
        e.code === "voice_changed"
      ) {
        setCloudVoices(null);
        await refreshVoiceStatus(true);
        await fetchCloudVoices().catch(() => {});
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
  />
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
