<script lang="ts">
  /**
   * @file "高级" tab: the local voice model's files, the generation backend
   * (CPU / Vulkan) and the engine's status.
   */
  import { open } from "@tauri-apps/plugin-dialog";
  import CircleCheckIcon from "virtual:icons/lucide/circle-check";
  import CircleXIcon from "virtual:icons/lucide/circle-x";
  import FolderOpenIcon from "virtual:icons/lucide/folder-open";
  import RefreshCwIcon from "virtual:icons/lucide/refresh-cw";
  import { commands } from "$lib/bindings";
  import type { EngineBackend, VoiceBackendStatus } from "$lib/bindings";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import {
    SETTINGS,
    type VoiceGenerationBackendSetting,
  } from "$lib/settings-store";
  import {
    generationBackendPreference,
    refreshVoiceStatus,
    runVoiceOperation,
    VOICE,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";
  import ModelInstallCard from "./model-install-card.svelte";

  const GENERATION_BACKENDS: {
    value: VoiceGenerationBackendSetting;
    labelKey: MessageKey;
  }[] = [
    { value: "auto", labelKey: "voice.backend.auto" },
    { value: "cpu", labelKey: "voice.backend.cpu" },
    { value: "vulkan", labelKey: "voice.backend.vulkan" },
  ];
  const ENGINE_BACKENDS: EngineBackend[] = ["cpu", "vulkan"];

  const status = $derived(VOICE.status);
  const model = $derived(status?.model ?? null);
  const operationActive = $derived(VOICE.operation.kind !== "idle");
  const generationBackend = $derived(generationBackendPreference());

  let error = $state<string | null>(null);
  let message = $state<string | null>(null);
  let verifying = $state(false);
  let removing = $state(false);
  let importing = $state(false);
  let manualModelVersion = $state("");

  function backendStatus(backend: EngineBackend): VoiceBackendStatus | null {
    return status?.backends[backend] ?? null;
  }

  function backendStateLabel(backend: EngineBackend): string {
    const entry = backendStatus(backend);
    if (!entry || entry.engine.kind === "missing") {
      return t("voice.backend.missing");
    }
    if (entry.engine.kind === "ready") {
      const device = entry.engine.probe.devices.find(
        (candidate) => candidate.backend === backend,
      );
      return device?.name ?? t("voice.backend.ready");
    }
    return entry.engine.kind === "incompatible"
      ? entry.engine.reason
      : entry.engine.message;
  }

  async function verifyModel() {
    if (verifying || operationActive) return;
    verifying = true;
    error = null;
    message = null;
    try {
      const res = await runVoiceOperation({ kind: "verifyingModel" }, () =>
        commands.voiceVerifyModel(),
      );
      if (res.status === "error") error = voiceErrorMessage(res.error);
      else if (res.data.kind === "ready") {
        message = t("voice.model.verifySuccess");
      } else if (res.data.kind === "corrupt") {
        error = `${t("voice.model.verifyFailed")}: ${res.data.reason}`;
      }
    } finally {
      verifying = false;
    }
  }

  async function removeModel(version: string) {
    removing = true;
    error = null;
    try {
      const res = await runVoiceOperation({ kind: "removingModel" }, () =>
        commands.voiceRemoveModel(version),
      );
      if (res.status === "error") error = voiceErrorMessage(res.error);
    } finally {
      removing = false;
    }
  }

  async function manualImport() {
    const version = manualModelVersion.trim();
    if (!version || importing) return;
    const selected = await open({
      title: t("voice.model.import.dialogTitle"),
      multiple: true,
      filters: [{ name: "GGUF", extensions: ["gguf"] }],
    });
    if (!selected) return;
    importing = true;
    error = null;
    try {
      const res = await runVoiceOperation({ kind: "importingModel" }, () =>
        commands.voiceManualImportModel(
          version,
          Array.isArray(selected) ? selected : [selected],
        ),
      );
      if (res.status === "error") error = voiceErrorMessage(res.error);
    } finally {
      importing = false;
    }
  }
</script>

<div class="space-y-5">
  {#if error || VOICE.error || VOICE.phraseError}
    <div
      class="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-xs"
    >
      {error || VOICE.error || VOICE.phraseError}
    </div>
  {/if}

  <section class="border-border/60 bg-card/60 space-y-4 rounded-xl border p-5">
    <div class="space-y-1">
      <h2 class="text-foreground text-base font-semibold">
        {t("voice.model.title")}
      </h2>
      <p class="text-muted-foreground text-xs">
        {t("voice.model.description")}
      </p>
    </div>

    <div
      class="border-border/60 bg-background/50 flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"
    >
      {#if model?.kind === "ready" || model?.kind === "corrupt"}
        {@const version = model.version}
        <span
          class="font-medium {model.kind === 'ready'
            ? 'text-foreground'
            : 'text-destructive'}">{version}</span
        >
        {#if model.kind === "ready"}
          <span class="text-xs text-emerald-500"
            >{t("voice.model.installed")}</span
          >
        {:else}
          <span class="text-destructive text-xs">{model.reason}</span>
        {/if}
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 inline-flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50"
          disabled={operationActive}
          onclick={verifyModel}
        >
          <RefreshCwIcon class="h-3.5 w-3.5" />
          {verifying
            ? t("voice.model.verifyingIntegrity")
            : t("voice.model.verifyIntegrity")}
        </button>
        <button
          type="button"
          class="border-border/60 text-destructive hover:bg-destructive/10 rounded border px-2 py-1 text-xs disabled:opacity-50"
          disabled={operationActive || removing}
          onclick={() => removeModel(version)}
        >
          {t("voice.model.remove")}
        </button>
      {:else if model?.kind === "installing"}
        <span class="text-muted-foreground">{t("voice.model.downloading")}</span
        >
      {:else}
        <span class="text-muted-foreground"
          >{t("voice.model.notInstalled")}</span
        >
      {/if}
    </div>
    {#if message}
      <p class="text-xs text-emerald-500">{message}</p>
    {/if}

    {#if model?.kind !== "ready"}
      <ModelInstallCard onerror={(text) => (error = text)} />
    {/if}

    <div class="border-border/60 space-y-2 rounded-lg border border-dashed p-3">
      <div class="text-muted-foreground text-xs">
        {t("voice.model.import.title")}
      </div>
      <div class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <input
          class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground w-full rounded border px-3 py-2 text-sm"
          placeholder={t("voice.model.import.versionPlaceholder")}
          aria-label={t("voice.model.import.versionPlaceholder")}
          bind:value={manualModelVersion}
        />
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 flex items-center justify-center gap-2 rounded border px-4 py-2 text-sm font-medium disabled:opacity-50"
          disabled={operationActive || importing || !manualModelVersion.trim()}
          onclick={manualImport}
        >
          <FolderOpenIcon class="h-4 w-4" />
          {t("voice.model.import.action")}
        </button>
      </div>
    </div>
  </section>

  <section class="border-border/60 bg-card/60 space-y-4 rounded-xl border p-5">
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-foreground text-base font-semibold">
        {t("voice.backend.title")}
      </h2>
      <button
        type="button"
        class="border-border/60 hover:bg-muted/40 flex items-center gap-2 rounded border px-3 py-1.5 text-xs disabled:opacity-50"
        disabled={VOICE.statusLoading}
        onclick={() => void refreshVoiceStatus(true)}
      >
        <RefreshCwIcon
          class="h-3.5 w-3.5 {VOICE.statusLoading ? 'animate-spin' : ''}"
        />
        {t("voice.overview.status.refresh")}
      </button>
    </div>

    <div
      class="border-border/60 grid grid-cols-3 overflow-hidden rounded-lg border"
      role="radiogroup"
    >
      {#each GENERATION_BACKENDS as backend (backend.value)}
        <button
          type="button"
          role="radio"
          aria-checked={generationBackend === backend.value}
          class="border-border/60 min-h-10 border-r px-3 py-2 text-sm font-medium last:border-r-0 {generationBackend ===
          backend.value
            ? 'bg-primary text-primary-foreground'
            : 'bg-background/40 text-foreground hover:bg-muted/50'}"
          disabled={operationActive}
          onclick={() => {
            SETTINGS.voice.state.generationBackend = backend.value;
          }}
        >
          {t(backend.labelKey)}
        </button>
      {/each}
    </div>

    <div class="divide-border/60 divide-y border-y">
      {#each ENGINE_BACKENDS as backend (backend)}
        {@const entry = backendStatus(backend)}
        <div class="flex min-h-12 items-center gap-3 py-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 text-sm font-medium">
              {#if entry?.engine.kind === "ready"}
                <CircleCheckIcon class="h-4 w-4 shrink-0 text-emerald-500" />
              {:else}
                <CircleXIcon class="text-muted-foreground h-4 w-4 shrink-0" />
              {/if}
              <span>{t(`voice.backend.${backend}`)}</span>
              {#if status?.backends.recommended === backend}
                <span class="text-primary text-xs"
                  >{t("voice.backend.recommended")}</span
                >
              {/if}
            </div>
            <div
              class="text-muted-foreground mt-0.5 truncate text-xs"
              title={backendStateLabel(backend)}
            >
              {backendStateLabel(backend)}
            </div>
          </div>
        </div>
      {/each}
    </div>

    <div class="grid gap-3 sm:grid-cols-3">
      <div class="border-border/60 bg-background/50 rounded-lg border p-3">
        <div class="text-muted-foreground text-xs">
          {t("voice.overview.status.sidecar")}
        </div>
        <div class="mt-1 flex items-center gap-1.5 text-sm font-medium">
          {#if status?.engine.kind === "ready"}
            <CircleCheckIcon class="h-4 w-4 text-emerald-500" />
            <span>{t("voice.overview.status.sidecarReady")}</span>
          {:else}
            {@const detail =
              status?.engine.kind === "incompatible"
                ? status.engine.reason
                : status?.engine.kind === "error"
                  ? status.engine.message
                  : t("voice.overview.status.sidecarMissing")}
            <CircleXIcon class="text-destructive h-4 w-4" />
            <span class="text-destructive truncate" title={detail}
              >{detail}</span
            >
          {/if}
        </div>
      </div>
      <div class="border-border/60 bg-background/50 rounded-lg border p-3">
        <div class="text-muted-foreground text-xs">
          {t("voice.overview.status.profiles")}
        </div>
        <div class="mt-1 text-sm font-medium">
          {status?.catalog.profiles.length ?? 0}
        </div>
      </div>
      <div class="border-border/60 bg-background/50 rounded-lg border p-3">
        <div class="text-muted-foreground text-xs">
          {t("voice.overview.status.phrases")}
        </div>
        <div class="mt-1 text-sm font-medium">
          {status?.catalog.phrases.length ?? 0}
        </div>
      </div>
    </div>
  </section>
</div>
