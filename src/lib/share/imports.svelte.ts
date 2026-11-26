/**
 * @file Stored records of imports from share codes (`imports.ts`). A store of
 * its own: the records are about this install, so they do not travel with
 * loadouts or exports.
 */
import { RuneStore } from "@tauri-store/svelte";
import type { MarketListing } from "$lib/bindings";
import { findLoadout } from "$lib/loadouts.svelte.js";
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
  { autoStart: true, saveOnChange: true },
);

export function shareImports(): readonly ShareImportRecord[] {
  return store.state.records ?? [];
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
}): void {
  const loadout = findLoadout(input.loadoutId);
  const target = loadout ? readProfileSet(loadout) : null;
  if (!target) return;
  const record = buildImportRecord({
    previous: findShareImport(input.listing.id, input.loadoutId),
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
    target,
    now: Date.now(),
  });
  store.state.records = upsertRecord(shareImports(), record);
}

export function removeShareImport(listingId: string, loadoutId: string): void {
  store.state.records = shareImports().filter(
    (record) =>
      record.listingId !== listingId || record.loadoutId !== loadoutId,
  );
}
