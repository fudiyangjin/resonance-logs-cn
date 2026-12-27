<script lang="ts">
  import { toast } from "svelte-sonner";
  import ArrowRight from "virtual:icons/lucide/arrow-right";
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import Download from "virtual:icons/lucide/download";
  import Sparkles from "virtual:icons/lucide/sparkles";
  import { Button } from "$lib/components/ui/button";
  import * as Dialog from "$lib/components/ui/dialog";
  import { t } from "$lib/i18n/index.svelte";
  import {
    UPDATE,
    confirmUpdate,
    updateNotice,
  } from "$lib/stores/update-store.svelte";
  import { parseUpdateNotes } from "$lib/update-notes.mjs";

  let { currentVersion, version }: { currentVersion: string; version: string } =
    $props();

  // The full Markdown is only needed on expansion or for older manifests.
  const notes = $derived(parseUpdateNotes(UPDATE.status?.notes));
  const highlights = $derived(UPDATE.status?.highlights);
  const preview = $derived(highlights?.length ? highlights : notes.preview);
  const hasNotes = $derived(
    highlights?.length
      ? !!UPDATE.status?.notes?.trim()
      : notes.blocks.length > 0,
  );
  let expanded = $state(false);
  let laterButton = $state<HTMLButtonElement | null>(null);

  function defer(choice: "later" | "skip") {
    if (!updateNotice.defer(choice)) toast.error(t("updater.preferenceFailed"));
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && defer("later")}>
  <Dialog.Content
    style="--update-accent: color-mix(in oklab, var(--primary) 45%, var(--card-foreground))"
    class="bg-card text-card-foreground flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-xl p-0 shadow-2xl sm:max-w-[34rem]"
    onOpenAutoFocus={(event) => {
      event.preventDefault();
      laterButton?.focus();
    }}
  >
    <Dialog.Header class="flex-row items-center gap-3 px-6 py-5 text-left">
      <div
        class="bg-primary/15 text-(--update-accent) flex size-11 shrink-0 items-center justify-center rounded-xl"
      >
        <Sparkles class="size-6" aria-hidden="true" />
      </div>
      <div class="min-w-0 space-y-1.5 pr-5">
        <Dialog.Title>{t("updater.title")}</Dialog.Title>
        <Dialog.Description
          class="flex items-center gap-2 text-sm tabular-nums"
        >
          {#if currentVersion}
            v{currentVersion}
            <ArrowRight class="size-3.5" aria-hidden="true" />
          {/if}
          <span class="text-(--update-accent) font-semibold">v{version}</span>
        </Dialog.Description>
      </div>
    </Dialog.Header>

    {#if expanded || preview.length}
      {#key expanded}
        <div
          class="min-h-0 space-y-2 overflow-y-auto px-6 text-sm leading-relaxed wrap-anywhere"
        >
          {#if expanded}
            {#each notes.blocks as block (block)}
              {#if block.kind === "heading"}
                <h3 class="font-semibold not-first:pt-2">{block.text}</h3>
              {:else if block.kind === "item"}
                <p
                  class="marker:text-primary ml-5 list-item list-disc whitespace-pre-line"
                >
                  {block.text}
                </p>
              {:else}
                <p class="whitespace-pre-line">{block.text}</p>
              {/if}
            {/each}
          {:else}
            <h3 class="font-semibold">{t("updater.preview")}</h3>
            <ul class="marker:text-primary list-disc space-y-2 pl-5">
              {#each preview as item, index (index)}
                <li><span class="line-clamp-2">{item}</span></li>
              {/each}
            </ul>
          {/if}
        </div>
      {/key}
    {/if}
    {#if hasNotes}
      <button
        type="button"
        class="group text-(--update-accent) focus-visible:ring-ring mx-6 my-3 inline-flex items-center gap-1 self-start rounded py-1 text-sm font-medium hover:underline focus-visible:ring-2"
        aria-expanded={expanded}
        onclick={() => (expanded = !expanded)}
      >
        {t(expanded ? "updater.collapse" : "updater.expand")}
        <ChevronDown
          class="size-4 transition-transform group-aria-expanded:rotate-180"
          aria-hidden="true"
        />
      </button>
    {/if}

    <Dialog.Footer class="bg-muted/30 shrink-0 items-center border-t px-5 py-4">
      <Button
        variant="ghost"
        class="text-muted-foreground mr-auto px-2"
        onclick={() => defer("skip")}
      >
        {t("updater.skip")}
      </Button>
      <Button
        variant="outline"
        bind:ref={laterButton}
        onclick={() => defer("later")}
      >
        {t("updater.later")}
      </Button>
      <Button
        class="bg-(--update-accent) text-card hover:bg-(--update-accent)/90"
        disabled={UPDATE.requestPending}
        onclick={confirmUpdate}
      >
        <Download aria-hidden="true" />
        {t("updater.install")}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
