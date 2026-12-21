<script lang="ts">
  /**
   * A share's details page: screenshots, what it holds (compared with the
   * loadout it would go into), what its voice lines say, the author's attached
   * audio to listen to, and the way into the import wizard. Opened from a
   * market card, a share code, or an earlier import that has a newer version
   * (`update`).
   *
   * Wide windows keep the decision (import, who made it, which version) in a
   * column that stays in view while the player scrolls the content; narrow
   * ones show it first.
   */
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import ArrowLeftIcon from "virtual:icons/lucide/arrow-left";
  import ChevronLeftIcon from "virtual:icons/lucide/chevron-left";
  import ChevronRightIcon from "virtual:icons/lucide/chevron-right";
  import FlagIcon from "virtual:icons/lucide/flag";
  import HeartIcon from "virtual:icons/lucide/heart";
  import PlayIcon from "virtual:icons/lucide/play";
  import SquareIcon from "virtual:icons/lucide/square";
  import { commands, type MarketListing } from "$lib/bindings";
  import ItemTree from "$lib/components/share/ItemTree.svelte";
  import { Button } from "$lib/components/ui/button";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Input } from "$lib/components/ui/input";
  import { Skeleton } from "$lib/components/ui/skeleton";
  import { currentLayoutFrame } from "$lib/hud-layout/local-frame";
  import { formatDateTime, getLocale, t } from "$lib/i18n/index.svelte";
  import { LOCALE_NATIVE_NAMES } from "$lib/i18n/locales";
  import { activeLoadout, findLoadout } from "$lib/loadouts.svelte.js";
  import { SETTINGS } from "$lib/settings-store";
  import type { ImportTarget } from "$lib/share/commit";
  import type { ShareImportRecord } from "$lib/share/imports";
  import { findShareImport, shareImports } from "$lib/share/imports.svelte";
  import {
    authorLabel,
    blobUrl,
    compareAppVersions,
    formatBytes,
    marketErrorText,
  } from "$lib/share/market";
  import { likeOf, toggleLike } from "$lib/share/likes.svelte";
  import { marketBlobBase } from "$lib/share/market-info.svelte";
  import { specLabel } from "$lib/share/names";
  import {
    forTargetFrame,
    openBundle,
    planFor,
    type OpenedBundle,
    type OpenedShare,
  } from "$lib/share/session";
  import { buildTree, planItems } from "$lib/share/tree";
  import { shareVoiceLines } from "$lib/share/voice-lines";
  import { localeForVoiceLanguage } from "$lib/voice/voice-language";
  import { buildVoiceBindingView } from "$lib/voice/view";

  const REPORT_REASONS = ["abuse", "copyright", "broken", "other"] as const;
  /** Voice lines shown before "show all" (long shares have dozens). */
  const VOICE_PREVIEW_COUNT = 8;
  const NONE = new Set<string>();

  let {
    code,
    update = null,
    onback,
    onsearch,
    onimport,
  }: {
    code: string;
    /** An earlier import of this share, to update in place. */
    update?: ShareImportRecord | null;
    onback: () => void;
    /** A tag was clicked: search the market for it. */
    onsearch: (text: string) => void;
    /** Opens the import wizard for this share. */
    /** Opens the import wizard on the bundle this page opened. */
    onimport: (share: OpenedShare, update: ShareImportRecord | null) => void;
  } = $props();

  let listing = $state.raw<MarketListing | null>(null);
  /** The bundle without its clips' bytes (enough to list it). */
  let opened = $state.raw<OpenedBundle | null>(null);
  let loadError = $state<string | null>(null);
  let busy = $state(false);
  /** The screenshot shown large, and the one opened full size (`null`: closed). */
  let imageIndex = $state(0);
  let zoomed = $state<number | null>(null);
  let reporting = $state(false);
  let reportReason = $state<(typeof REPORT_REASONS)[number]>("abuse");
  let reportDetail = $state("");
  const likes = $derived(
    listing ? likeOf(listing.id, { likes: listing.likes, liked: false }) : null,
  );
  let showAllVoice = $state(false);
  /** The author's clip playing. */
  let playing = $state<string | null>(null);
  let player: HTMLAudioElement | null = null;

  const blobBase = $derived(marketBlobBase());
  /** The earlier import as it is now: an update or a skip moves it on. */
  const record = $derived(
    update ? findShareImport(update.listingId, update.loadoutId) : null,
  );
  const destinations = $derived(
    shareImports()
      .filter((r) => r.listingId === listing?.id)
      .flatMap((r) => {
        const loadout = findLoadout(r.loadoutId);
        return loadout ? [loadout.name] : [];
      }),
  );
  /** The contents are compared with the loadout an import would go into by default. */
  const target = $derived.by<ImportTarget | null>(() => {
    if (record && findLoadout(record.loadoutId))
      return { mode: "merge", loadoutId: record.loadoutId };
    const current = activeLoadout();
    return current ? { mode: "merge", loadoutId: current.id } : { mode: "new" };
  });
  const plan = $derived.by(() => {
    if (!opened || !target) return null;
    const record =
      listing && target.mode === "merge"
        ? findShareImport(listing.id, target.loadoutId)
        : null;
    return planFor(forTargetFrame(opened, target), target, record);
  });
  const sections = $derived(plan ? buildTree(planItems(plan.rows)) : []);
  const voiceLines = $derived(
    opened
      ? shareVoiceLines(
          opened.unpacked.source,
          buildVoiceBindingView(),
          opened.read.bundle.assets,
        )
      : [],
  );
  const shownVoice = $derived(
    showAllVoice ? voiceLines : voiceLines.slice(0, VOICE_PREVIEW_COUNT),
  );
  const clips = $derived(opened?.read.bundle.assets ?? []);
  const images = $derived(listing?.images ?? []);
  const main = $derived(
    images[Math.min(imageIndex, images.length - 1)] ?? null,
  );
  const zoomedImage = $derived(
    zoomed === null ? null : (images[zoomed] ?? null),
  );
  const needsUpdate = $derived.by(() => {
    const app = SETTINGS.appVersion.state.value;
    return !!listing && !!app && compareAppVersions(listing.minApp, app) > 0;
  });
  const newer = $derived(!!listing && !!record && listing.rev > record.rev);

  $effect(() => {
    const wanted = code;
    untrack(() => void load(wanted));
    return () => stopClip();
  });

  async function lookup(wanted: string): Promise<MarketListing | null> {
    const result = await commands.marketLookup(wanted);
    if (result.status === "error") {
      loadError = marketErrorText(result.error);
      return null;
    }
    return result.data;
  }

  async function load(wanted: string) {
    listing = null;
    opened = null;
    loadError = null;
    imageIndex = 0;
    showAllVoice = false;
    let found = await lookup(wanted);
    if (!found || wanted !== code) return;
    listing = found;
    let text = await commands.marketOpen(found.bundleSha);
    // A new version was published meanwhile: its predecessor's files are gone.
    if (text.status === "error" && text.error.status === 404) {
      found = await lookup(wanted);
      if (!found || wanted !== code) return;
      listing = found;
      text = await commands.marketOpen(found.bundleSha);
    }
    if (wanted !== code) return;
    if (text.status === "error") {
      loadError = marketErrorText(text.error);
      return;
    }
    const result = openBundle(text.data, "market", await currentLayoutFrame());
    if (wanted !== code) return;
    if (!("unpacked" in result)) {
      loadError = t(`share.import.error.${result.error}`);
      return;
    }
    opened = result;
  }

  async function like() {
    if (!listing || !likes) return;
    const error = await toggleLike(listing.id, likes);
    if (error) toast.error(marketErrorText(error));
  }

  async function report() {
    if (!listing) return;
    busy = true;
    try {
      const result = await commands.marketReport(
        listing.id,
        reportReason,
        reportDetail.trim(),
      );
      if (result.status === "error") {
        toast.error(marketErrorText(result.error));
        return;
      }
      toast.success(t("share.market.report.sent"));
      reporting = false;
      reportDetail = "";
    } finally {
      busy = false;
    }
  }

  function stopClip() {
    player?.pause();
    player = null;
    playing = null;
  }

  /** Plays the author's clip from the server; again stops it. */
  function toggleClip(sha: string) {
    const wasPlaying = playing === sha;
    stopClip();
    if (wasPlaying) return;
    const audio = new Audio(blobUrl(blobBase, sha));
    audio.onended = () => {
      if (player === audio) stopClip();
    };
    player = audio;
    playing = sha;
    void audio.play().catch(() => {
      if (player === audio) stopClip();
      toast.error(t("share.market.detail.playFailed"));
    });
  }

  function step(by: number) {
    if (zoomed === null || images.length === 0) return;
    zoomed = (zoomed + by + images.length) % images.length;
  }
