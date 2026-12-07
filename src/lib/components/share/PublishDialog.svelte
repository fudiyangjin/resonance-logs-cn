<script lang="ts">
  /**
   * Share wizard: pick items of a loadout, name the share, confirm what is
   * handled automatically, then generate a share code, export a file or copy
   * the text. With `revisionOf` it publishes a new version of a share code.
   */
  import { untrack } from "svelte";
  import { save } from "@tauri-apps/plugin-dialog";
  import { writeText } from "@tauri-apps/plugin-clipboard-manager";
  import { toast } from "svelte-sonner";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import ItemTree from "$lib/components/share/ItemTree.svelte";
  import ImageEditor, { type EditorImage } from "$lib/components/share/ImageEditor.svelte";
  import TagInput from "$lib/components/share/TagInput.svelte";
  import { commands, type MarketListing, type PublishedShare } from "$lib/bindings";
  import { getLocale, t, type AppLocale } from "$lib/i18n/index.svelte";
  import { APP_LOCALES, LOCALE_NATIVE_NAMES } from "$lib/i18n/locales";
  import { activeLoadout, findLoadout, listLoadouts, exportLoadout } from "$lib/loadouts.svelte.js";
  import {legacyLoadoutFile} from "$lib/legacy-loadout-export";
  import { readProfileSet } from "$lib/share/profile-set";
  import { specLabel } from "$lib/share/names";
  import {
    buildManifest,
    bundleEntries,
    listingFacets,
    marketErrorText,
    parseManifest,
  } from "$lib/share/market";
  import { loadMarketInfo, marketPublic } from "$lib/share/market-info.svelte";
  import { exportBundle, exportSummary, type ExportSummary } from "$lib/share/session";
  import { buildTree, publishItems, type TreeItem } from "$lib/share/tree";
  import { bundleText, ShareTooLargeError } from "$lib/share/bundle";
  import {
    MAX_SHARE_BUNDLE_CHARS,
    SHARE_FILE_EXTENSION,
    type ItemRef,
    type KindId,
    type ShareBundle,
  } from "$lib/share/types";

  let {
    open = $bindable(false),
    loadoutId,
    revisionOf = null,
    onpublished,
  }: {
    open: boolean;
    loadoutId: string | null;
    /** Publish a new version of this share code instead of a new share. */
    revisionOf?: MarketListing | null;
    onpublished?: (share: PublishedShare) => void;
  } = $props();

  let step = $state<1 | 2 | 3 | 4>(1);
  let sourceId = $state<string | null>(null);
  let items = $state.raw<TreeItem[]>([]);
  let selected = $state.raw<Set<string>>(new Set());
  let title = $state("");
  let description = $state("");
  let changelog = $state("");
  let includeAudio = $state(true);
  let summary = $state.raw<ExportSummary | null>(null);
  let published = $state.raw<PublishedShare | null>(null);
  let makePublic = $state(false);
  let tags = $state<string[]>([]);
  /** Screenshots of a public share, uploaded as they are added. */
  let images = $state<EditorImage[]>([]);
  /** Spec the share is listed for; `null` fits every spec. */
  let specChoice = $state<number | null>(null);
  /** What the title, description and custom voice text are written in. */
  let language = $state<AppLocale>(getLocale());
  /** One per publish attempt: a retry after a lost answer reuses it. */
  let idempotencyKey = "";
  let busy = $state(false);
  let imagesUploading = $state(false);

  const loadout = $derived(sourceId ? findLoadout(sourceId) : undefined);
  const loadouts = $derived(listLoadouts());
  const sections = $derived(buildTree(items));
  /** Market filters of what is selected (the spec only for skill content). */
  const facets = $derived(
    listingFacets({
      entries: items.filter((item) => selected.has(item.id)),
      whole: selected.size === items.length,
      specCfgId: loadout?.linkedTalentStageCfgId ?? null,
      classKey: (loadout && readProfileSet(loadout)?.skill.selectedClass) || null,
    }),
  );
  const audioSeconds = $derived(
    Math.round(((summary?.customAudio ?? []).reduce((sum, clip) => sum + clip.durationMs, 0)) / 100) /
      10,
  );

  function refsOf(ids: ReadonlySet<string>): ItemRef[] {
    return [...ids].map((id) => {
      const [kind, ...key] = id.split("|");
      return { kind: kind as KindId, key: key.join("|") };
    });
  }

  /** Lists the source loadout's items and preselects the default ones. */
  function loadItems() {
    const set = loadout ? readProfileSet(loadout) : null;
    items = set ? publishItems(set) : [];
    const previous = revisionOf ? parseManifest(revisionOf) : null;
    // A new version of a whole loadout is the whole loadout again, items
    // added since included.
    if (previous?.whole) {
      selected = new Set(items.map((item) => item.id));
      return;
    }
    // A new version of a partial share starts from what the last one held,
    // even when nothing of it is left: the author picks the rest.
    if (previous) {
      const kept = new Set(previous.items.map((item) => `${item.kind}|${item.key}`));
      selected = new Set(items.filter((item) => kept.has(item.id)).map((item) => item.id));
      return;
    }
    selected = new Set(items.map((item) => item.id));
  }

  function start() {
    sourceId = loadoutId ?? activeLoadout()?.id ?? null;
    loadItems();
    title = revisionOf?.title ?? loadout?.name ?? "";
    description = revisionOf?.summary ?? "";
    language = getLocale();
    changelog = "";
    includeAudio = true;
    summary = null;
    published = null;
    makePublic = false;
    tags = [];
    images = [];
    step = 1;
    void loadMarketInfo();
  }

  function toDetails() {
    specChoice = facets.specCfgId;
    step = 2;
  }

  $effect(() => {
    if (open) untrack(start);
  });

  function pickSource(id: string) {
    sourceId = id;
    loadItems();
  }

  async function toConfirm() {
    if (!loadout) return;
    busy = true;
    try {
      summary = await exportSummary(loadout, refsOf(selected));
      idempotencyKey = crypto.randomUUID();
      step = 3;
    } finally {
      busy = false;
    }
  }

  function setIncludeAudio(next: boolean) {
    includeAudio = next;
    idempotencyKey = crypto.randomUUID();
  }

  /** The toast for a failed export or publish. */
  function failure(error: unknown): string {
    return error instanceof ShareTooLargeError
      ? t("share.publish.tooLarge", { limit: MAX_SHARE_BUNDLE_CHARS / 1024 / 1024 })
      : t("share.publish.failed");
  }

  async function buildBundle(): Promise<ShareBundle | null> {
    if (!loadout) return null;
    return exportBundle({
      loadout,
      refs: refsOf(selected),
      includeAudio,
      meta: {
        title: title.trim() || loadout.name,
        description: description.trim(),
        whole: selected.size === items.length,
        loadoutName: loadout.name,
        classKey: readProfileSet(loadout)?.skill.selectedClass ?? null,
        specCfgId: loadout.linkedTalentStageCfgId,
      },
    });
  }

  async function exportFile(legacy=false) {
    busy = true;
    try {
      let contents:string;
      if(legacy) {
        if(!loadout || selected.size!==items.length) return;
        const data=exportLoadout(loadout.id);
        if(!data) return;
        contents=JSON.stringify(legacyLoadoutFile(data),null,2);
      } else {
        const bundle=await buildBundle();
        if(!bundle) return;
        contents=bundleText(bundle);
      }
      const path = await save({
        title: t(legacy?"share.publish.exportLegacy":"share.publish.exportFile"),
        defaultPath: `${(title.trim() || "share").replace(/[\\/:*?"<>|]/g, "_")}.${legacy?"v2.json":SHARE_FILE_EXTENSION}`,
        filters: [{ name: "Resonance Logs", extensions: ["json"] }],
      });
      if (!path) return;
      const result = await commands.exportLoadout(path, contents);
      if (result.status === "error") throw new Error(result.error);
      toast.success(t("share.publish.exported"));
      open = false;
    } catch (error) {
      console.error("[share] export failed", error);
      toast.error(failure(error));
    } finally {
      busy = false;
    }
  }

  async function copyText() {
    busy = true;
    try {
      const bundle = await buildBundle();
      if (!bundle) return;
      await writeText(bundleText(bundle));
      toast.success(t("share.publish.copied"));
      open = false;
    } catch (error) {
      console.error("[share] copy failed", error);
      toast.error(failure(error));
    } finally {
      busy = false;
    }
  }

  async function publishCode() {
    busy = true;
    try {
      const bundle = await buildBundle();
      if (!bundle || !loadout) return;
      const manifest = buildManifest(bundle, items, summary?.voiceBindings ?? 0, getLocale());
      const listed = !revisionOf && makePublic && marketPublic();
      const result = await commands.marketPublish({
        listingId: revisionOf?.id ?? null,
        bundleJson: JSON.stringify(bundle),
        manifestJson: JSON.stringify(manifest),
        title: title.trim() || loadout.name,
        summary: description.trim(),
        changelog: changelog.trim(),
        idempotencyKey,
        visibility: listed ? "public" : null,
        tags: listed ? tags : [],
        specCfgId: listed ? specChoice : facets.specCfgId,
        // A new version keeps the share's language; the server ignores this one.
        language: revisionOf?.language ?? language,
        classKey: facets.classKey,
        domains: listingFacets({
          entries: bundleEntries(bundle),
          whole: bundle.meta.whole,
          specCfgId: null,
          classKey: null,
        }).domains,
        images: listed ? images.map((image) => image.ref) : [],
      });
      if (result.status === "error") {
        toast.error(marketErrorText(result.error));
        return;
      }
      published = result.data;
      step = 4;
      onpublished?.(result.data);
    } catch (error) {
      console.error("[share] publish failed", error);
      toast.error(failure(error));
    } finally {
      busy = false;
    }
  }

  async function copy(text: string, message: string) {
    try {
      await writeText(text);
      toast.success(message);
    } catch {
      toast.error(t("share.publish.failed"));
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="flex max-h-[85vh] flex-col sm:max-w-2xl">
    <Dialog.Header>
      <Dialog.Title>
        {revisionOf
          ? t("share.market.revision.title", { name: revisionOf.title })
          : t("share.publish.title")}
      </Dialog.Title>
      {#if step < 4}
        <Dialog.Description>
          {t("share.publish.steps", { step })}
        </Dialog.Description>
      {/if}
    </Dialog.Header>

    <div class="min-h-0 flex-1 overflow-y-auto pr-1">
      {#if step === 1}
        {#if revisionOf && loadouts.length > 1}
          <label class="text-muted-foreground mb-3 flex items-center gap-2 text-xs">
            {t("share.market.revision.source")}
            <select
              class="px-2 py-1 text-sm"
              value={sourceId}
              onchange={(event) => pickSource(event.currentTarget.value)}
            >
              {#each loadouts as item (item.id)}
                <option value={item.id}>{item.name}</option>
              {/each}
            </select>
          </label>
        {/if}
        <p class="text-muted-foreground mb-2 text-xs">
          {t("share.publish.selected", { count: selected.size, total: items.length })}
        </p>
        <ItemTree {sections} {selected} onchange={(next) => (selected = next)} />
      {:else if step === 2}
        <div class="space-y-3">
          {#if revisionOf}
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("share.market.revision.changelog")}
              <Input bind:value={changelog} maxlength={200} />
            </label>
            <p class="text-muted-foreground text-xs">{t("share.market.revision.keepsCode")}</p>
          {:else}
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("share.publish.name")}
              <Input bind:value={title} maxlength={40} />
            </label>
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("share.publish.description")}
              <textarea
                class="border-border/60 bg-muted/30 text-foreground focus:ring-primary/50 min-h-24 rounded border px-2.5 py-1.5 text-sm focus:ring-2 focus:outline-none"
                maxlength={500}
                bind:value={description}
              ></textarea>
            </label>
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("share.market.language.label")}
              <select class="w-fit px-2 py-1 text-sm" bind:value={language}>
                {#each APP_LOCALES as id (id)}
                  <option value={id}>{LOCALE_NATIVE_NAMES[id]}</option>
                {/each}
              </select>
              <span>{t("share.publish.languageHint")}</span>
            </label>
            {#if marketPublic()}
              <div class="border-border/60 space-y-2 rounded border p-2.5">
                <label class="flex cursor-pointer items-start gap-2 text-sm">
                  <input type="checkbox" class="accent-primary mt-0.5 h-4 w-4" bind:checked={makePublic} />
                  <span>
                    {t("share.market.publish.public")}
                    <span class="text-muted-foreground block text-xs">{t("share.market.publish.publicHint")}</span>
                  </span>
                </label>
                {#if makePublic}
                  <div class="text-muted-foreground flex flex-col gap-1 text-xs">
                    {t("share.market.tags.label")}
                    <TagInput bind:tags />
                  </div>
                  <div class="text-muted-foreground flex flex-col gap-1 text-xs">
                    {t("share.market.images.label")}
                    <ImageEditor bind:images bind:uploading={imagesUploading} />
                  </div>
                  {#if facets.specCfgId != null}
                    <label class="text-muted-foreground flex items-center gap-2 text-xs">
                      {t("share.market.spec.label")}
                      <select
                        class="px-2 py-1 text-sm"
                        value={specChoice ?? ""}
                        onchange={(event) =>
                          (specChoice = event.currentTarget.value ? Number(event.currentTarget.value) : null)}
                      >
                        <option value={facets.specCfgId}>{specLabel(facets.specCfgId)}</option>
                        <option value="">{t("share.market.spec.general")}</option>
                      </select>
                    </label>
                  {/if}
                {/if}
              </div>
            {/if}
          {/if}
          {#if loadout?.linkedTalentStageCfgId != null}
            <p class="text-muted-foreground text-xs">
              {t("share.publish.spec")}: {specLabel(loadout.linkedTalentStageCfgId)}
            </p>
          {/if}
        </div>
      {:else if step === 3 && summary}
        <ul class="text-foreground space-y-2 text-sm">
          <li>✓ {t("share.publish.summaryItems", { count: summary.items })}</li>
          {#if summary.deps > 0}
            <li>✓ {t("share.publish.summaryDeps", { count: summary.deps })}</li>
          {/if}
          {#if summary.voiceBindings > 0}
            <li>✓ {t("share.publish.summaryVoice", { count: summary.voiceBindings })}</li>
          {/if}
          {#if summary.customAudio.length > 0}
            <li class="border-border/60 rounded border p-2.5">
              <label class="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  class="accent-primary mt-0.5 h-4 w-4"
                  checked={includeAudio}
                  onchange={(event) => setIncludeAudio(event.currentTarget.checked)}
                />
                <span>
                  {t("share.publish.customAudio", {
                    count: summary.customAudio.length,
                    seconds: audioSeconds,
                  })}
                  <span class="text-muted-foreground block text-xs">
                    {includeAudio
                      ? t("share.publish.customAudioOn")
                      : t("share.publish.customAudioOff")}
                  </span>
                </span>
              </label>
            </li>
          {/if}
          <li class="text-muted-foreground">✓ {t("share.publish.summaryPrivate")}</li>
          {#if summary.rejected.length > 0}
            <li
              class="text-amber-400"
              title={summary.rejected.map((item) => `${item.title}: ${item.issue}`).join("\n")}
            >
              ⚠ {t("share.publish.summaryRejected", {
                count: summary.rejected.length,
                names: new Intl.ListFormat(getLocale()).format(summary.rejected.map((item) => item.title)),
              })}
            </li>
          {/if}
        </ul>
        <p class="text-muted-foreground mt-3 text-xs">{t("share.market.publish.hint")}</p>
      {:else if step === 4 && published}
        <div class="space-y-3 text-sm">
          <p class="text-foreground">
            {revisionOf
              ? t("share.market.publish.revised", { rev: published.rev })
              : t("share.market.publish.done")}
          </p>
          <div class="border-border/60 bg-muted/30 flex flex-wrap items-center gap-3 rounded border p-3">
            <span class="font-mono text-lg font-semibold tracking-wider select-all">
              {published.displayCode}
            </span>
            <Button
              size="sm"
              class="ml-auto"
              onclick={() => copy(published!.displayCode, t("share.market.codeCopied"))}
            >
              {t("share.market.copyCode")}
            </Button>
          </div>
          {#if published.review === "pending"}
            <p class="text-foreground text-xs">{t("share.market.publish.pendingReview")}</p>
          {/if}
          <p class="text-muted-foreground text-xs">{t("share.market.publish.manageHint")}</p>
        </div>
      {/if}
    </div>

    <Dialog.Footer class="gap-2">
      {#if step > 1 && step < 4}
        <Button variant="outline" disabled={busy} onclick={() => (step = step === 3 ? 2 : 1)}>
          {t("share.common.back")}
        </Button>
      {/if}
      {#if step === 1}
        <Button disabled={selected.size === 0} onclick={toDetails}>
          {t("share.common.next")}
        </Button>
      {:else if step === 2}
        <Button disabled={busy || imagesUploading} onclick={toConfirm}>{t("share.common.next")}</Button>
      {:else if step === 3}
        {#if !revisionOf}
          <Button variant="outline" disabled={busy} onclick={copyText}>
            {t("share.publish.copyText")}
          </Button>
          <Button variant="outline" disabled={busy} onclick={()=>exportFile()}>
            {t("share.publish.exportFile")}
          </Button>
          {#if selected.size===items.length}
            <Button variant="outline" disabled={busy} title={t("share.publish.exportLegacyHint")} onclick={()=>exportFile(true)}>{t("share.publish.exportLegacy")}</Button>
          {/if}
        {/if}
        <Button disabled={busy} onclick={publishCode}>
          {busy
            ? t("share.market.publish.uploading")
            : revisionOf
              ? t("share.market.revision.publish")
              : t("share.market.publish.button")}
        </Button>
      {:else}
        <Button onclick={() => (open = false)}>{t("share.done.close")}</Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
