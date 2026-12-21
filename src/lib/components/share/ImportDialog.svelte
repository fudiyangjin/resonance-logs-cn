<script lang="ts">
  /**
   * Import wizard: read a share file or pasted text, or a share opened on its
   * details page (`share`), pick the target loadout and the items, and
   * import. A share imported into the target loadout before is updated in
   * place: its items keep the ids they got then, only items the author
   * changed are preselected, and items edited locally since are flagged
   * before they get overwritten. `update` (that earlier import) only picks
   * the loadout to go back into.
   */
  import { untrack } from "svelte";
  import MonitorIcon from "virtual:icons/lucide/monitor";
  import { goto } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Button } from "$lib/components/ui/button";
  import ItemTree from "$lib/components/share/ItemTree.svelte";
  import UndoImport from "./UndoImport.svelte";
  import { importHistory } from "$lib/share/history";
  import { commands, type MarketListing } from "$lib/bindings";
  import { currentLayoutFrame, frameLabel } from "$lib/hud-layout/local-frame";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import { loadoutsSharingProfiles } from "$lib/loadout-lifecycle";
  import {
    activeLoadout,
    findLoadout,
    listLoadouts,
  } from "$lib/loadouts.svelte.js";
  import {
    isHudEditActive,
    toggleHudEditing,
  } from "$lib/overlay-window-visibility.svelte";
  import { isMonsterPanelPresentation } from "$lib/share/types";
  import {
    applyPlan,
    countVoiceBindings,
    unappliedRows,
    writesMovedPlacement,
  } from "$lib/share/apply";
  import { changedParts, type ImportTarget } from "$lib/share/commit";
  import {
    monsterPanelConflicts,
    defaultSelectionOf,
    resolveSelection,
    type ImportPlan,
  } from "$lib/share/plan";
  import {
    forTargetFrame,
    openBundle,
    planFor,
    runImport,
    targetIdentity,
    type ImportOutcome,
    type OpenedBundle,
    type OpenedShare,
  } from "$lib/share/session";
  import { buildTree, planItems } from "$lib/share/tree";
  import {
    localEdits,
    updateSelection,
    type ShareImportRecord,
  } from "$lib/share/imports";
  import {
    findShareImport,
    recordShareImport,
  } from "$lib/share/imports.svelte";

  let {
    open = $bindable(false),
    initialText = null,
    share = null,
    update = null,
    preferredLoadout = null,
  }: {
    open: boolean;
    /** Bundle text to open right away (a picked file). */
    initialText?: string | null;
    /** A share opened on its details page (its clips download when importing). */
    share?: OpenedShare | null;
    /** Offer a newer version of this earlier import. */
    update?: ShareImportRecord | null;
    preferredLoadout?: string | null;
  } = $props();

  type Stage = "source" | "plan" | "done";
  let stage = $state<Stage>("source");
  let pasted = $state("");
  let source = $state.raw<OpenedBundle | null>(null);
  let targetMode = $state<"current" | "other" | "new">("current");
  let otherId = $state("");
  let useAuthorAudio = $state(true);
  let outcome = $state.raw<ImportOutcome | null>(null);
  const undone = $derived(
    outcome &&
      importHistory().some((r) => r.id === outcome?.historyId && r.undone),
  );
  /** Voice bindings the import wrote, counted before the plan changes. */
  let doneVoice = $state(0);
  /** The import wrote positions moved onto this machine's game window. */
  let doneRelayout = $state(false);
  let busy = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();
  /** The share the opened bundle came from, counted after an import. */
  let fromShare = $state.raw<MarketListing | null>(null);

  const loadouts = $derived(listLoadouts());
  const current = $derived(activeLoadout());
  const target = $derived.by<ImportTarget | null>(() => {
    if (targetMode === "new") return { mode: "new" };
    const id = targetMode === "current" ? current?.id : otherId;
    return id ? { mode: "merge", loadoutId: id } : null;
  });
  /** Which loadout the import goes into (`new` for a new one). */
  const targetKey = $derived(target ? targetIdentity(target) : null);
  const opened = $derived(
    source && target ? forTargetFrame(source, target) : source,
  );
  /** The earlier import of this share into the target loadout. */
  const updating = $derived(
    fromShare && target?.mode === "merge"
      ? findShareImport(fromShare.id, target.loadoutId)
      : null,
  );
  const plan = $derived.by<ImportPlan | null>(() =>
    opened && target ? planFor(opened, target, updating) : null,
  );
  /** Each bundle and target starts from its own defaults: they differ between
   * merging and a new loadout, and per loadout once a share went into it.
   * Picking items overrides it until the bundle or the target changes. */
  let selected = $derived.by<Set<string>>(() => {
    void source;
    void targetKey;
    return untrack(() => {
      if (!plan || !opened) return new Set();
      return updating
        ? updateSelection(plan, opened.read.bundle, updating)
        : defaultSelectionOf(plan);
    });
  });
  const resolved = $derived(plan ? resolveSelection(plan, selected) : null);
  let adoptedMonsterBuffs = $derived.by<Set<string>>(() => {
    void source;
    void targetKey;
    return new Set();
  });
  function chooseAuthorGroup(key: string, checked: boolean) {
    adoptedMonsterBuffs = checked
      ? new Set([...adoptedMonsterBuffs, key])
      : new Set([...adoptedMonsterBuffs].filter((item) => item !== key));
  }
  const panelConflicts = $derived(
    plan && resolved ? monsterPanelConflicts(plan, resolved.rows) : [],
  );
  /** Dry-run the same choices as the commit to explain skipped items. */
  const draft = $derived.by(() => {
    if (!plan || !resolved) return null;
    return applyPlan(plan, resolved.rows, {
      adoptedMonsterBuffs,
      useAuthorAudio: false,
      clipPhraseIds: null,
      resolveFontId: (id) => id,
    });
  });
  const unfit = $derived.by(() => {
    if (!plan || !resolved || !draft) return new Set<string>();
    return new Set(
      unappliedRows(plan, resolved.rows, draft).map((row) => row.origin),
    );
  });
  const missingPanels = $derived(
    (resolved?.rows ?? []).filter(
      (row) => unfit.has(row.origin) && isMonsterPanelPresentation(row.kind),
    ).length,
  );
  const edited = $derived(
    plan && updating ? localEdits(plan, updating) : new Set<string>(),
  );
  const restoreRows = $derived(
    resolved?.rows.filter(
      (r) => resolved.auto.has(r.origin) && edited.has(r.origin),
    ) ?? [],
  );
  let restoreDeps = $derived.by<string[]>(() => {
    void targetKey;
    void selected;
    return [];
  });
  function confirmRestore(origin: string, checked: boolean) {
    restoreDeps = checked
      ? [...restoreDeps, origin]
      : restoreDeps.filter((id) => id !== origin);
  }
  /** Loadouts sharing a profile the selected items change: merging changes them too. */
  const sharedWith = $derived.by(() => {
    const loadout =
      target?.mode === "merge" ? findLoadout(target.loadoutId) : undefined;
    if (!loadout || !plan || !draft) return "";
    const parts = changedParts(plan.target, draft);
    const names = loadoutsSharingProfiles(loadout, parts, loadouts).map(
      (item) => item.name,
    );
    return names.length > 0
      ? new Intl.ListFormat(getLocale()).format(names)
      : "";
  });
  const sections = $derived(
    plan
      ? buildTree(
          planItems(plan.rows).map((item) => {
            if (unfit.has(item.id)) {
              const reason = isMonsterPanelPresentation(item.kind)
                ? "monsterBuffPanel.missingTarget"
                : "share.import.unfit";
              return { ...item, warning: t(reason) };
            }
            if (
              edited.has(item.id) &&
              item.kind === "monster.buffPanel" &&
              !selected.has(item.id)
            ) {
              return { ...item, warning: t("monsterBuffPanel.localEdit") };
            }
            if (edited.has(item.id)) {
              return {
                ...item,
                warning: t(
                  selected.has(item.id) || resolved?.auto.has(item.id)
                    ? "share.market.imported.localEdit"
                    : "share.history.localKept",
                ),
              };
            }
            return item;
          }),
        )
      : [],
  );
  const counts = $derived.by(() => {
    const rows = (resolved?.rows ?? []).filter((row) => !unfit.has(row.origin));
    return {
      added: rows.filter((row) => row.state === "new").length,
      replaced: rows.filter((row) => row.state === "differs").length,
      voice: plan ? countVoiceBindings(plan, rows) : 0,
      unsupported:
        plan?.rows.filter((row) => row.state === "unsupported").length ?? 0,
      invalid: plan?.rows.filter((row) => row.state === "invalid").length ?? 0,
    };
  });
  const hasAudio = $derived((opened?.read.bundle.assets.length ?? 0) > 0);
  /** The author's layout was moved onto this machine's game window, and the
   * selection writes some of it (a layout item, or panels the target lacks). */
  const relayout = $derived(
    opened?.relayout &&
      plan &&
      resolved &&
      writesMovedPlacement(plan, opened.unpacked.moved, resolved.rows)
      ? opened.relayout
      : null,
  );

  function reset() {
    stage = "source";
    pasted = "";
    source = null;
    outcome = null;
    doneRelayout = false;
    busy = false;
    fromShare = null;
    if (initialText) void read(initialText);
    else if (share) accept(share.opened, share.listing);
  }

  $effect(() => {
    if (open) untrack(reset);
  });

  /** A file or pasted text. */
  async function read(text: string) {
    busy = true;
    try {
      const result = openBundle(text, "inline", await currentLayoutFrame());
      if (!("unpacked" in result)) {
        toast.error(t(`share.import.error.${result.error}`), {
          description: result.issues.slice(0, 3).join("\n"),
        });
        return;
      }
      accept(result, null);
    } finally {
      busy = false;
    }
  }

  function accept(result: OpenedBundle, listing: MarketListing | null) {
    source = result;
    fromShare = listing;
    targetMode = result.read.bundle.meta.whole ? "new" : "current";
    otherId = loadouts.find((item) => item.id !== current?.id)?.id ?? "";
    // An update goes back into the loadout the share was imported into.
    const preferred = update?.loadoutId ?? preferredLoadout;
    if (preferred && loadouts.some((item) => item.id === preferred)) {
      if (preferred === current?.id) targetMode = "current";
      else {
        targetMode = "other";
        otherId = preferred;
      }
    }
    useAuthorAudio = true;
    stage = "plan";
  }

  async function pickFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) await read(await file.text());
  }

  function changeSelection(next: Set<string>) {
    selected = next;
  }

  /** Nothing in this version is wanted: only the record moves on to it, so
   * "update available" stops showing; the loadout and its items stay. */
  function skipVersion() {
    if (!fromShare || !opened || target?.mode !== "merge") return;
    recordShareImport({
      listing: fromShare,
      rows: [],
      bundle: opened.read.bundle,
      loadoutId: target.loadoutId,
    });
    toast.success(t("share.import.skipped", { rev: fromShare.rev }));
    open = false;
  }

  async function doImport() {
    if (!plan || !target || !opened) return;
    const bundle = opened;
    busy = true;
    try {
      doneVoice = counts.voice;
      const result = await runImport({
        opened: bundle,
        target,
        selected,
        adoptedMonsterBuffs,
        useAuthorAudio,
        record: updating,
        listing: fromShare,
        restoreDeps: new Set(restoreDeps),
      });
      if (!result) {
        toast.error(t("share.import.failed"));
        return;
      }
      outcome = result;
      if (!result.saved) toast.warning(t("share.history.saveFailed"));
      doneRelayout =
        bundle.relayout !== null &&
        writesMovedPlacement(result.plan, bundle.unpacked.moved, result.rows);
      stage = "done";
      if (fromShare) {
        // Best effort: a failed count must not look like a failed import.
        void commands
          .marketRecordImport(fromShare.id, fromShare.rev)
          .catch(() => {});
      }
    } catch (error) {
      console.error("[share] import failed", error);
      toast.error(t("share.import.failed"));
    } finally {
      busy = false;
    }
  }

  function close(next: boolean) {
    open = next;
  }

  /** Opens the HUD layout editor on the loadout just imported into. */
  async function viewLayout() {
    open = false;
    if (isHudEditActive()) return;
    try {
      await toggleHudEditing();
    } catch (error) {
      console.error("[share] failed to open the layout editor", error);
    }
  }
