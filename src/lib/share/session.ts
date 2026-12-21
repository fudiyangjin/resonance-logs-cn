/**
 * @file The share operations the UI calls: building a bundle from a loadout
 * (fetching custom audio from the voice backend), and importing one
 * (validating and storing custom audio, applying, committing).
 */
import { commands, type MarketListing } from "$lib/bindings";
import {
  localLayoutFrame,
  rememberLayoutFrame,
  shareFrame,
  shareRelayout,
  storedLayoutFrame,
  type ShareRelayout,
} from "$lib/hud-layout/local-frame";
import type { StoredLayoutFrame } from "$lib/hud-layout/transform";
import { getLocale } from "$lib/i18n/index.svelte";
import { SETTINGS, type Loadout } from "$lib/settings-store";
import { skillDamageFontsFor } from "$lib/skill-damage-profile.svelte.js";
import {
  ensureVoiceCatalog,
  requestVoiceCatalogRefresh,
  VOICE,
} from "$lib/stores/voice-store.svelte";
import { applyPlan, unappliedRows, writesMovedPlacement } from "./apply";
import { ImportWrites, receiptData } from "./import-history";
import { persistImport, saveReceipt, startHistory } from "./history";
import { findShareImport, recordShareImport } from "./imports.svelte";
import { findLoadout } from "$lib/loadouts.svelte.js";
import { LOADOUT_PROFILE_FIELDS } from "$lib/loadout-lifecycle";
import { clone, kindTitle } from "./kind";
import {
  buildItems,
  buildShareBundle,
  readBundleText,
  type BundleReadResult,
} from "./bundle";
import {
  pinnedKeys,
  unconfirmedDependencies,
  type ShareImportRecord,
} from "./imports";
import {
  commitImport,
  fontResolver,
  readTargetSet,
  type ImportTarget,
} from "./commit";
import {
  planImport,
  resolveSelection,
  type ImportMode,
  type ImportPlan,
  type PlanRow,
} from "./plan";
import { readProfileSet } from "./profile-set";
import type { ItemRef, ShareAsset, ShareBundle, ShareMeta } from "./types";
import { unpackBundle, type Unpacked } from "./unpack";
import { catalogPhrases, mapPhraseBindings, type CatalogPhrase } from "./voice";

// --- Export -------------------------------------------------------------------

export type ExportSummary = {
  /** Items including dependencies. */
  items: number;
  /** Dependencies added to the selection. */
  deps: number;
  voiceBindings: number;
  /** Library phrases with custom audio the items bind. */
  customAudio: CatalogPhrase[];
  /** Items left out because they would not import (see `buildItems`). */
  rejected: { title: string; issue: string }[];
};

/** What exporting `refs` writes; it builds the same items the export does. */
export async function exportSummary(
  loadout: Loadout,
  refs: readonly ItemRef[],
): Promise<ExportSummary> {
  await ensureVoiceCatalog();
  const set = readProfileSet(loadout);
  if (!set) {
    return {
      items: 0,
      deps: 0,
      voiceBindings: 0,
      customAudio: [],
      rejected: [],
    };
  }
  const phrases = catalogPhrases(VOICE.status?.catalog);
  const { items, clipPhraseIds, rejected } = buildItems(
    set,
    refs,
    phrases,
    true,
  );
  let voiceBindings = 0;
  for (const item of items) {
    mapPhraseBindings(item.data, (binding) => {
      voiceBindings += 1;
      return binding;
    });
  }
  return {
    items: items.length,
    deps: items.length + rejected.length - refs.length,
    voiceBindings,
    customAudio: clipPhraseIds.map((id) => phrases.get(id)!),
    rejected: rejected.map(({ ref, issue }) => ({
      title: ref.key
        ? `${kindTitle(ref.kind)} #${ref.key}`
        : kindTitle(ref.kind),
      issue,
    })),
  };
}

export type ExportRequest = {
  loadout: Loadout;
  refs: readonly ItemRef[];
  meta: Omit<ShareMeta, "frame">;
  includeAudio: boolean;
};

export async function exportBundle(
  request: ExportRequest,
): Promise<ShareBundle> {
  await ensureVoiceCatalog();
  const set = readProfileSet(request.loadout);
  if (!set) throw new Error("loadout profiles are missing");
  return buildShareBundle({
    set,
    refs: request.refs,
    phrases: catalogPhrases(VOICE.status?.catalog),
    includeAudio: request.includeAudio,
    readClip: async (phraseId) => {
      const result = await commands.voiceExportPhraseAudio(phraseId);
      if (result.status === "error")
        throw new Error(`audio ${phraseId}: ${JSON.stringify(result.error)}`);
      return result.data;
    },
    fonts: skillDamageFontsFor(set.damage),
    meta: {
      ...request.meta,
      frame: shareFrame(await localLayoutFrame(request.loadout.id)),
    },
    appVersion: SETTINGS.appVersion.state.value,
    locale: getLocale(),
  });
}

