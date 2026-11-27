<script lang="ts">
  /**
   * @file Adds a clone voice: a name and a reference clip. Its profile is
   * extracted by the first generation that uses it, as before.
   */
  import { open } from "@tauri-apps/plugin-dialog";
  import FileAudioIcon from "virtual:icons/lucide/file-audio";
  import { t } from "$lib/i18n/index.svelte";
  import type { CloneDraft } from "$lib/voice/generation-source";

  interface Props {
    onadd: (draft: CloneDraft) => void;
    oncancel: () => void;
  }

  let { onadd, oncancel }: Props = $props();

  let name = $state("");
  let referenceWavPath = $state<string | null>(null);
  let keepReference = $state(false);

  const fileName = $derived(referenceWavPath?.split(/[\\/]/).pop() ?? null);
  const canAdd = $derived(name.trim() !== "" && referenceWavPath !== null);

  async function pickReference() {
    const selected = await open({
      title: t("voice.voices.clone.pickReferenceTitle"),
      multiple: false,
      filters: [{ name: "WAV", extensions: ["wav"] }],
    });
    if (typeof selected === "string") referenceWavPath = selected;
  }

  function add() {
    if (!canAdd || !referenceWavPath) return;
    onadd({ name: name.trim(), referenceWavPath, keepReference });
  }
</script>

<div class="border-border/60 bg-background/50 space-y-3 rounded-lg border p-3">
  <div class="grid gap-2 md:grid-cols-2">
    <input
      class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground rounded border px-3 py-2 text-sm"
      placeholder={t("voice.voices.clone.name")}
      aria-label={t("voice.voices.clone.name")}
      bind:value={name}
    />
    <button
      type="button"
      class="border-border/60 hover:bg-muted/40 flex min-w-0 items-center gap-2 rounded border px-3 py-2 text-left text-sm"
      title={referenceWavPath ?? undefined}
      onclick={pickReference}
    >
      <FileAudioIcon class="h-4 w-4 shrink-0" />
      <span class="truncate"
        >{fileName ?? t("voice.voices.clone.pickReference")}</span
      >
    </button>
  </div>
  <label class="text-foreground flex items-center gap-2 text-xs">
    <input type="checkbox" bind:checked={keepReference} />
    {t("voice.voices.clone.keepReference")}
  </label>
  <p class="text-muted-foreground text-xs">{t("voice.voices.clone.hint")}</p>
  <div class="flex gap-2">
    <button
      type="button"
      class="bg-primary text-primary-foreground hover:bg-primary/90 rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50"
      disabled={!canAdd}
      onclick={add}
    >
      {t("voice.voices.clone.add")}
    </button>
    <button
      type="button"
      class="border-border/60 hover:bg-muted/40 rounded border px-3 py-1.5 text-sm"
      onclick={oncancel}
    >
      {t("common.cancel")}
    </button>
  </div>
</div>
