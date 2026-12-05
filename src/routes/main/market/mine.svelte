<script lang="ts">
  /**
   * @file The shares this install published: status (share code only, in
   * review, public, rejected, taken down), copy, new version, edit (with the
   * screenshots of a public share), make public or unlisted, delete; and the
   * author nickname.
   */
  import { onMount } from "svelte";
  import { writeText } from "@tauri-apps/plugin-clipboard-manager";
  import { toast } from "svelte-sonner";
  import CircleCheckIcon from "virtual:icons/lucide/circle-check";
  import ClockIcon from "virtual:icons/lucide/clock";
  import EllipsisIcon from "virtual:icons/lucide/ellipsis";
  import Link2Icon from "virtual:icons/lucide/link-2";
  import RefreshCwIcon from "virtual:icons/lucide/refresh-cw";
  import TriangleAlertIcon from "virtual:icons/lucide/triangle-alert";
  import { goto } from "$app/navigation";
  import { commands, type MarketListing } from "$lib/bindings";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import { Skeleton } from "$lib/components/ui/skeleton";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import ImageEditor, { type EditorImage } from "$lib/components/share/ImageEditor.svelte";
  import TagInput from "$lib/components/share/TagInput.svelte";
  import { formatDateTime, t, type AppLocale } from "$lib/i18n/index.svelte";
  import { APP_LOCALES, LOCALE_NATIVE_NAMES } from "$lib/i18n/locales";
  import { activeLoadout } from "$lib/loadouts.svelte.js";
  import { specLabel } from "$lib/share/names";
  import { blobUrl, MAX_NICKNAME, marketErrorText } from "$lib/share/market";
  import { marketBlobBase, marketPublic } from "$lib/share/market-info.svelte";

  let {
    onnewversion,
    onpublish,
  }: {
    onnewversion: (listing: MarketListing) => void;
    /** Starts sharing the current loadout (the empty list's way forward). */
    onpublish: () => void;
  } = $props();

  const STATUS_ICON = {
    ok: CircleCheckIcon,
    pending: ClockIcon,
    warn: TriangleAlertIcon,
    muted: Link2Icon,
  } as const;

  let mine = $state.raw<MarketListing[]>([]);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let editingId = $state<string | null>(null);
  let editTitle = $state("");
  let editSummary = $state("");
  let editTags = $state<string[]>([]);
  let editSpec = $state<number | null>(null);
  let editLanguage = $state<AppLocale>("zh-CN");
  let editImages = $state<EditorImage[]>([]);
  let editUploading = $state(false);
  let deleteTarget = $state.raw<MarketListing | null>(null);
  let confirmOpen = $state(false);
  let busy = $state(false);
  let nickname = $state("");
  let savedNickname = $state("");
  let authorId = $state<string | null>(null);

  onMount(() => {
    void refresh();
    void commands.marketProfile().then((result) => {
      if (result.status !== "ok") return;
      authorId = result.data.author;
      nickname = savedNickname = result.data.nickname ?? "";
    });
  });

  export async function refresh() {
    loading = true;
    try {
      const result = await commands.marketMine();
      if (result.status === "error") {
        loadError = marketErrorText(result.error);
        return;
      }
      mine = result.data;
      loadError = null;
    } finally {
      loading = false;
    }
  }

  /** The share's state in words, with a tone and icon so it never rests on color alone. */
  function status(listing: MarketListing): { text: string; tone: keyof typeof STATUS_ICON } {
    if (listing.state === "hidden") {
      return {
        text: t("share.market.status.hidden", { note: listing.stateNote ?? "" }),
        tone: "warn",
      };
    }
    if (listing.visibility === "public") {
      return listing.review === "approved"
        ? { text: t("share.market.status.approved"), tone: "ok" }
        : { text: t("share.market.status.pending"), tone: "pending" };
    }
    if (listing.review === "rejected") {
      return {
        text: t("share.market.status.rejected", { note: listing.reviewNote ?? "" }),
        tone: "warn",
      };
    }
    return { text: t("share.market.status.unlisted"), tone: "muted" };
  }

  /** Specs an author can list a share for: its own, the current loadout's. */
  function specOptions(listing: MarketListing): number[] {
    const ids = [listing.specCfgId, activeLoadout()?.linkedTalentStageCfgId ?? null];
    return [...new Set(ids.filter((id): id is number => id != null))];
  }

  async function copy(text: string, message: string) {
    try {
      await writeText(text);
      toast.success(message);
    } catch {
      toast.error(t("share.market.copyFailed"));
    }
  }

  function startEdit(listing: MarketListing) {
    editingId = listing.id;
    editTitle = listing.title;
    editSummary = listing.summary;
    editTags = [...listing.tags];
    editSpec = listing.specCfgId;
    editLanguage = listing.language;
    editImages = listing.images.map((image) => ({
      ref: { full: image.full, thumb: image.thumb },
      url: blobUrl(marketBlobBase(), image.thumb),
    }));
  }

  async function save(listing: MarketListing, visibility: string | null, message?: string) {
    busy = true;
    try {
      const editing = editingId === listing.id;
      const pictures = editImages.map((image) => image.ref);
      const picturesChanged =
        pictures.length !== listing.images.length ||
        pictures.some(
          (ref, i) => ref.full !== listing.images[i]?.full || ref.thumb !== listing.images[i]?.thumb,
        );
      const result = await commands.marketEdit(listing.id, {
        title: editing ? editTitle.trim() : listing.title,
        summary: editing ? editSummary.trim() : listing.summary,
        tags: editing ? editTags : listing.tags,
        specCfgId: editing ? editSpec : listing.specCfgId,
        language: editing ? editLanguage : listing.language,
        visibility,
        // Screenshots belong to public shares; sent only when the form changed them.
        images: editing && listing.visibility === "public" && picturesChanged ? pictures : null,
      });
      if (result.status === "error") {
        toast.error(marketErrorText(result.error));
        return;
      }
      mine = mine.map((item) => (item.id === listing.id ? result.data : item));
      if (editing) editingId = null;
      if (visibility === "public") {
        toast.success(
          result.data.review === "approved"
            ? t("share.market.mine.madePublic")
            : t("share.market.publish.pendingReview"),
        );
      } else if (message) toast.success(message);
    } finally {
      busy = false;
    }
  }

  async function saveNickname() {
    busy = true;
    try {
      const result = await commands.marketSetNickname(nickname.trim());
      if (result.status === "error") {
        toast.error(marketErrorText(result.error));
        return;
      }
      authorId = result.data.author;
      nickname = savedNickname = result.data.nickname ?? "";
      toast.success(t("share.market.mine.nicknameSaved"));
      void refresh();
    } finally {
      busy = false;
    }
  }

  function askDelete(listing: MarketListing) {
    deleteTarget = listing;
    confirmOpen = true;
  }

  async function remove() {
    const listing = deleteTarget;
    if (!listing) return;
    busy = true;
    try {
      const result = await commands.marketDelete(listing.id);
      if (result.status === "error") {
        toast.error(marketErrorText(result.error));
        return;
      }
      mine = mine.filter((item) => item.id !== listing.id);
      toast.success(t("share.market.mine.deleted"));
    } finally {
      busy = false;
    }
  }