// --- Import -------------------------------------------------------------------

/**
 * Where a bundle's clip bytes are: `inline` in a file or pasted text, or on
 * the `market`, where a share's bundle lists its clips by hash and the
 * desktop downloads, checks and stores each one when importing.
 */
export type ClipSource = "inline" | "market";

export type OpenedBundle = {
  read: BundleReadResult & { success: true };
  /** Current game frame and the loadout whose HUD supplied it. */
  frame: StoredLayoutFrame | null;
  frameOwner: string;
  /** Positions and sizes already moved onto this machine's layout frame. */
  unpacked: Unpacked;
  clips: ClipSource;
  /** How the author's layout was moved; `null` when it imports as written
   * (same frame, or either one unknown). */
  relayout: ShareRelayout | null;
};

/** A market share and its bundle, as its details page opened it. */
export type OpenedShare = { listing: MarketListing; opened: OpenedBundle };

/** Open against the current game window until an import target is chosen. */
export function openBundle(
  text: string,
  clips: ClipSource,
  frame: StoredLayoutFrame | null,
): OpenedBundle | (BundleReadResult & { success: false }) {
  const read = readBundleText(
    text,
    SETTINGS.skillMonitor.state.buffComposites ?? [],
  );
  if (!read.success) return read;
  const relayout = shareRelayout(read.bundle.meta.frame, frame);
  return {
    read,
    frame,
    frameOwner: SETTINGS.loadouts.state.activeId,
    unpacked: unpackBundle(read.bundle, relayout?.transform ?? null),
    clips,
    relayout,
  };
}

/** Always adapt the original bundle. Changing the target must never reuse
 * coordinates that were already scaled for a different loadout. */
export function forTargetFrame(
  opened: OpenedBundle,
  target: ImportTarget,
): OpenedBundle {
  const frame =
    target.mode === "new"
      ? opened.frame
      : (storedLayoutFrame(target.loadoutId) ??
        (target.loadoutId === opened.frameOwner ? opened.frame : null));
  if (frame === opened.relayout?.to) return opened;
  const relayout = shareRelayout(opened.read.bundle.meta.frame, frame);
  if (!relayout && !opened.relayout) return opened;
  return {
    ...opened,
    relayout,
    unpacked: unpackBundle(opened.read.bundle, relayout?.transform ?? null),
  };
}

/** A profile switch can reuse all the same panel ids under a different owner. */
export function targetIdentity(target: ImportTarget): string | null {
  if (target.mode === "new") return "new";
  const loadout = findLoadout(target.loadoutId);
  return loadout
    ? JSON.stringify([
        loadout.id,
        ...Object.values(LOADOUT_PROFILE_FIELDS).map((key) => loadout[key]),
      ])
    : null;
}

/** `record`: the earlier import of this share into the target loadout, so
 * the update replaces what it wrote. */
export function planFor(
  opened: OpenedBundle,
  target: ImportTarget,
  record: ShareImportRecord | null = null,
): ImportPlan | null {
  const set = readTargetSet(target);
  if (!set) return null;
  const mode: ImportMode = target.mode;
  const loadout =
    target.mode === "merge" ? findLoadout(target.loadoutId) : undefined;
  return planImport(opened.unpacked, set, {
    mode,
    ...(record ? { pinned: pinnedKeys(record, loadout) } : {}),
  });
}

export type ImportRequest = {
  listing?: MarketListing | null;
  restoreDeps?: ReadonlySet<string>;
  adoptedMonsterBuffs?: ReadonlySet<string>;
  opened: OpenedBundle;
  target: ImportTarget;
  /** Origins the player picked (dependencies come along). */
  selected: ReadonlySet<string>;
  useAuthorAudio: boolean;
  /** The earlier import of this share into the target loadout. */
  record: ShareImportRecord | null;
};

export type ImportOutcome = {
  historyId: string;
  saved: boolean;
  loadoutId: string;
  /** The plan the import was applied from, and the rows the loadout took. */
  plan: ImportPlan;
  rows: PlanRow[];
  added: number;
  replaced: number;
  /** Selected items the loadout had no room for (a full list). */
  skipped: number;
  /** Clips that failed to import and are spoken as text instead. */
  failedClips: number;
};

/** Stores one clip in the phrase library; the new phrase's id. */
async function importClip(
  asset: ShareAsset,
  source: ClipSource,
): Promise<string | null> {
  const name = (asset.name || asset.fileName).slice(0, 120);
  // The words the clip says, so sharing it on speaks them, not the file name.
  const text = asset.text || name;
  const result =
    source === "market"
      ? await commands.marketImportClip(
          asset.sha256,
          name,
          text,
          asset.language,
          asset.fileName,
        )
      : await commands.voiceImportPhraseAudioBytes(
          name,
          text,
          asset.language,
          asset.data,
          asset.fileName,
        );
  return result.status === "ok" ? result.data.id : null;
}

