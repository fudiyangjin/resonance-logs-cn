<script lang="ts">
  /** @file Download source, install button and download progress of the local voice model. */
  import DownloadIcon from "virtual:icons/lucide/download";
  import XIcon from "virtual:icons/lucide/x";
  import { commands } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS, type VoiceModelDownloadSource } from "$lib/settings-store";
  import {
    runVoiceOperation,
    VOICE,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";

  interface Props {
    onerror: (message: string | null) => void;
  }

  let { onerror }: Props = $props();

  let installing = $state(false);
  const operationActive = $derived(VOICE.operation.kind !== "idle");
  const busy = $derived(operationActive || installing || VOICE.downloadActive);
  const cancelling = $derived(
    VOICE.operation.kind === "installingModel" && VOICE.operation.cancelling,
  );
  const downloadPercent = $derived(
    VOICE.totalBytes > 0
      ? Math.min(
          100,
          Math.round((VOICE.downloadedBytes / VOICE.totalBytes) * 100),
        )
      : 0,
  );

  function formatBytes(bytes: number): string {
    return bytes <= 0 ? "0 MB" : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function install() {
    if (installing) return;
    installing = true;
    onerror(null);
    try {
      const configured = SETTINGS.voice.state.modelDownloadSource;
      const source =
        configured === "auto"
          ? SETTINGS.i18n.state.locale === "zh-CN"
            ? "hfMirror"
            : "huggingFace"
          : configured;
      const res = await runVoiceOperation(
        { kind: "installingModel", cancelling: false },
        () => commands.voiceInstallModel(source),
      );
      if (res.status === "error") onerror(voiceErrorMessage(res.error));
    } finally {
      installing = false;
    }
  }

  async function cancel() {
    if (VOICE.operation.kind !== "installingModel") return;
    VOICE.operation = { kind: "installingModel", cancelling: true };
    await commands.voiceCancelModelDownload();
  }
</script>

<div class="space-y-3">
  <div class="flex flex-wrap items-end gap-2">
    <label class="text-muted-foreground text-xs">
      {t("voice.model.downloadSource")}
      <select
        class="border-border/60 bg-background text-foreground mt-1 block rounded border px-3 py-2 text-sm"
        value={SETTINGS.voice.state.modelDownloadSource}
        disabled={busy}
        onchange={(event) => {
          SETTINGS.voice.state.modelDownloadSource = event.currentTarget
            .value as VoiceModelDownloadSource;
        }}
      >
        <option value="auto">{t("voice.model.downloadSourceAuto")}</option>
        <option value="huggingFace"
          >{t("voice.model.downloadSourceHuggingFace")}</option
        >
        <option value="hfMirror">{t("voice.model.downloadSourceMirror")}</option
        >
      </select>
    </label>
    <button
      type="button"
      class="bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-2 rounded px-4 py-2 text-sm font-medium disabled:opacity-50"
      disabled={busy}
      onclick={install}
    >
      <DownloadIcon class="h-4 w-4" />
      {t("voice.model.install")}
    </button>
  </div>

  {#if VOICE.downloadActive}
    <div
      class="border-border/60 bg-background/50 space-y-2 rounded-lg border p-3"
    >
      <div class="flex items-center justify-between gap-3 text-xs">
        <span class="text-foreground truncate">{VOICE.downloadFileName}</span>
        <span class="text-muted-foreground shrink-0">
          {formatBytes(VOICE.downloadedBytes)} / {formatBytes(VOICE.totalBytes)}
        </span>
      </div>
      <div class="bg-secondary h-1.5 w-full overflow-hidden rounded-full">
        <div
          class="bg-primary h-full transition-[width] duration-300"
          style="width: {downloadPercent}%"
        ></div>
      </div>
      <div class="flex items-center justify-between">
        <span class="text-muted-foreground text-xs">
          {VOICE.downloadSource === "hfMirror"
            ? t("voice.model.downloadSourceMirror")
            : t("voice.model.downloadSourceHuggingFace")}
          ·
          {VOICE.downloadPhase === "verifying"
            ? t("voice.model.verifying")
            : t("voice.model.downloading")}
        </span>
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 flex items-center gap-1 rounded border px-2 py-1 text-xs"
          disabled={cancelling}
          onclick={cancel}
        >
          <XIcon class="h-3 w-3" />
          {cancelling ? t("voice.model.cancelling") : t("voice.model.cancel")}
        </button>
      </div>
    </div>
  {/if}
</div>
