<script lang="ts">
  /**
   * @file The fine-tuned voice's actions: import (or replace) a deployment
   * package, check it, point it at a moved package, or remove the reference.
   * `variant="import"` renders only the import button for the add row.
   */
  import { open } from "@tauri-apps/plugin-dialog";
  import FolderOpenIcon from "virtual:icons/lucide/folder-open";
  import LinkIcon from "virtual:icons/lucide/link";
  import RefreshCwIcon from "virtual:icons/lucide/refresh-cw";
  import Trash2Icon from "virtual:icons/lucide/trash-2";
  import { commands } from "$lib/bindings";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import {
    refreshVoiceStatus,
    VOICE,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";

  interface Props {
    variant: "import" | "manage";
    /** Reports an error (or `null` to clear) and success messages. */
    onfeedback: (feedback: { error?: string | null; message?: string }) => void;
  }

  let { variant, onfeedback }: Props = $props();

  const fineTunedState = $derived(VOICE.status?.fineTunedVoice ?? null);
  const voice = $derived(
    fineTunedState && fineTunedState.kind !== "notConfigured"
      ? fineTunedState.voice
      : null,
  );
  const operationActive = $derived(VOICE.operation.kind !== "idle");
  let busy = $state(false);

  let confirmOpen = $state(false);
  let confirmTitle = $state("");
  let confirmDescription = $state("");
  let confirmResolve: (value: boolean) => void = () => {};

  function askConfirm(title: string, description: string): Promise<boolean> {
    confirmTitle = title;
    confirmDescription = description;
    confirmOpen = true;
    return new Promise((resolve) => {
      confirmResolve = resolve;
    });
  }

  async function pickPackageDirectory(): Promise<string | null> {
    const selected = await open({
      title: t("voice.model.finetuned.dialogTitle"),
      directory: true,
      multiple: false,
    });
    return typeof selected === "string" ? selected : null;
  }

  async function run(task: () => Promise<void>) {
    if (busy) return;
    busy = true;
    onfeedback({ error: null });
    try {
      await task();
    } finally {
      busy = false;
    }
  }

  function importPackage() {
    void run(async () => {
      const packagePath = await pickPackageDirectory();
      if (!packagePath) return;
      const inspected =
        await commands.voiceInspectFinetunedPackage(packagePath);
      if (inspected.status === "error") {
        onfeedback({ error: voiceErrorMessage(inspected.error) });
        return;
      }
      const replacing = voice !== null;
      if (
        replacing &&
        !(await askConfirm(
          t("voice.model.finetuned.replace"),
          t("voice.model.finetuned.replaceConfirm", {
            old: voice?.displayName ?? "",
            oldPath: voice?.packagePath ?? "",
            next: inspected.data.displayName,
            nextPath: inspected.data.packagePath,
          }),
        ))
      ) {
        return;
      }
      const result = await commands.voiceSetFinetunedVoice(
        packagePath,
        inspected.data.modelSha256,
        replacing,
      );
      if (result.status === "error") {
        onfeedback({ error: voiceErrorMessage(result.error) });
      } else await refreshVoiceStatus();
    });
  }

  function relink() {
    void run(async () => {
      if (!voice) return;
      const packagePath = await pickPackageDirectory();
      if (!packagePath) return;
      const result = await commands.voiceRelinkFinetunedVoice(
        packagePath,
        voice.modelSha256,
      );
      if (result.status === "error") {
        onfeedback({ error: voiceErrorMessage(result.error) });
      } else await refreshVoiceStatus();
    });
  }

  function verify() {
    void run(async () => {
      if (!voice) return;
      const result = await commands.voiceInspectFinetunedPackage(
        voice.packagePath,
      );
      if (result.status === "error") {
        onfeedback({ error: voiceErrorMessage(result.error) });
      } else if (result.data.modelSha256 !== voice.modelSha256) {
        onfeedback({ error: t("voice.model.finetuned.modified") });
      } else {
        onfeedback({ message: t("voice.model.finetuned.verifySuccess") });
        await refreshVoiceStatus();
      }
    });
  }

  function remove() {
    void run(async () => {
      if (!voice) return;
      if (
        !(await askConfirm(
          t("voice.model.finetuned.remove"),
          t("voice.model.finetuned.removeConfirm"),
        ))
      ) {
        return;
      }
      const result = await commands.voiceRemoveFinetunedVoice();
      if (result.status === "error") {
        onfeedback({ error: voiceErrorMessage(result.error) });
      } else await refreshVoiceStatus();
    });
  }

  const buttonClass =
    "border-border/60 hover:bg-muted/40 flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50";
</script>

{#if variant === "import"}
  <button
    type="button"
    class="border-border/60 hover:bg-muted/40 flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
    disabled={operationActive || busy}
    onclick={importPackage}
  >
    <FolderOpenIcon class="h-4 w-4" />
    {t("voice.voices.addFineTuned")}
  </button>
{:else if voice}
  <button
    type="button"
    class={buttonClass}
    disabled={busy}
    title={t("voice.model.finetuned.verify")}
    onclick={verify}
  >
    <RefreshCwIcon class="h-3.5 w-3.5" />
    {t("voice.model.finetuned.verify")}
  </button>
  {#if fineTunedState?.kind !== "ready"}
    <button type="button" class={buttonClass} disabled={busy} onclick={relink}>
      <LinkIcon class="h-3.5 w-3.5" />
      {t("voice.model.finetuned.relink")}
    </button>
  {/if}
  <button
    type="button"
    class={buttonClass}
    disabled={operationActive || busy}
    onclick={importPackage}
  >
    <FolderOpenIcon class="h-3.5 w-3.5" />
    {t("voice.model.finetuned.replace")}
  </button>
  <button
    type="button"
    class="{buttonClass} text-destructive hover:bg-destructive/10"
    disabled={busy}
    title={t("voice.model.finetuned.remove")}
    onclick={remove}
  >
    <Trash2Icon class="h-3.5 w-3.5" />
  </button>
{/if}

<ConfirmDialog
  bind:open={confirmOpen}
  title={confirmTitle}
  description={confirmDescription}
  confirmText={t("common.confirm")}
  cancelText={t("common.cancel")}
  variant="destructive"
  onconfirm={() => confirmResolve(true)}
  oncancel={() => confirmResolve(false)}
/>