/**
 * Stores the selected clips in the phrase library, then applies and commits.
 * Applying plans again against the target as it is by then, in one go, so
 * whatever changed while the audio downloaded is kept.
 */
export async function runImport(
  request: ImportRequest,
): Promise<ImportOutcome | null> {
  const { opened, target, selected, useAuthorAudio, record } = request;
  const identity = targetIdentity(target);
  await startHistory();
  await ensureVoiceCatalog();
  const clipPhraseIds = new Map<string, string>();
  let failedClips = 0;
  const first = planFor(opened, target, record);
  if (!first) return null;
  const acceptedDeps = (p: ImportPlan) =>
    !record ||
    unconfirmedDependencies(p, selected, record).every((row) =>
      request.restoreDeps?.has(row.origin),
    );
  if (!acceptedDeps(first)) return null;
  if (useAuthorAudio) {
    const { rows } = resolveSelection(first, selected);
    const clips = new Set(rows.flatMap((row) => row.clips));
    for (const clip of clips) {
      const asset = first.assets.get(clip);
      if (!asset) continue;
      const phraseId = await importClip(asset, opened.clips);
      if (phraseId) clipPhraseIds.set(clip, phraseId);
      else failedClips += 1;
    }
    if (clips.size > 0) requestVoiceCatalogRefresh();
  }

  if (!identity || targetIdentity(target) !== identity) return null;
  const plan = planFor(opened, target, record);
  if (!plan) return null;
  if (
    request.listing &&
    target.mode === "merge" &&
    findShareImport(request.listing.id, target.loadoutId)?.importedAt !==
      record?.importedAt
  )
    return null;
  const { rows } = resolveSelection(plan, selected);
  if (!acceptedDeps(plan)) return null;
  const trace = new ImportWrites();
  const fonts = fontResolver(plan.fonts);
  const draft = applyPlan(plan, rows, {
    trace,
    adoptedMonsterBuffs: request.adoptedMonsterBuffs,
    useAuthorAudio,
    clipPhraseIds,
    resolveFontId: fonts.resolve,
    localPhrases: new Set(
      (VOICE.status?.catalog.phrases ?? []).map((phrase) => phrase.id),
    ),
  });
  const skipped = new Set(unappliedRows(plan, rows, draft));
  const taken = rows.filter((row) => !skipped.has(row));
  // A whole loadout keeps its spec binding when no loadout holds that spec.
  const spec = plan.meta.whole ? plan.meta.specCfgId : null;
  const specFree =
    spec !== null &&
    !SETTINGS.loadouts.state.items.some(
      (item) => item.linkedTalentStageCfgId === spec,
    );
  const retainFonts = [
    ...new Set(
      plan.target.damage.groups.flatMap((group) =>
        group.fontId &&
        draft.damage.groups.find((g) => g.id === group.id)?.fontId !==
          group.fontId
          ? [group.fontId]
          : [],
      ),
    ),
  ];
  const committed = commitImport(target, draft, fonts.fontsFor(draft), {
    retainFonts,
    linkedTalentStageCfgId: specFree ? spec : null,
  });
  if (!committed) return null;
  const loadout = findLoadout(committed.loadoutId)!;
  const after = readProfileSet(loadout)!;
  const before = clone(plan.target);
  // A new loadout's default damage group is created by the app itself.
  if (target.mode === "new" && !draft.damage.groups.length)
    before.damage.groups = clone(after.damage.groups);
  const ledger = receiptData(before, after, taken, trace, selected);
  const historyId = crypto.randomUUID();
  const listing = request.listing;
  if (listing)
    recordShareImport({
      listing,
      rows: taken,
      bundle: opened.read.bundle,
      loadoutId: loadout.id,
      selected,
      previous: record,
    });
  saveReceipt(
    {
      id: historyId,
      time: Date.now(),
      title: listing?.title || plan.meta.title || loadout.name,
      target: clone(loadout),
      created: target.mode === "new",
      previous: record ? clone(record) : null,
      ...(listing
        ? { listing: { id: listing.id, rev: listing.rev, code: listing.code } }
        : {}),
      ...ledger,
      fonts: retainFonts,
    },
    after,
  );
  // Positions now follow this frame; edit mode compares against it.
  if (
    opened.relayout &&
    !storedLayoutFrame(loadout.id) &&
    writesMovedPlacement(plan, opened.unpacked.moved, taken)
  ) {
    rememberLayoutFrame(opened.relayout.to, loadout.id);
  }
  const saved = await persistImport().then(
    () => true,
    () => false,
  );
  return {
    ...committed,
    saved,
    historyId,
    plan,
    rows: taken,
    added: taken.filter((row) => row.state === "new").length,
    replaced: taken.filter((row) => row.state === "differs").length,
    skipped: skipped.size,
    failedClips,
  };
}
