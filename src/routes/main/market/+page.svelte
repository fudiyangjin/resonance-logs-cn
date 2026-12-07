<script lang="ts">
  import PageHeader from "$lib/components/page/PageHeader.svelte";
  /**
   * @file Share codes and the public market: open a code, browse public
   * shares (when the server runs the market), manage this install's shares,
   * and update shares imported before. A share opens on its details page;
   * the tabs stay mounted behind it, so going back keeps the list.
   */
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import Share2Icon from "virtual:icons/lucide/share-2";
  import UploadIcon from "virtual:icons/lucide/upload";
  import { commands, type LatestRev, type MarketListing } from "$lib/bindings";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import * as Tabs from "$lib/components/ui/tabs/index.js";
  import ImportDialog from "$lib/components/share/ImportDialog.svelte";
  import PublishDialog from "$lib/components/share/PublishDialog.svelte";
  import ShareDetail from "$lib/components/share/ShareDetail.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { activeLoadout } from "$lib/loadouts.svelte.js";
  import type { ShareImportRecord } from "$lib/share/imports";
  import { shareImports } from "$lib/share/imports.svelte";
  import { normalizeShareCode } from "$lib/share/market";
  import { loadMarketInfo, marketClosed } from "$lib/share/market-info.svelte";
  import type { OpenedShare } from "$lib/share/session";
  import Discover from "./discover.svelte";
  import Imported from "./imported.svelte";
  import Mine from "./mine.svelte";

  let codeInput = $state("");
  let preferredLoadout = $state<string | null>(null);
  /** The share whose details page is open. */
  let detail = $state.raw<{ code: string; update: ShareImportRecord | null } | null>(null);
  let query = $state("");
  let importShare = $state.raw<OpenedShare | null>(null);
  let importUpdate = $state.raw<ShareImportRecord | null>(null);
  let importOpen = $state(false);
  let publishOpen = $state(false);
  let revisionOf = $state.raw<MarketListing | null>(null);
  /** "Discover" first: it loads alongside the market info, and gives way
   * only when the server says the market is closed. */
  let tab = $state("discover");
  let mine: Mine | undefined = $state();
  let latest = $state.raw<ReadonlyMap<string, LatestRev>>(new Map());
  /** Listing ids the server answered about: one it has no row for is gone. */
  let asked = $state.raw<ReadonlySet<string>>(new Set());

  const updates = $derived(
    shareImports().filter((record) => {
      const info = latest.get(record.listingId);
      return info?.state === "active" && info.rev > record.rev;
    }).length,
  );

  onMount(() => {
    const params = new URLSearchParams(window.location.search);
    const code = normalizeShareCode(params.get("code") ?? "");
    if (code) {
      openShare(code);
      preferredLoadout = params.get("loadout");
    }
    void loadMarketInfo(true).then(() => {
      if (marketClosed() && tab === "discover") tab = "mine";
    });
  });

  // Asks about the imported shares not asked about yet: on opening the page,
  // and after each import.
  $effect(() => {
    const ids = [...new Set(shareImports().map((record) => record.listingId))].filter((id) => !asked.has(id));
    if (ids.length > 0) void checkUpdates(ids);
  });

  async function checkUpdates(ids: string[]) {
    const result = await commands.marketLatest(ids);
    if (result.status !== "ok") return;
    latest = new Map([...latest, ...result.data.map((row) => [row.id, row] as const)]);
    asked = new Set([...asked, ...ids]);
  }

  function openShare(code: string) {
    preferredLoadout = null;
    detail = { code, update: null };
  }

  function openCode(event: SubmitEvent) {
    event.preventDefault();
    const code = normalizeShareCode(codeInput);
    if (!code) {
      toast.error(t("share.market.error.invalid_code"));
      return;
    }
    openShare(code);
  }

  function openImport() {
    preferredLoadout = null;
    importUpdate = null;
    importShare = null;
    importOpen = true;
  }

  function openUpdate(record: ShareImportRecord) {
    detail = { code: record.code, update: record };
  }

  function openWizard(share: OpenedShare, update: ShareImportRecord | null) {
    importShare = share;
    importUpdate = update;
    importOpen = true;
  }

  function searchTag(tag: string) {
    detail = null;
    query = tag;
    tab = "discover";
  }

  function publishNew() {
    revisionOf = null;
    publishOpen = true;
  }

  function newVersion(listing: MarketListing) {
    revisionOf = listing;
    publishOpen = true;
  }
</script>

<ImportDialog bind:open={importOpen} share={importShare} update={importUpdate} {preferredLoadout} />
<PublishDialog
  bind:open={publishOpen}
  loadoutId={activeLoadout()?.id ?? null}
  {revisionOf}
  onpublished={() => void mine?.refresh()}
/>

{#if detail}
  <ShareDetail
    code={detail.code}
    update={detail.update}
    onback={() => (detail = null)}
    onsearch={searchTag}
    onimport={openWizard}
  />
{/if}

<div class="space-y-6" class:hidden={detail !== null}>
  <PageHeader
    icon={Share2Icon}
    title={t("share.market.page.title")}
    description={t("share.market.page.description")}
  >
    {#snippet actions()}
      <Button variant="outline" onclick={openImport}>
        <UploadIcon class="h-4 w-4" />
        {t("share.market.page.importFile")}
      </Button>
      <Button onclick={publishNew}>
        <Share2Icon class="h-4 w-4" />
        {t("share.market.page.publish")}
      </Button>
    {/snippet}
  </PageHeader>

  <section class="border-border/60 bg-card/40 space-y-2 rounded-lg border px-4 py-3">
    <h2 class="text-foreground text-base font-semibold">{t("share.market.page.openTitle")}</h2>
    <form class="flex max-w-xl gap-2" onsubmit={openCode}>
      <Input
        bind:value={codeInput}
        placeholder={t("share.market.lookup.placeholder")}
        class="font-mono"
        autocomplete="off"
      />
      <Button type="submit" disabled={!codeInput.trim()}>{t("share.market.lookup.button")}</Button>
    </form>
    <p class="text-muted-foreground text-xs">{t("share.market.page.openHint")}</p>
  </section>

  <Tabs.Root bind:value={tab}>
    <Tabs.List>
      {#if !marketClosed()}
        <Tabs.Trigger value="discover">{t("share.market.tabs.discover")}</Tabs.Trigger>
      {/if}
      <Tabs.Trigger value="mine">{t("share.market.tabs.mine")}</Tabs.Trigger>
      <Tabs.Trigger value="imported">
        {t("share.market.tabs.imported")}
        {#if updates > 0}
          <span class="bg-primary text-primary-foreground ml-1 rounded-full px-1.5 text-[10px]">{updates}</span>
        {/if}
      </Tabs.Trigger>
    </Tabs.List>
    {#if !marketClosed()}
      <Tabs.Content value="discover">
        <Discover bind:query onopen={openShare} />
      </Tabs.Content>
    {/if}
    <Tabs.Content value="mine">
      <Mine bind:this={mine} onnewversion={newVersion} onpublish={publishNew} />
    </Tabs.Content>
    <Tabs.Content value="imported">
      <Imported
        {latest}
        {asked}
        onupdate={openUpdate}
        onopen={openShare}
        ondiscover={marketClosed() ? null : () => (tab = "discover")}
      />
    </Tabs.Content>
  </Tabs.Root>
</div>
