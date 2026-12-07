<script lang="ts">
  /**
   * @file Shares imported from share codes: which version went into which
   * loadout, and whether the author published a newer one since.
   */
  import type { LatestRev } from "$lib/bindings";
  import { Button } from "$lib/components/ui/button";
  import { formatDateTime, t } from "$lib/i18n/index.svelte";
  import { findLoadout } from "$lib/loadouts.svelte.js";
  import {
    groupShareImports,
    type ShareImportRecord,
  } from "$lib/share/imports";
  import { removeShareImport, shareImports } from "$lib/share/imports.svelte";

  let {
    latest,
    asked,
    onupdate,
    onopen,
    ondiscover = null,
  }: {
    /** Newest versions by listing id, once the server answered. */
    latest: ReadonlyMap<string, LatestRev>;
    /** Listing ids the server answered about (nothing is known about others). */
    asked: ReadonlySet<string>;
    onupdate: (record: ShareImportRecord) => void;
    /** Opens the share's details page. */
    onopen: (code: string) => void;
    /** Goes to the market (`null` while it is closed). */
    ondiscover?: (() => void) | null;
  } = $props();

  const records = $derived(shareImports());
  const groups = $derived(groupShareImports(records));
</script>

<section
  class="border-border/60 bg-card/40 space-y-2 rounded-lg border px-4 py-3"
>
  {#if records.length === 0}
    <div class="flex flex-col items-center gap-2 px-4 py-6 text-center">
      <p class="text-muted-foreground text-sm">
        {t("share.market.imported.empty")}
      </p>
      {#if ondiscover}
        <Button size="sm" variant="outline" onclick={ondiscover}
          >{t("share.market.imported.toDiscover")}</Button
        >
      {/if}
    </div>
  {/if}
  {#each groups as [loadoutId, rows] (loadoutId)}
    {@const updates = rows.filter(
      (r) =>
        latest.get(r.listingId)?.state === "active" &&
        latest.get(r.listingId)!.rev > r.rev,
    ).length}
    <details class="rounded border border-border/60 p-2">
      <summary class="cursor-pointer break-words text-sm font-medium">
        {findLoadout(loadoutId)?.name} · {t("share.history.sources", {
          count: rows.length,
        })}
        {#if updates}
          · {t("share.history.updates", { count: updates })}{/if}
      </summary>
      <ul class="mt-2 space-y-2">
        {#each rows as record (`${record.listingId}|${record.loadoutId}`)}
          {@const info = latest.get(record.listingId)}
          {@const gone =
            asked.has(record.listingId) && (!info || info.state !== "active")}
          <li
            class="border-border/60 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border p-3"
          >
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex flex-wrap items-baseline gap-x-2">
                <span class="text-foreground font-medium">{record.title}</span>
                {#if info && info.state === "active" && info.rev > record.rev}
                  <span class="text-xs text-amber-400"
                    >{t("share.market.imported.newer", { rev: info.rev })}</span
                  >
                {:else if gone}
                  <span class="text-muted-foreground text-xs"
                    >{t("share.market.imported.gone")}</span
                  >
                {/if}
              </div>
              <p class="text-muted-foreground text-xs">
                {t("share.market.imported.meta", {
                  author: record.author,
                  rev: record.rev,
                  date: formatDateTime(record.importedAt, {
                    dateStyle: "medium",
                  }),
                })}
              </p>
            </div>
            <div class="flex gap-1.5">
              {#if info && info.state === "active" && info.rev > record.rev}
                <Button size="sm" onclick={() => onupdate(record)}
                  >{t("share.market.imported.viewUpdate")}</Button
                >
              {:else if !gone}
                <Button
                  size="sm"
                  variant="outline"
                  onclick={() => onopen(record.code)}
                >
                  {t("share.market.imported.open")}
                </Button>
              {/if}
              <Button
                size="sm"
                variant="ghost"
                onclick={() =>
                  removeShareImport(record.listingId, record.loadoutId)}
              >
                {t("share.market.imported.remove")}
              </Button>
            </div>
          </li>
        {/each}
      </ul>
    </details>
  {/each}
</section>
