<script lang="ts">
  /**
   * @file Progress of the generation that is running right now, with its
   * cancel button. Results are reported by whoever started the run.
   */
  import LoaderIcon from "virtual:icons/lucide/loader-circle";
  import XIcon from "virtual:icons/lucide/x";
  import { t } from "$lib/i18n/index.svelte";
  import {
    cancelVoiceGeneration,
    pauseCloudGeneration,
    VOICE,
  } from "$lib/stores/voice-store.svelte";

  const cloud = $derived(VOICE.cloudProgress);
  const running = $derived(
    VOICE.generationPhase === "running" ||
      VOICE.generationPhase === "cancelling",
  );
  // Each started clip keeps its ID until local processing and commit finish.
  const items = $derived(Object.values(VOICE.generationItems));
  const done = $derived(items.filter((item) => item.status === "ok").length);
  const failed = $derived(
    items.filter((item) => item.status !== "ok" && item.status !== "start")
      .length,
  );
</script>

{#if running}
  <div
    class="border-primary/40 bg-primary/5 flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-xs"
    role="status"
  >
    {#if cloud.paused}<span class="font-medium">{t("voice.cloud.paused")}</span
      >{:else}<LoaderIcon class="text-primary h-4 w-4 animate-spin" />{/if}
    <span class="text-foreground">
      {cloud.active
        ? t("voice.cloud.progress", {
            done: cloud.done,
            failed: cloud.failed,
            pending: cloud.pending,
          })
        : items.length === 0
          ? t("voice.generate.preparing")
          : t("voice.generate.progress", {
              started: items.length,
              done,
              failed,
            })}
    </span>
    {#if cloud.active}
      {#if cloud.error}<span class="text-destructive break-all"
          >{cloud.error}</span
        >{/if}
      <button
        type="button"
        class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 disabled:opacity-50"
        disabled={cloud.cancelling}
        onclick={() => pauseCloudGeneration(!cloud.paused)}
      >
        {t(cloud.paused ? "voice.cloud.resume" : "voice.cloud.pause")}
      </button>
    {/if}
    <button
      type="button"
      class="border-border/60 hover:bg-muted/40 ml-auto inline-flex items-center gap-1 rounded border px-2 py-1 disabled:opacity-50"
      disabled={VOICE.generationPhase === "cancelling"}
      onclick={() => void cancelVoiceGeneration()}
    >
      <XIcon class="h-3.5 w-3.5" />
      {VOICE.generationPhase === "cancelling"
        ? t("voice.phrases.generate.cancelling")
        : t("voice.phrases.generate.cancel")}
    </button>
  </div>
{/if}
