/**
 * @file Stored records of imports from share codes (`imports.ts`). A store of
 * its own: the records are about this install, so they do not travel with
 * loadouts or exports.
 */
import { RuneStore } from "@tauri-store/svelte";
import type { MarketListing } from "$lib/bindings";
import { findLoadout } from "$lib/loadouts.svelte.js";
import { SETTINGS, type Loadout } from "$lib/settings-store";
import { LOADOUT_PROFILE_FIELDS } from "$lib/loadout-lifecycle";
import { kindOf } from "./registry";
import type { ImportReceipt } from "./import-history";
import { keyIndex } from "./kind";
import type { ProfileSet } from "./types";
import { authorLabel } from "./market";
import type { PlanRow } from "./plan";
import { readProfileSet } from "./profile-set";
import {
  buildImportRecord,
  upsertRecord,
  type ShareImportRecord,
} from "./imports";
import type { ShareBundle } from "./types";

const store = new RuneStore(
  "shareImports",
  { records: [] as ShareImportRecord[] },
  { autoStart: false, saveOnChange: true },
);

let started: Promise<void> | undefined;
export function startShareImports() {
  return (started ??= store.start().catch(async (error) => {
    await store.stop().catch(() => {});
    started = undefined;
    throw error;
  }));
}

export function allShareImports(): readonly ShareImportRecord[] {
  return store.state.records ?? [];
}

// Item presence only depends on membership. Read the active mirrors directly
// so dragging a HUD panel does not rehash the profile or any imported item.
function presenceIndex(loadout: Loadout) {
  const skill = SETTINGS.skillMonitor.state;
  const monster = SETTINGS.monsterMonitor.state;
  const live = SETTINGS.monitoring.state.liveMeter;
  const skillProfile = skill.profiles.find(
    (p) => p.id === loadout.skillProfileId,
  );
  const monsterProfile =
    monster.mirroredProfileId === loadout.monsterProfileId
      ? monster
      : monster.profiles.find((p) => p.id === loadout.monsterProfileId);
  const liveProfile = live.profiles.find((p) => p.id === loadout.liveProfileId);
  const damage = SETTINGS.monitoring.state.skillDamage.profiles.find(
    (p) => p.id === loadout.damageProfileId,
  );
  if (!skillProfile || !monsterProfile || !liveProfile || !damage) return null;
  const set: ProfileSet = {
    name: loadout.name,
    linkedTalentStageCfgId: loadout.linkedTalentStageCfgId,
    skill: skillProfile,
    monster: monsterProfile,
    damage,
    live:
      live.mirroredProfileId === loadout.liveProfileId
        ? { ...liveProfile, challengeWatch: SETTINGS.challengeWatch.state }
        : liveProfile,
    globals: {
      composites: skill.buffComposites ?? [],
      buffAliases: skill.buffAliases,
      fontNames: {},
    },
  };
  return keyIndex(set);
}

const activeRecords = $derived.by(() => {
  // This lookup cache lives for one calculation, then is discarded.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const indices = new Map<string, ReturnType<typeof presenceIndex>>();
  return allShareImports().filter((record) => {
    const target = findLoadout(record.loadoutId);
    if (record.archived || !target) return false;
    if (!indices.has(target.id)) indices.set(target.id, presenceIndex(target));
    const keys = indices.get(target.id);
    return (
      keys &&
      (record.roots ?? Object.keys(record.items)).some((origin) => {
        const item = record.items[origin];
        if (!item) return false;
        const split = item.ref.indexOf("|");
        const kind = kindOf(item.ref.slice(0, split));
        return (
          kind &&
          (!item.profileId ||
            item.profileId === target[LOADOUT_PROFILE_FIELDS[kind.domain]]) &&
          keys(kind).has(item.ref.slice(split + 1))
        );
      })
    );
  });
});

export function shareImports(): readonly ShareImportRecord[] {
  return activeRecords;
}

export function receiptContentPresent(receipt: ImportReceipt) {
  const loadout = findLoadout(receipt.target.id);
  if (!loadout) return false;
  if (
    receipt.listing &&
    allShareImports().find(
      (r) => r.listingId === receipt.listing?.id && r.loadoutId === loadout.id,
    )?.archived
  )
    return false;
  const keys = presenceIndex(loadout);
  return (
    keys &&
    receipt.entries.some((e) => {
      if (e.dependency) return false;
      const kind = kindOf(e.ref.kind)!;
      const field = LOADOUT_PROFILE_FIELDS[kind.domain];
      return (
        (kind.id === "buff.composite" ||
          receipt.target[field] === loadout[field]) &&
        keys(kind).has(e.ref.key)
      );
    })
  );
}

/** Run after settings bootstrap, in the main window only. Latch removal even
 * if a player later creates an unrelated monitor with the same id. */
export function archiveRemovedImports() {
  const active = activeRecords;
  const records = allShareImports();
  if (records.some((r) => !r.archived && !active.includes(r)))
    store.state.records = records.map((r) =>
      r.archived || active.includes(r) ? r : { ...r, archived: true },
    );
}

export function replaceShareImport(record: ShareImportRecord) {
  store.state.records = upsertRecord(allShareImports(), record);
}

export function findShareImport(
  listingId: string,
  loadoutId: string,
): ShareImportRecord | null {
  return (
    shareImports().find(
      (record) =>
        record.listingId === listingId && record.loadoutId === loadoutId,
    ) ?? null
  );
}

/** Remembers what an import from `listing` put into `loadoutId`. */
export function recordShareImport(input: {
  listing: MarketListing;
  rows: readonly PlanRow[];
  bundle: ShareBundle;
  loadoutId: string;
  selected?: ReadonlySet<string>;
  previous?: ShareImportRecord | null;
}): void {
  const loadout = findLoadout(input.loadoutId);
  const target = loadout ? readProfileSet(loadout) : null;
  if (!target || !loadout) return;
  const previous =
    input.previous !== undefined
      ? input.previous
      : findShareImport(input.listing.id, input.loadoutId);
  const record = buildImportRecord({
    previous,
    listing: {
      listingId: input.listing.id,
      code: input.listing.code,
      title: input.listing.title,
      author: authorLabel(input.listing),
      rev: input.listing.rev,
    },
    loadoutId: input.loadoutId,
    bundle: input.bundle,
    rows: input.rows,
    selected: input.selected,
    target,
    now: Date.now(),
  });
  for (const row of input.rows) {
    const item = record.items[row.origin];
    if (item && row.kind !== "buff.composite")
      item.profileId = loadout[LOADOUT_PROFILE_FIELDS[row.domain]];
  }
  replaceShareImport(record);
}

export function removeShareImport(listingId: string, loadoutId: string): void {
  store.state.records = allShareImports().filter(
    (record) =>
      record.listingId !== listingId || record.loadoutId !== loadoutId,
  );
}
