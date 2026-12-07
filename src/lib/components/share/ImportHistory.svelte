<script lang="ts">
  import * as Dialog from "$lib/components/ui/dialog";
  import { Button } from "$lib/components/ui/button";
  import { formatDateTime, t } from "$lib/i18n/index.svelte";
  import { importHistory, startHistory } from "$lib/share/history";
  import {
    allShareImports,
    receiptContentPresent,
  } from "$lib/share/imports.svelte";
  import { findLoadout } from "$lib/loadouts.svelte.js";
  import { goto } from "$app/navigation";
  import UndoImport from "./UndoImport.svelte";
  let {
    open = $bindable(false),
    target = null,
  }: { open: boolean; target?: string | null } = $props();
  let failed = $state(false);
  $effect(() => {
    if (open) void startHistory().catch(() => (failed = true));
  });
  const records = $derived(
    importHistory().filter((r) => !target || r.target.id === target),
  );
  const archived = $derived(
    allShareImports().filter(
      (r) =>
        r.archived &&
        (!target || r.loadoutId === target) &&
        !records.some(
          (h) => h.listing?.id === r.listingId && h.target.id === r.loadoutId,
        ),
    ),
  );
  function reopen(code: string, id: string) {
    open = false;
    void goto("/main/market?" + new URLSearchParams({ code, loadout: id }));
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="flex max-h-[85vh] min-w-0 flex-col sm:max-w-xl">
    <Dialog.Header
      ><Dialog.Title>{t("share.history.title")}</Dialog.Title>
      <Dialog.Description
        >{target
          ? findLoadout(target)?.name
          : t("share.history.limit")}</Dialog.Description
      >
    </Dialog.Header>
    {#if open}
      <div class="grid min-h-0 gap-2 overflow-y-auto">
        {#if failed}<p role="alert">{t("share.import.failed")}</p>{/if}
        {#if !records.length && !archived.length}<p
            class="text-muted-foreground text-sm"
          >
            {t("share.history.empty")}
          </p>{/if}
        {#each records as r (r.id)}
          <article class="border-border min-w-0 space-y-2 rounded border p-3">
            <h3 class="break-words text-sm font-medium">
              {r.title}
              {r.listing ? "· V" + r.listing.rev : ""}
            </h3>
            <p class="text-muted-foreground text-xs">
              {findLoadout(r.target.id)?.name ?? r.target.name} · {formatDateTime(
                r.time,
                { dateStyle: "short", timeStyle: "short" },
              )}
            </p>
            {#if !findLoadout(r.target.id)}<p
                class="text-muted-foreground text-xs"
              >
                {t("share.market.imported.loadoutMissing")}
              </p>
            {:else if !r.undone && !receiptContentPresent(r)}<p
                class="text-muted-foreground text-xs"
              >
                {t("share.history.removed")}
              </p>{/if}
            <div class="flex flex-wrap items-start gap-2">
              <UndoImport id={r.id} />
              {#if r.listing}<Button
                  size="sm"
                  variant="ghost"
                  onclick={() =>
                    r.listing && reopen(r.listing.code, r.target.id)}
                  >{t("share.history.reopen")}</Button
                >{/if}
            </div>
          </article>
        {/each}
        {#each archived as r (r.listingId + "|" + r.loadoutId)}
          <div
            class="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <span>{r.title} · {t("share.history.removed")}</span>
            <Button
              size="sm"
              variant="ghost"
              onclick={() => reopen(r.code, r.loadoutId)}
              >{t("share.history.reopen")}</Button
            >
          </div>
        {/each}
      </div>
    {/if}
  </Dialog.Content>
</Dialog.Root>
