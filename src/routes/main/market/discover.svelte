<script lang="ts">
  /**
   * @file The public market: approved shares filtered by spec (any by
   * default), language (any by default), area and keywords, sorted, paged with "show more". A card shows
   * the share's first screenshot; opening it goes to the details page.
   */
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import HeartIcon from "virtual:icons/lucide/heart";
  import PackageIcon from "virtual:icons/lucide/package";
  import SearchIcon from "virtual:icons/lucide/search";
  import XIcon from "virtual:icons/lucide/x";
  import { commands, type MarketCard } from "$lib/bindings";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Skeleton } from "$lib/components/ui/skeleton";
  import { talentStageOptions } from "$lib/config/talent-stages";
  import { formatDateTime, t, type AppLocale, type MessageKey } from "$lib/i18n/index.svelte";
  import { APP_LOCALES, LOCALE_NATIVE_NAMES } from "$lib/i18n/locales";
  import { activeLoadout } from "$lib/loadouts.svelte.js";
  import { SETTINGS } from "$lib/settings-store";
  import { specLabel } from "$lib/share/names";
  import {
    appendCards,
    authorLabel,
    blobUrl,
    compareAppVersions,
    MARKET_DOMAINS,
    marketErrorText,
  } from "$lib/share/market";
  import { likeOf, rememberLikes, toggleLike } from "$lib/share/likes.svelte";
  import { marketBlobBase } from "$lib/share/market-info.svelte";
  import { liveSceneStore } from "$lib/stores/live-topics.svelte";

  let {
    onopen,
    query = $bindable(""),
  }: { onopen: (code: string) => void; query?: string } = $props();

  const SORTS = ["hot", "new", "imports", "likes"] as const;
  const SEARCH_DELAY_MS = 300;

  /** The detected spec, else the one the current loadout is for. */
  const currentSpec = $derived(
    liveSceneStore.data?.localTalentStageCfgId ?? activeLoadout()?.linkedTalentStageCfgId ?? null,
  );

  /** `any` (the default) shows every spec; `current` follows the detected one. */
  let specMode = $state<"current" | "any" | number>("any");
  /** Empty: every language. */
  let language = $state<AppLocale | "">("");
  let domain = $state("");
  let sort = $state<(typeof SORTS)[number]>("hot");
  let cards = $state.raw<MarketCard[]>([]);
  let nextOffset = $state<number | null>(null);
  let loading = $state(false);
  let error = $state<string | null>(null);
  /** Ignores answers to superseded searches. */
  let generation = 0;

  const specCfgId = $derived(
    specMode === "any" ? null : specMode === "current" ? currentSpec : specMode,
  );
  const appVersion = $derived(SETTINGS.appVersion.state.value);
  /** Anything narrows the list, so "nothing found" can offer to clear it. */
  const filtered = $derived(
    query.trim() !== "" || specMode !== "any" || language !== "" || domain !== "",
  );
  const blobBase = $derived(marketBlobBase());

  async function load(offset: number) {
    const mine = ++generation;
    loading = true;
    try {
      const result = await commands.marketBrowse({
        q: query,
        specCfgId,
        domain: domain || null,
        language: language || null,
        sort,
        offset,
      });
      if (mine !== generation) return;
      if (result.status === "error") {
        error = marketErrorText(result.error);
        return;
      }
      error = null;
      cards = offset === 0 ? result.data.items : appendCards(cards, result.data.items);
      rememberLikes(result.data.items);
      nextOffset = result.data.nextOffset;
    } finally {
      if (mine === generation) loading = false;
    }
  }

  // Filters reload at once; typing waits a moment.
  $effect(() => {
    void specCfgId;
    void language;
    void domain;
    void sort;
    untrack(() => void load(0));
  });
  let typed = false;
  $effect(() => {
    void query;
    if (!typed) {
      typed = true;
      return;
    }
    const timer = setTimeout(() => untrack(() => void load(0)), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  });

  function clearFilters() {
    query = "";
    specMode = "any";
    language = "";
    domain = "";
  }

  function setSpec(value: string) {
    specMode = value === "current" || value === "any" ? value : Number(value);
  }

  function likeOfCard(card: MarketCard) {
    return likeOf(card.id, { likes: card.likes, liked: card.liked === true });
  }

  async function like(card: MarketCard) {
    const error = await toggleLike(card.id, likeOfCard(card));
    if (error) toast.error(marketErrorText(error));
  }
</script>

<section class="space-y-3">
  <div class="flex flex-wrap items-center gap-2">
    <div class="relative min-w-56 flex-1">
      <SearchIcon
        class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2"
        aria-hidden="true"
      />
      <Input
        class="pr-8 pl-8"
        bind:value={query}
        maxlength={64}
        placeholder={t("share.market.discover.search")}
        aria-label={t("share.market.discover.search")}
      />
      {#if query}
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded focus-visible:ring-2 focus-visible:outline-none"
          aria-label={t("share.market.discover.clearSearch")}
          onclick={() => (query = "")}
        >
          <XIcon class="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      {/if}
    </div>
    <select
      class="h-9 px-2 text-sm"
      value={String(specMode)}
      onchange={(event) => setSpec(event.currentTarget.value)}
      aria-label={t("share.market.spec.label")}
    >
      <option value="any">{t("share.market.discover.specAny")}</option>
      <option value="current">
        {currentSpec != null
          ? t("share.market.discover.specCurrent", { name: specLabel(currentSpec) })
          : t("share.market.discover.specUnknown")}
      </option>
      {#each talentStageOptions() as option (option.cfgId)}
        <option value={String(option.cfgId)}>{specLabel(option.cfgId)}</option>
      {/each}
    </select>
    <select
      class="h-9 px-2 text-sm"
      bind:value={language}
      aria-label={t("share.market.language.label")}
    >
      <option value="">{t("share.market.discover.languageAny")}</option>
      {#each APP_LOCALES as id (id)}
        <option value={id}>{LOCALE_NATIVE_NAMES[id]}</option>
      {/each}
    </select>
    <select
      class="h-9 px-2 text-sm"
      bind:value={domain}
      aria-label={t("share.market.discover.domain")}
    >
      <option value="">{t("share.market.discover.domainAll")}</option>
      {#each MARKET_DOMAINS as id (id)}
        <option value={id}>{t(`share.section.${id}` as MessageKey)}</option>
      {/each}
    </select>
    <select
      class="h-9 px-2 text-sm"
      bind:value={sort}
      aria-label={t("share.market.discover.sort")}
    >
      {#each SORTS as id (id)}
        <option value={id}>{t(`share.market.discover.sortBy.${id}`)}</option>
      {/each}
    </select>
  </div>

  {#if error}
    <div class="flex items-center gap-2 text-sm" role="alert">
      <span class="text-destructive">{error}</span>
      <Button size="sm" variant="outline" onclick={() => void load(0)}>{t("share.market.discover.retry")}</Button>
    </div>
  {:else if !loading && cards.length === 0}
    <div class="border-border/60 flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
      <p class="text-muted-foreground text-sm">
        {filtered ? t("share.market.discover.empty") : t("share.market.discover.none")}
      </p>
      {#if filtered}
        <Button size="sm" variant="outline" onclick={clearFilters}>{t("share.market.discover.clearFilters")}</Button>
      {/if}
    </div>
  {/if}

  <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy={loading}>
    {#if loading && cards.length === 0}
      {#each [0, 1, 2, 3] as index (index)}
        <div class="border-border/60 space-y-2 rounded-lg border p-3" aria-hidden="true">
          <Skeleton class="aspect-video w-full" />
          <Skeleton class="h-4 w-2/3" />
          <Skeleton class="h-3 w-1/2" />
        </div>
      {/each}
    {/if}
    {#each cards as card (card.id)}
      <article
        class="border-border/60 bg-card/40 hover:border-primary/50 focus-within:border-primary/50 flex flex-col gap-1.5 overflow-hidden rounded-lg border transition-colors"
      >
        <button
          type="button"
          class="focus-visible:ring-ring flex cursor-pointer flex-col gap-1.5 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
          onclick={() => onopen(card.code)}
        >
          <!-- The same media slot for every card keeps the grid aligned with or without a cover. -->
          <div class="bg-muted/30 flex aspect-video w-full items-center justify-center overflow-hidden">
            {#if card.cover && blobBase}
              <img
                src={blobUrl(blobBase, card.cover.thumb)}
                alt=""
                loading="lazy"
                width={card.cover.width}
                height={card.cover.height}
                class="h-full w-full object-cover"
              />
            {:else}
              <PackageIcon class="text-muted-foreground/40 h-8 w-8" aria-hidden="true" />
            {/if}
          </div>
          <div class="flex flex-col gap-1.5 px-3">
            <div class="flex items-baseline justify-between gap-2">
              <span class="text-foreground truncate font-medium" title={card.title}>{card.title}</span>
              <span class="text-muted-foreground shrink-0 text-xs tabular-nums">v{card.rev}</span>
            </div>
            <span class="text-muted-foreground text-xs">
              {authorLabel(card)} · {t("share.market.discover.updated", {
                date: formatDateTime(card.updatedAt * 1000, { dateStyle: "medium" }),
              })}
              {#if card.specCfgId != null}· {specLabel(card.specCfgId)}{/if}
              · {LOCALE_NATIVE_NAMES[card.language]}
            </span>
            {#if card.summary}
              <p class="text-muted-foreground line-clamp-2 text-xs">{card.summary}</p>
            {/if}
          </div>
        </button>
        {#if card.tags.length > 0}
          <div class="flex flex-wrap gap-1 px-3">
            {#each card.tags as tag (tag)}
              <button
                type="button"
                class="bg-muted/50 hover:bg-muted focus-visible:ring-ring rounded px-1.5 py-0.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
                onclick={() => (query = tag)}>{tag}</button
              >
            {/each}
          </div>
        {/if}
        <div class="text-muted-foreground mt-auto flex items-center gap-3 px-3 pt-1 pb-2 text-xs tabular-nums">
          <span>{t("share.market.discover.imports", { count: card.imports })}</span>
          <button
            type="button"
            class="hover:text-foreground focus-visible:ring-ring -mx-1.5 flex min-h-6 items-center gap-1 rounded px-1.5 focus-visible:ring-2 focus-visible:outline-none"
            class:text-rose-400={likeOfCard(card).liked}
            aria-pressed={likeOfCard(card).liked}
            aria-label={t("share.market.discover.like")}
            onclick={() => void like(card)}
          >
            <HeartIcon class="h-3.5 w-3.5" aria-hidden="true" />{likeOfCard(card).likes}
          </button>
          {#if appVersion && compareAppVersions(card.minApp, appVersion) > 0}
            <span class="text-amber-400">{t("share.market.discover.needsUpdate")}</span>
          {/if}
        </div>
      </article>
    {/each}
  </div>

  {#if nextOffset != null}
    <div class="flex justify-center">
      <Button variant="outline" disabled={loading} onclick={() => void load(nextOffset ?? 0)}>
        {loading ? t("share.market.discover.loadingMore") : t("share.market.discover.more")}
      </Button>
    </div>
  {/if}
</section>
