<script lang="ts">
  /** @file Manage both local Qwen3-TTS sizes without changing the active one on install. */
  import { confirm, open } from "@tauri-apps/plugin-dialog";
  import DownloadIcon from "virtual:icons/lucide/download";
  import XIcon from "virtual:icons/lucide/x";
  import {
    commands,
    type VoiceModelSize,
    type VoiceOperationState,
    type ModelState,
    type Result,
    type VoiceCommandError,
  } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS, type VoiceModelDownloadSource } from "$lib/settings-store";
  import {
    runVoiceOperation,
    VOICE,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";

  interface Props {
    manage?: boolean;
    onerror: (message: string | null) => void;
  }

  let { onerror, manage = false }: Props = $props();

  let version = $state("");
  let notice = $state<string | null>(null);
  let pending = $state<VoiceModelSize | null>(null);
  const rows = $derived(VOICE.status?.models ?? []);
  const selected = $derived(VOICE.status?.selectedModel ?? "base06b");
  const busy = $derived(
    VOICE.operation.kind !== "idle" || pending !== null || VOICE.downloadActive,
  );
  const canDownload = $derived(
    rows.some((row) => row.state.kind !== "ready" && row.downloadAvailable),
  );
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

  function modelLabel(size: VoiceModelSize) {
    return size === "base17b" ? "1.7B" : "0.6B";
  }

  async function perform(
    size: VoiceModelSize,
    operation: VoiceOperationState,
    task: () => Promise<Result<null | ModelState, VoiceCommandError>>,
  ) {
    if (busy) return;
    pending = size;
    notice = null;
    onerror(null);
    try {
      const result = await runVoiceOperation(operation, task);
      if (result.status === "error") {
        onerror(voiceErrorMessage(result.error));
      } else if (result.data) {
        if (result.data.kind === "ready") {
          notice = modelLabel(size) + " · " + t("voice.model.verifySuccess");
        } else {
          onerror(t("voice.model.verifyFailed"));
        }
      }
    } catch (error) {
      onerror(voiceErrorMessage(error));
    } finally {
      pending = null;
    }
  }

  function install(size: VoiceModelSize) {
    const configured = SETTINGS.voice.state.modelDownloadSource;
    const source =
      configured === "auto"
        ? SETTINGS.i18n.state.locale === "zh-CN"
          ? "hfMirror"
          : "huggingFace"
        : configured;
    return perform(size, { kind: "installingModel", cancelling: false }, () =>
      commands.voiceInstallModel(size, source),
    );
  }

  async function importModel(size: VoiceModelSize) {
    if (busy) return;
    try {
      const files = await open({
        title: t("voice.model.import.dialogTitle") + " · " + modelLabel(size),
        multiple: true,
        filters: [{ name: "GGUF", extensions: ["gguf"] }],
      });
      if (files?.length) {
        await perform(size, { kind: "importingModel" }, () =>
          commands.voiceManualImportModel(size, version.trim(), files),
        );
      }
    } catch (error) {
      onerror(voiceErrorMessage(error));
    }
  }

  async function remove(size: VoiceModelSize) {
    if (busy) return;
    try {
      if (
        await confirm(
          t("voice.model.removeConfirm", { model: modelLabel(size) }),
          { kind: "warning" },
        )
      ) {
        await perform(size, { kind: "removingModel" }, () =>
          commands.voiceRemoveModel(size),
        );
      }
    } catch (error) {
      onerror(voiceErrorMessage(error));
    }
  }

  async function cancel() {
    if (VOICE.operation.kind !== "installingModel") return;
    VOICE.operation = { kind: "installingModel", cancelling: true };
    await commands.voiceCancelModelDownload();
  }
</script>

<div class="space-y-3">
  {#if canDownload}
    <div class="flex flex-wrap items-end gap-2">
      <label class="text-muted-foreground text-xs">
        {t("voice.model.downloadSource")}
        <select
          class="mt-1 block px-3 py-2 text-sm"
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
          <option value="hfMirror"
            >{t("voice.model.downloadSourceMirror")}</option
          >
        </select>
      </label>
    </div>
  {/if}

  <div
    class="border-border/60 bg-background/50 divide-border/60 divide-y rounded-lg border"
  >
    {#each rows as row (row.size)}
      {@const active = row.size === selected}
      {@const state = row.state}
      {@const ready = state.kind === "ready"}
      <div class="flex flex-wrap items-center justify-between gap-3 p-3">
        <div class="min-w-0 space-y-1">
          <div class="flex items-center gap-2 text-sm font-medium">
            Qwen3-TTS {modelLabel(row.size)}
            {#if active}
              <span
                class="bg-primary/10 text-primary rounded px-1.5 py-0.5 text-xs"
                >{t("voice.model.current")}</span
              >
            {/if}
          </div>
          <p class="text-muted-foreground text-xs break-all">
            {#if !ready && row.downloadAvailable}≈ {row.size === "base17b"
                ? "2.8 GB"
                : "1.7 GB"} ·{/if}
            {#if state.kind === "ready"}
              {t("voice.model.installed")} · {state.version}
            {:else if state.kind === "corrupt"}
              <span class="text-destructive"
                >{t("voice.voices.model.corrupt", {
                  reason: state.reason,
                })}</span
              >
            {:else if state.kind === "installing"}
              {t("voice.model.downloading")}
            {:else}
              {t("voice.model.notInstalled")}
            {/if}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          {#if ready && !active}
            <button
              type="button"
              class="bg-primary text-primary-foreground hover:bg-primary/90 rounded px-3 py-1.5 font-medium disabled:opacity-50"
              disabled={busy}
              onclick={() =>
                perform(row.size, { kind: "updatingCatalog" }, () =>
                  commands.voiceSelectModel(row.size),
                )}
            >
              {t("voice.model.use")}
            </button>
          {:else if !ready && row.downloadAvailable}
            <button
              type="button"
              class="bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-2 rounded px-3 py-1.5 font-medium disabled:opacity-50"
              disabled={busy}
              onclick={() => install(row.size)}
            >
              <DownloadIcon class="h-3.5 w-3.5" />
              {t("voice.model.install")}
            </button>
          {:else if !ready}
            <span class="text-muted-foreground"
              >{t("voice.model.manualOnly")}</span
            >
          {/if}
          {#if manage && (ready || state.kind === "corrupt")}
            <button
              type="button"
              class="border-border/60 hover:bg-muted/40 rounded border px-3 py-1.5 disabled:opacity-50"
              disabled={busy}
              onclick={() =>
                perform(row.size, { kind: "verifyingModel" }, () =>
                  commands.voiceVerifyModel(row.size),
                )}
            >
              {pending === row.size && VOICE.operation.kind === "verifyingModel"
                ? t("voice.model.verifyingIntegrity")
                : t("voice.model.verifyIntegrity")}
            </button>
            <button
              type="button"
              class="text-destructive hover:bg-destructive/10 rounded px-3 py-1.5 disabled:opacity-50"
              disabled={busy}
              onclick={() => remove(row.size)}
            >
              {t("voice.model.remove")}
            </button>
          {/if}
        </div>
      </div>
    {/each}
  </div>
  {#if notice}
    <p class="text-primary text-xs" role="status">{notice}</p>
  {/if}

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
  {#if manage}
    <div class="space-y-2">
      <p class="text-muted-foreground text-xs">
        {t("voice.model.import.title")}
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <input
          type="text"
          class="min-w-40 flex-1 px-3 py-1.5 text-xs"
          aria-label={t("voice.model.import.versionPlaceholder")}
          placeholder={t("voice.model.import.versionPlaceholder")}
          disabled={busy}
          bind:value={version}
        />
        {#each rows as row (row.size)}
          <button
            type="button"
            class="border-border/60 hover:bg-muted/40 rounded border px-3 py-1.5 text-xs disabled:opacity-50"
            disabled={busy}
            onclick={() => importModel(row.size)}
          >
            {t("voice.model.import.action")} · {modelLabel(row.size)}
          </button>
        {/each}
      </div>
    </div>
  {/if}
</div>