</script>

<Dialog.Root {open} onOpenChange={close}>
  <Dialog.Content class="flex max-h-[85vh] flex-col sm:max-w-2xl">
    <Dialog.Header>
      <Dialog.Title>
        {opened && stage !== "source"
          ? t("share.import.titleOf", {
              name: opened.read.bundle.meta.title || t("share.import.untitled"),
            })
          : t("share.import.title")}
      </Dialog.Title>
      {#if opened && stage === "plan" && opened.read.bundle.meta.description}
        <Dialog.Description
          >{opened.read.bundle.meta.description}</Dialog.Description
        >
      {/if}
    </Dialog.Header>

    <div class="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
      {#if stage === "source" && share}
        <p class="text-muted-foreground text-sm">
          {t("share.market.detail.loading")}
        </p>
      {:else if stage === "source"}
        <input
          bind:this={fileInput}
          type="file"
          accept=".json,application/json"
          class="hidden"
          onchange={pickFile}
        />
        <Button
          variant="outline"
          disabled={busy}
          onclick={() => fileInput?.click()}
        >
          {t("share.import.pickFile")}
        </Button>
        <label class="text-muted-foreground flex flex-col gap-1 text-xs">
          {t("share.import.pasteLabel")}
          <textarea
            class="border-border/60 bg-muted/30 text-foreground focus:ring-primary/50 min-h-32 rounded border px-2.5 py-1.5 font-mono text-xs focus:ring-2 focus:outline-none"
            bind:value={pasted}
            placeholder={t("share.import.pastePlaceholder")}
          ></textarea>
        </label>
      {:else if stage === "plan" && opened}
        {#if opened.read.legacy}
          <p class="text-muted-foreground text-xs">
            {t("share.import.legacy")}
          </p>
        {/if}
        <fieldset class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <legend class="text-muted-foreground mb-1 text-xs"
            >{t("share.import.target")}</legend
          >
          <label class="flex items-center gap-1.5">
            <input
              type="radio"
              class="accent-primary"
              checked={targetMode === "current"}
              onchange={() => (targetMode = "current")}
            />
            {t("share.import.targetCurrent", { name: current?.name ?? "" })}
          </label>
          <label class="flex items-center gap-1.5">
            <input
              type="radio"
              class="accent-primary"
              checked={targetMode === "new"}
              onchange={() => (targetMode = "new")}
            />
            {t("share.import.targetNew")}
          </label>
          {#if loadouts.length > 1}
            <label class="flex items-center gap-1.5">
              <input
                type="radio"
                class="accent-primary"
                checked={targetMode === "other"}
                onchange={() => (targetMode = "other")}
              />
              {t("share.import.targetOther")}
              <select
                class="px-2 py-1 text-sm"
                bind:value={otherId}
                disabled={targetMode !== "other"}
              >
                {#each loadouts.filter((item) => item.id !== current?.id) as item (item.id)}
                  <option value={item.id}>{item.name}</option>
                {/each}
              </select>
            </label>
          {/if}
        </fieldset>
        {#if target?.mode === "merge" && plan?.rows.some((row) => row.category === "layout" && row.selectable)}
          <p class="text-muted-foreground text-xs">
            {t("share.import.keepLayout")}
          </p>
        {/if}
        {#if sharedWith}
          <p class="text-xs text-amber-400">
            {t("share.import.sharedWith", { names: sharedWith })}
          </p>
        {/if}
        {#if relayout}
          <p class="text-muted-foreground flex items-start gap-1.5 text-xs">
            <MonitorIcon
              class="mt-px h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              {t("share.import.relayout", {
                from: frameLabel(relayout.from),
                to: frameLabel(relayout.to),
              })}
            </span>
          </p>
        {/if}

        {#if hasAudio}
          <fieldset
            class="border-border/60 flex flex-wrap gap-x-4 gap-y-1 rounded border p-2.5 text-sm"
          >
            <legend class="text-muted-foreground px-1 text-xs">
              {t("share.import.audio", {
                count: opened.read.bundle.assets.length,
              })}
            </legend>
            <label class="flex items-center gap-1.5">
              <input
                type="radio"
                class="accent-primary"
                checked={useAuthorAudio}
                onchange={() => (useAuthorAudio = true)}
              />
              {t("share.import.audioAuthor")}
            </label>
            <label class="flex items-center gap-1.5">
              <input
                type="radio"
                class="accent-primary"
                checked={!useAuthorAudio}
                onchange={() => (useAuthorAudio = false)}
              />
              {t("share.import.audioMine")}
            </label>
          </fieldset>
        {/if}

        {#if plan}
          {#if panelConflicts.length}
            <fieldset class="border-border rounded-md border p-3 text-sm">
              <legend>{t("monsterBuffPanel.adopt")}</legend>
              <p class="text-muted-foreground mb-2">
                {t("monsterBuffPanel.conflicts")}
              </p>
              {#each panelConflicts as conflict (conflict.key)}
                <label class="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    checked={adoptedMonsterBuffs.has(conflict.key)}
                    onchange={(event) =>
                      chooseAuthorGroup(
                        conflict.key,
                        event.currentTarget.checked,
                      )}
                  />
                  {conflict.name} · {conflict.from ||
                    t("monsterBuffPanel.default")} → {conflict.to}
                </label>
              {/each}
            </fieldset>
          {/if}
          <ItemTree
            {sections}
            {selected}
            auto={resolved?.auto ?? new Set()}
            onchange={changeSelection}
          />
          {#each restoreRows as row (row.origin)}
            <label class="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={restoreDeps.includes(row.origin)}
                onchange={(e) =>
                  confirmRestore(row.origin, e.currentTarget.checked)}
              />
              {t("share.history.restoreDep", { name: row.title })}
            </label>
          {/each}
        {/if}
        {#if counts.unsupported > 0}
          <p class="text-xs text-amber-400">
            {t("share.import.unsupported", { count: counts.unsupported })}
          </p>
        {/if}
        {#if counts.invalid > 0}
          <p class="text-xs text-amber-400">
            {t("share.import.invalid", { count: counts.invalid })}
          </p>
        {/if}
        {#if missingPanels > 0}
          <p class="text-xs text-amber-400">
            {t("monsterBuffPanel.missingTarget")}
          </p>
        {/if}
        {#if unfit.size > missingPanels}
          <p class="text-xs text-amber-400">
            {t("share.import.unfitCount", {
              count: unfit.size - missingPanels,
            })}
          </p>
        {/if}
      {:else if stage === "done" && outcome}
        {#if !undone}
          <div class="space-y-2 text-sm">
            <p class="text-foreground">
              {t("share.done.summary", {
                added: outcome.added,
                replaced: outcome.replaced,
              })}
            </p>
            {#if doneRelayout}
              <p class="text-muted-foreground">{t("share.done.relayout")}</p>
            {/if}
            {#if doneVoice > 0}
              <p class="text-muted-foreground">
                {t("share.done.voice", { count: doneVoice })}
              </p>
            {/if}
            {#if outcome.skipped > 0}
              <p class="text-amber-400">
                {t("share.done.skipped", { count: outcome.skipped })}
              </p>
            {/if}
            {#if outcome.failedClips > 0}
              <p class="text-amber-400">
                {t("share.done.failedClips", { count: outcome.failedClips })}
              </p>
            {/if}
          </div>
        {/if}
        <UndoImport id={outcome.historyId} />
      {/if}
    </div>

    <Dialog.Footer class="gap-2">
      {#if stage === "source" && !share}
        <Button disabled={busy || !pasted.trim()} onclick={() => read(pasted)}>
          {t("share.import.read")}
        </Button>
      {:else if stage === "plan"}
        <span class="text-muted-foreground mr-auto self-center text-xs">
          {t("share.import.counts", {
            added: counts.added,
            replaced: counts.replaced,
            voice: counts.voice,
          })}
        </span>
        {#if updating && fromShare && (resolved?.rows.length ?? 0) === 0}
          <Button disabled={busy} onclick={skipVersion}>
            {t("share.import.skipVersion", { rev: fromShare.rev })}
          </Button>
        {:else}
          <Button
            disabled={busy ||
              !plan ||
              (resolved?.rows.length ?? 0) === 0 ||
              restoreRows.some((r) => !restoreDeps.includes(r.origin))}
            onclick={doImport}
          >
            {t("share.import.confirm")}
          </Button>
        {/if}
      {:else if stage === "done"}
        {#if !undone && doneRelayout && outcome?.loadoutId === current?.id}
          <Button variant="outline" onclick={viewLayout}
            >{t("share.done.viewLayout")}</Button
          >
        {/if}
        {#if !undone && doneVoice > 0}
          <Button
            variant="outline"
            onclick={() => {
              open = false;
              void goto("/main/voice");
            }}>{t("share.done.toVoice")}</Button
          >
        {/if}
        <Button onclick={() => (open = false)}>{t("share.done.close")}</Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