</script>

<ConfirmDialog
  bind:open={confirmOpen}
  title={t("share.market.mine.delete")}
  description={t("share.market.mine.deleteConfirm", { name: deleteTarget?.title ?? "" })}
  confirmText={t("common.delete")}
  cancelText={t("common.cancel")}
  onconfirm={() => void remove()}
  variant="destructive"
/>

<section class="border-border/60 bg-card/40 space-y-3 rounded-lg border px-4 py-3">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <form
      class="flex items-center gap-2 text-xs"
      onsubmit={(event) => {
        event.preventDefault();
        void saveNickname();
      }}
    >
      <span class="text-muted-foreground">{t("share.market.mine.nickname")}</span>
      <Input
        class="h-8 w-40"
        bind:value={nickname}
        maxlength={MAX_NICKNAME}
        placeholder={authorId ? t("share.market.author", { id: authorId }) : ""}
      />
      <Button type="submit" size="sm" variant="outline" disabled={busy || nickname.trim() === savedNickname}>
        {t("share.market.mine.save")}
      </Button>
    </form>
    <Button variant="ghost" size="sm" disabled={loading} onclick={() => void refresh()}>
      <RefreshCwIcon class="h-4 w-4" />
      {t("share.market.mine.refresh")}
    </Button>
  </div>

  {#if loadError}
    <p class="text-destructive text-sm">{loadError}</p>
  {:else if loading && mine.length === 0}
    <div class="space-y-2" aria-busy="true">
      <Skeleton class="h-20 w-full" />
      <Skeleton class="h-20 w-full" />
    </div>
  {:else if mine.length === 0}
    <div class="border-border/60 flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
      <p class="text-muted-foreground text-sm">{t("share.market.mine.empty")}</p>
      <Button size="sm" onclick={onpublish}>{t("share.market.page.publish")}</Button>
    </div>
  {/if}

  <ul class="space-y-2">
    {#each mine as listing (listing.id)}
      {@const state = status(listing)}
      {@const StatusIcon = STATUS_ICON[state.tone]}
      <li class="border-border/60 space-y-2 rounded border p-3">
        {#if editingId === listing.id}
          <div class="space-y-2">
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("share.publish.name")}
              <Input bind:value={editTitle} maxlength={40} />
            </label>
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("share.publish.description")}
              <textarea
                class="border-border/60 bg-muted/30 text-foreground focus:ring-primary/50 min-h-20 w-full rounded border px-2.5 py-1.5 text-sm focus:ring-2 focus:outline-none"
                maxlength={500}
                bind:value={editSummary}
              ></textarea>
            </label>
            <label class="text-muted-foreground flex items-center gap-2 text-xs">
              {t("share.market.language.label")}
              <select class="px-2 py-1 text-sm" bind:value={editLanguage}>
                {#each APP_LOCALES as id (id)}
                  <option value={id}>{LOCALE_NATIVE_NAMES[id]}</option>
                {/each}
              </select>
            </label>
            {#if listing.visibility === "public" || marketPublic()}
              <div class="text-muted-foreground flex flex-col gap-1 text-xs">
                {t("share.market.tags.label")}
                <TagInput bind:tags={editTags} />
              </div>
              <label class="text-muted-foreground flex items-center gap-2 text-xs">
                {t("share.market.spec.label")}
                <select
                  class="px-2 py-1 text-sm"
                  value={editSpec ?? ""}
                  onchange={(event) =>
                    (editSpec = event.currentTarget.value ? Number(event.currentTarget.value) : null)}
                >
                  <option value="">{t("share.market.spec.general")}</option>
                  {#each specOptions(listing) as id (id)}
                    <option value={id}>{specLabel(id)}</option>
                  {/each}
                </select>
              </label>
            {/if}
            {#if listing.visibility === "public"}
              <div class="text-muted-foreground flex flex-col gap-1 text-xs">
                {t("share.market.images.label")}
                <ImageEditor bind:images={editImages} bind:uploading={editUploading} />
              </div>
            {/if}
            <div class="flex gap-2">
              <Button size="sm" disabled={busy || editUploading || !editTitle.trim()} onclick={() => save(listing, null)}>
                {t("share.market.mine.save")}
              </Button>
              <Button size="sm" variant="ghost" onclick={() => (editingId = null)}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        {:else}
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span class="text-foreground font-medium">{listing.title}</span>
            <span class="font-mono text-sm tracking-wider">{listing.displayCode}</span>
            <span
              class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs"
              class:text-muted-foreground={state.tone === "muted" || state.tone === "pending"}
              class:border-border={state.tone === "muted" || state.tone === "pending"}
              class:text-emerald-400={state.tone === "ok"}
              class:border-emerald-500={state.tone === "ok"}
              class:text-destructive={state.tone === "warn"}
              class:border-destructive={state.tone === "warn"}
            >
              <StatusIcon class="h-3 w-3" aria-hidden="true" />
              {state.text}
            </span>
          </div>
          <p class="text-muted-foreground text-xs">
            {t("share.market.mine.meta", {
              rev: listing.rev,
              date: formatDateTime(listing.updatedAt * 1000, { dateStyle: "medium" }),
              count: listing.itemCount,
              imports: listing.imports,
            })}
            {#if listing.likes > 0}· ♥ {listing.likes}{/if}
          </p>
          {#if listing.tags.length > 0}
            <div class="flex flex-wrap gap-1">
              {#each listing.tags as tag (tag)}
                <span class="bg-muted/50 rounded px-1.5 py-0.5 text-xs">{tag}</span>
              {/each}
            </div>
          {/if}
          {#if listing.summary}
            <p class="text-muted-foreground text-xs whitespace-pre-line">{listing.summary}</p>
          {/if}
          {#if listing.images.length > 0 && listing.visibility === "public" && listing.state === "active" && marketBlobBase()}
            <div class="flex gap-1.5">
              {#each listing.images as image (image.full)}
                <img
                  src={blobUrl(marketBlobBase(), image.thumb)}
                  alt=""
                  loading="lazy"
                  class="border-border/60 h-10 w-auto rounded border"
                />
              {/each}
            </div>
          {/if}
          <div class="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onclick={() => copy(listing.displayCode, t("share.market.codeCopied"))}
            >
              {t("share.market.copyCode")}
            </Button>
            {#if listing.state === "active"}
              <Button size="sm" variant="ghost" onclick={() => onnewversion(listing)}>
                {t("share.market.mine.newVersion")}
              </Button>
            {/if}
            <Button size="sm" variant="ghost" onclick={() => startEdit(listing)}>
              {t("share.market.mine.edit")}
            </Button>
            <Popover.Root>
              <Popover.Trigger
                class="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring inline-flex h-8 w-8 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
                aria-label={t("share.market.mine.more")}
              >
                <EllipsisIcon class="h-4 w-4" aria-hidden="true" />
              </Popover.Trigger>
              <Popover.Content class="w-48 p-1" align="end">
                {#if listing.state === "active" && listing.visibility === "public"}
                  <Popover.Close
                    class="hover:bg-muted w-full rounded px-2 py-1.5 text-left text-sm disabled:opacity-50"
                    disabled={busy}
                    onclick={() => save(listing, "unlisted", t("share.market.mine.madeUnlisted"))}
                  >
                    {t("share.market.mine.makeUnlisted")}
                  </Popover.Close>
                {:else if listing.state === "active" && marketPublic()}
                  <Popover.Close
                    class="hover:bg-muted w-full rounded px-2 py-1.5 text-left text-sm disabled:opacity-50"
                    disabled={busy}
                    onclick={() => save(listing, "public")}
                  >
                    {t("share.market.mine.makePublic")}
                  </Popover.Close>
                {/if}
                <div class="bg-border/60 my-1 h-px" role="separator"></div>
                <Popover.Close
                  class="text-destructive hover:bg-destructive/10 w-full rounded px-2 py-1.5 text-left text-sm"
                  onclick={() => askDelete(listing)}
                >
                  {t("common.delete")}
                </Popover.Close>
              </Popover.Content>
            </Popover.Root>
          </div>
        {/if}
      </li>
    {/each}
  </ul>

  <p class="text-muted-foreground text-xs">
    {t("share.market.mine.credentialHint")}
    <button type="button" class="hover:text-foreground underline" onclick={() => void goto("/main/app-settings")}>
      {t("share.market.mine.credentialLink")}
    </button>
  </p>
</section>
