<script lang="ts">
  /**
   * Exports or imports the bptimer.cn credential that owns this install's
   * share codes. The token itself never reaches this window: Rust reads and
   * writes the file the user picks.
   */
  import { open, save } from "@tauri-apps/plugin-dialog";
  import { toast } from "svelte-sonner";
  import { commands } from "$lib/bindings";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import { VOICE } from "$lib/stores/voice-store.svelte";
  import { Button } from "$lib/components/ui/button";
  import { t } from "$lib/i18n/index.svelte";
  import { marketErrorText } from "$lib/share/market";

  let busy = $state(false);
  let confirmExport = $state(false);

  async function exportCredential() {
    const path = await save({
      title: t("appSettings.authorCredential.export"),
      defaultPath: "resonance-logs-credential.json",
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!path) return;
    busy = true;
    try {
      const result = await commands.bptimerExportCredential(path);
      if (result.status === "error") toast.error(marketErrorText(result.error));
      else toast.success(t("appSettings.authorCredential.exported"));
    } finally {
      busy = false;
    }
  }

  async function importCredential() {
    const picked = await open({
      title: t("appSettings.authorCredential.import"),
      multiple: false,
      directory: false,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (typeof picked !== "string") return;
    busy = true;
    try {
      const result = await commands.bptimerImportCredential(picked);
      if (result.status === "error") toast.error(marketErrorText(result.error));
      else
        toast.success(
          t("appSettings.authorCredential.imported", {
            count: result.data.shares,
          }),
        );
    } finally {
      busy = false;
    }
  }
</script>

<div
  class="border-border/60 bg-card/40 overflow-hidden rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
>
  <div class="space-y-2 px-4 py-3">
    <h2 class="text-foreground text-base font-semibold">
      {t("appSettings.authorCredential.title")}
    </h2>
    <p class="text-muted-foreground text-xs">
      {t("appSettings.authorCredential.description")}
    </p>
    <p class="text-xs text-amber-400">
      {t("appSettings.authorCredential.warning")}
    </p>
    <div class="flex flex-wrap gap-2 pt-1">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onclick={() => (confirmExport = true)}
      >
        {t("appSettings.authorCredential.export")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={busy || VOICE.cloudProgress.active}
        onclick={importCredential}
      >
        {t("appSettings.authorCredential.import")}
      </Button>
    </div>
  </div>
</div>

<ConfirmDialog
  bind:open={confirmExport}
  title={t("appSettings.authorCredential.export")}
  description={t("appSettings.authorCredential.warning")}
  confirmText={t("appSettings.authorCredential.export")}
  cancelText={t("common.cancel")}
  variant="default"
  onconfirm={() => void exportCredential()}
/>