</script>

<section class="space-y-4">
  <div class="flex flex-wrap items-center gap-2">
    <Button variant="ghost" size="sm" onclick={onback}>
      <ArrowLeftIcon class="h-4 w-4" aria-hidden="true" />
      {t("share.market.detail.back")}
    </Button>
    {#if listing}
      <span class="text-muted-foreground font-mono text-xs"
        >{listing.displayCode}</span
      >
    {/if}
  </div>

  {#if loadError}
    <div class="flex items-center gap-2 text-sm" role="alert">
      <span class="text-destructive">{loadError}</span>
      <Button size="sm" variant="outline" onclick={() => void load(code)}
        >{t("share.market.discover.retry")}</Button
      >
    </div>
  {:else if !listing}
    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]" aria-busy="true">
      <span class="sr-only">{t("share.market.detail.loading")}</span>
      <div class="space-y-3" aria-hidden="true">
        <Skeleton class="h-6 w-1/2" />
        <Skeleton class="aspect-video w-full max-w-3xl" />
        <Skeleton class="h-4 w-3/4" />
      </div>
      <Skeleton class="h-40 w-full" aria-hidden="true" />
    </div>
  {:else}
    <header class="space-y-1.5">
      <h2 class="text-foreground text-lg font-semibold">{listing.title}</h2>
      {#if listing.tags.length > 0}
        <div class="flex flex-wrap gap-1">
          {#each listing.tags as tag (tag)}
            <button
              type="button"
              class="bg-muted/50 hover:bg-muted focus-visible:ring-ring rounded px-1.5 py-0.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
              onclick={() => onsearch(tag)}>{tag}</button
            >
          {/each}
        </div>
      {/if}
      {#if needsUpdate}
        <p class="text-xs text-amber-400">
          {t("share.market.discover.needsUpdate")}
        </p>
      {/if}
    </header>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <aside class="space-y-3 lg:sticky lg:top-4 lg:order-2 lg:self-start">
        <div
          class="border-border/60 bg-card/40 space-y-3 rounded-lg border p-3"
        >
          {#if newer && record}
            <p class="text-sm text-amber-400">
              {t("share.market.imported.updateFrom", {
                from: record.rev,
                to: listing.rev,
              })}
            </p>
          {/if}
          <Button
            class="w-full"
            disabled={!opened}
            onclick={() =>
              listing && opened && onimport({ listing, opened }, record)}
          >
            {newer
              ? t("share.market.detail.importUpdate")
              : t("share.market.detail.import")}
          </Button>
          <p class="text-muted-foreground text-xs">
            {t("share.market.detail.importHint")}
          </p>
          {#if destinations.length}
            <p class="text-muted-foreground break-words text-xs">
              {t("share.market.imported.loadout", {
                name: new Intl.ListFormat(getLocale()).format(destinations),
              })}
            </p>
          {/if}
        </div>

        <dl
          class="border-border/60 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg border p-3 text-xs"
        >
          <dt class="text-muted-foreground">
            {t("share.market.detail.author")}
          </dt>
          <dd class="text-foreground truncate">{authorLabel(listing)}</dd>
          <dt class="text-muted-foreground">
            {t("share.market.detail.version")}
          </dt>
          <dd class="text-foreground tabular-nums">
            v{listing.rev} · {formatDateTime(listing.updatedAt * 1000, {
              dateStyle: "medium",
            })}
          </dd>
          <dt class="text-muted-foreground">{t("share.market.spec.label")}</dt>
          <dd class="text-foreground">
            {listing.specCfgId != null
              ? specLabel(listing.specCfgId)
              : t("share.market.spec.general")}
          </dd>
          <dt class="text-muted-foreground">
            {t("share.market.language.label")}
          </dt>
          <dd class="text-foreground">
            {LOCALE_NATIVE_NAMES[listing.language]}
          </dd>
          <dt class="text-muted-foreground">
            {t("share.market.detail.importCount")}
          </dt>
          <dd class="text-foreground tabular-nums">{listing.imports}</dd>
        </dl>

        <div class="flex flex-wrap items-center gap-2 text-xs">
          {#if likes}
            <Button
              size="sm"
              variant="ghost"
              class={likes.liked ? "text-rose-400" : ""}
              aria-pressed={likes.liked}
              aria-label={t("share.market.discover.like")}
              onclick={() => void like()}
            >
              <HeartIcon class="h-3.5 w-3.5" aria-hidden="true" />
              <span class="tabular-nums">{likes.likes}</span>
            </Button>
          {/if}
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={reporting}
            onclick={() => (reporting = !reporting)}
          >
            <FlagIcon class="h-3.5 w-3.5" aria-hidden="true" />
            {t("share.market.report.button")}
          </Button>
        </div>
        {#if reporting}
          <div class="space-y-2 text-xs">
            <select
              class="w-full px-2 py-1 text-sm"
              aria-label={t("share.market.report.button")}
              bind:value={reportReason}
            >
              {#each REPORT_REASONS as reason (reason)}
                <option value={reason}
                  >{t(`share.market.report.reason.${reason}`)}</option
                >
              {/each}
            </select>
            <Input
              class="h-8"
              maxlength={500}
              bind:value={reportDetail}
              placeholder={t("share.market.report.detail")}
              aria-label={t("share.market.report.detail")}
            />
            <Button
              size="sm"
              variant="destructive"
              disabled={busy}
              onclick={report}
            >
              {t("share.market.report.submit")}
            </Button>
          </div>
        {/if}
      </aside>

      <div class="min-w-0 space-y-5 lg:order-1">
        {#if main}
          <div class="space-y-2">
            <button
              type="button"
              class="border-border/60 bg-muted/30 focus-visible:ring-ring block w-full cursor-zoom-in overflow-hidden rounded-lg border focus-visible:ring-2 focus-visible:outline-none"
              onclick={() => (zoomed = Math.min(imageIndex, images.length - 1))}
              aria-label={t("share.market.images.enlarge")}
            >
              <img
                src={blobUrl(blobBase, main.full)}
                alt={listing.title}
                width={main.width}
                height={main.height}
                class="h-auto max-h-[420px] w-full object-contain"
              />
            </button>
            {#if images.length > 1}
              <div class="flex gap-2">
                {#each images as image, index (image.full)}
                  <button
                    type="button"
                    class="focus-visible:ring-ring overflow-hidden rounded border focus-visible:ring-2 focus-visible:outline-none {index ===
                    imageIndex
                      ? 'border-primary'
                      : 'border-border/60 opacity-70 hover:opacity-100'}"
                    aria-label={t("share.market.detail.imageOf", {
                      index: index + 1,
                      total: images.length,
                    })}
                    aria-current={index === imageIndex}
                    onclick={() => (imageIndex = index)}
                  >
                    <img
                      src={blobUrl(blobBase, image.thumb)}
                      alt=""
                      class="h-14 w-auto"
                      loading="lazy"
                    />
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/if}

        {#if listing.summary}
          <p class="text-foreground max-w-prose text-sm whitespace-pre-line">
            {listing.summary}
          </p>
        {/if}
        {#if listing.changelog}
          <p class="text-muted-foreground text-xs">
            {t("share.market.lookup.changelog", { text: listing.changelog })}
          </p>
        {/if}

        {#if voiceLines.length > 0 || clips.length > 0}
          <section class="space-y-2" aria-labelledby="share-voice">
            <h3 id="share-voice" class="text-foreground text-sm font-semibold">
              {t("share.market.detail.voice", { count: voiceLines.length })}
            </h3>
            <p class="text-muted-foreground text-xs">
              {t("share.market.detail.voiceHint")}
            </p>
            {#if voiceLines.length > 0}
              <ul
                class="divide-border/40 border-border/60 divide-y rounded-lg border"
              >
                {#each shownVoice as line (line.id)}
                  <li class="flex items-baseline gap-3 px-3 py-1.5 text-sm">
                    <span
                      class="text-muted-foreground w-44 shrink-0 truncate text-xs"
                      title={line.subjectLabel}
                    >
                      {line.subjectLabel} · {t(line.eventLabelKey)}
                    </span>
                    <span
                      class="text-foreground min-w-0 flex-1"
                      style:overflow-wrap="anywhere"
                    >
                      {#if line.language}
                        <span class="text-muted-foreground mr-1 text-xs"
                          >{LOCALE_NATIVE_NAMES[
                            localeForVoiceLanguage(line.language)
                          ]}</span
                        >
                      {/if}
                      {line.text || "—"}
                    </span>
                  </li>
                {/each}
              </ul>
              {#if voiceLines.length > VOICE_PREVIEW_COUNT}
                <Button
                  size="sm"
                  variant="ghost"
                  onclick={() => (showAllVoice = !showAllVoice)}
                >
                  {showAllVoice
                    ? t("share.market.detail.showLessVoice")
                    : t("share.market.detail.showAllVoice", {
                        count: voiceLines.length,
                      })}
                </Button>
              {/if}
            {/if}
            {#if clips.length > 0}
              <h4 class="text-foreground pt-1 text-xs font-semibold">
                {t("share.market.detail.clips", { count: clips.length })}
              </h4>
              <ul
                class="divide-border/40 border-border/60 divide-y rounded-lg border"
              >
                {#each clips as clip (clip.id)}
                  <li class="flex items-center gap-3 px-3 py-1.5 text-sm">
                    <span class="text-foreground min-w-0 flex-1 truncate"
                      >{clip.name || clip.fileName}</span
                    >
                    <span class="text-muted-foreground text-xs tabular-nums"
                      >{formatBytes(clip.bytes)}</span
                    >
                    <Button
                      size="icon"
                      variant="ghost"
                      class="h-7 w-7"
                      aria-label={playing === clip.sha256
                        ? t("share.market.detail.stop")
                        : t("share.market.detail.play")}
                      aria-pressed={playing === clip.sha256}
                      disabled={!blobBase}
                      onclick={() => toggleClip(clip.sha256)}
                    >
                      {#if playing === clip.sha256}
                        <SquareIcon class="h-3.5 w-3.5" aria-hidden="true" />
                      {:else}
                        <PlayIcon class="h-3.5 w-3.5" aria-hidden="true" />
                      {/if}
                    </Button>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        {/if}

        <section class="space-y-2" aria-labelledby="share-contents">
          <h3 id="share-contents" class="text-foreground text-sm font-semibold">
            {t("share.market.detail.contents")}
          </h3>
          {#if plan}
            <ItemTree {sections} selected={NONE} readonly />
          {:else}
            <div class="space-y-2" aria-hidden="true">
              <Skeleton class="h-9 w-full" />
              <Skeleton class="h-9 w-full" />
            </div>
          {/if}
        </section>
      </div>
    </div>
  {/if}
</section>

<Dialog.Root
  open={zoomed !== null}
  onOpenChange={(next) => !next && (zoomed = null)}
>
  <Dialog.Content
    class="max-w-[min(96vw,1400px)] sm:max-w-[min(96vw,1400px)]"
    onkeydown={(event) => {
      if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "ArrowRight") step(1);
    }}
  >
    <Dialog.Header>
      <Dialog.Title>
        {listing?.title ?? ""}
        {#if images.length > 1 && zoomed !== null}
          <span
            class="text-muted-foreground ml-2 text-sm font-normal tabular-nums"
          >
            {t("share.market.detail.imageOf", {
              index: zoomed + 1,
              total: images.length,
            })}
          </span>
        {/if}
      </Dialog.Title>
    </Dialog.Header>
    {#if zoomedImage}
      <div class="relative">
        <img
          src={blobUrl(blobBase, zoomedImage.full)}
          alt={listing?.title ?? ""}
          class="max-h-[78vh] w-full object-contain"
        />
        {#if images.length > 1}
          <Button
            size="icon"
            variant="secondary"
            class="absolute top-1/2 left-2 -translate-y-1/2"
            aria-label={t("share.market.detail.prevImage")}
            onclick={() => step(-1)}
          >
            <ChevronLeftIcon class="h-5 w-5" aria-hidden="true" />
          </Button>
          <Button
            size="icon"
            variant="secondary"
            class="absolute top-1/2 right-2 -translate-y-1/2"
            aria-label={t("share.market.detail.nextImage")}
            onclick={() => step(1)}
          >
            <ChevronRightIcon class="h-5 w-5" aria-hidden="true" />
          </Button>
        {/if}
      </div>
    {/if}
  </Dialog.Content>
</Dialog.Root>
