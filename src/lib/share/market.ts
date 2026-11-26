/**
 * @file Share codes on bptimer.cn (`docs/MARKET_PROTOCOL.md`): the manifest a
 * share shows before download, code spelling, and error texts. Bytes move in
 * Rust (`src-tauri/src/market`); the bundle is the same as a file export.
 */
import type { MarketError, MarketListing } from "$lib/bindings";
import { t, type MessageKey } from "$lib/i18n/index.svelte";
import { kindTitle } from "./kind";
import { canonical } from "./plan";
import { kindOf } from "./registry";
import type { TreeItem } from "./tree";
import type { Category, Domain, KindId, ShareBundle } from "./types";

/** What a share holds, shown by the import wizard and the web page before
 * anything is downloaded. Titles are in the author's language. */
export type ShareManifest = {
  v: 1;
  locale: string;
  /** Kind id -> group title. */
  kinds: Record<string, string>;
  items: {
    kind: string;
    key: string;
    /** `skill` | `monster` | `live` | `damage` | `appearance` | `layout`. */
    section: string;
    title: string;
    subtitle?: string;
  }[];
  voice: { bindings: number; clips: number; clipBytes: number };
  whole: boolean;
  /** Items left out to stay under the server's size limit. */
  truncated?: number;
};

/** The server refuses larger manifests (32 KiB); keep a margin. */
const MANIFEST_BUDGET = 30 * 1024;

function byteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/**
 * Lists the bundle's items with the labels the publisher's picker showed.
 * Drops subtitles, then trailing items, when the list is too long.
 */
export function buildManifest(
  bundle: ShareBundle,
  labels: readonly TreeItem[],
  voiceBindings: number,
  locale: string,
): ShareManifest {
  const byId = new Map(labels.map((item) => [item.id, item]));
  const kinds: Record<string, string> = {};
  const items = bundle.items.map((item) => {
    const label = byId.get(`${item.kind}|${item.key}`);
    kinds[item.kind] ??= kindTitle(item.kind as KindId);
    return {
      kind: item.kind,
      key: item.key,
      section: label
        ? label.category === "content"
          ? label.domain
          : label.category
        : "other",
      title: label?.title ?? kindTitle(item.kind as KindId),
      ...(label?.subtitle ? { subtitle: label.subtitle } : {}),
    };
  });
  const manifest: ShareManifest = {
    v: 1,
    locale,
    kinds,
    items,
    voice: {
      bindings: voiceBindings,
      clips: bundle.assets.length,
      clipBytes: bundle.assets.reduce((sum, asset) => sum + asset.bytes, 0),
    },
    whole: bundle.meta.whole,
  };
  if (byteLength(manifest) <= MANIFEST_BUDGET) return manifest;
  manifest.items = items.map(({ kind, key, section, title }) => ({
    kind,
    key,
    section,
    title,
  }));
  while (manifest.items.length > 0 && byteLength(manifest) > MANIFEST_BUDGET) {
    manifest.items = manifest.items.slice(
      0,
      Math.floor(manifest.items.length * 0.9),
    );
  }
  manifest.truncated = items.length - manifest.items.length;
  return manifest;
}

export function parseManifest(listing: MarketListing): ShareManifest | null {
  try {
    const value = JSON.parse(listing.manifestJson) as ShareManifest | null;
    return value && Array.isArray(value.items) ? value : null;
  } catch {
    return null;
  }
}

/** Items a share holds, counting those the manifest left out. */
export function manifestItemCount(manifest: ShareManifest | null): number {
  return manifest ? manifest.items.length + (manifest.truncated ?? 0) : 0;
}

const CROCKFORD = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/**
 * The 8-character code from what a player pasted: `RL-ABCD-EFGH`, lowercase,
 * spaces. Same rules as the server (`I`/`L` read as `1`, `O` as `0`).
 */
export function normalizeShareCode(input: string): string | null {
  const text = input
    .trim()
    .toUpperCase()
    .replace(/[\s_-]/g, "")
    .replace(/^RL/, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
  return CROCKFORD.test(text) ? text : null;
}

export function formatShareCode(code: string): string {
  return `RL-${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * The next page of market cards after `cards`. Pages are offsets into a
 * sorted list that can shift between loads (a new share, a like), so a card
 * may come again: it keeps its place and takes the newer figures.
 */
export function appendCards<T extends { id: string }>(
  cards: readonly T[],
  page: readonly T[],
): T[] {
  const fresh = new Map(page.map((card) => [card.id, card]));
  const kept = cards.map((card) => fresh.get(card.id) ?? card);
  const known = new Set(cards.map((card) => card.id));
  return [...kept, ...page.filter((card) => !known.has(card.id))];
}

/** A blob's address on the server (`MarketInfo.blobBase`). */
export function blobUrl(blobBase: string, sha: string): string {
  return `${blobBase}${sha}`;
}

/** Error codes with their own text (`share.market.error.*`). */
const KNOWN_ERRORS = new Set([
  "offline",
  "bad_response",
  "invalid_bundle",
  "audio_mismatch",
  "audio_quota_exceeded",
  "corrupt_download",
  "invalid_code",
  "no_credential",
  "invalid_credential",
  "io",
  "unauthorized",
  "client_banned",
  "rate_limited",
  "quota_exceeded",
  "content_rejected",
  "upgrade_required",
  "not_found",
  "gone",
  "not_owner",
  "payload_too_large",
  "invalid_audio",
  "public_disabled",
  "images_need_public",
  "invalid_image",
]);

export function marketErrorText(error: MarketError): string {
  if (KNOWN_ERRORS.has(error.code)) {
    return t(`share.market.error.${error.code}` as MessageKey);
  }
  return t("share.market.error.generic", {
    code: error.code,
    message: error.message,
  });
}

/** `1.2 MB`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// --- Public market ----------------------------------------------------------

/** Areas the market filters by, in the app's order. */
export const MARKET_DOMAINS = ["skill", "monster", "live", "damage"] as const;
export const MAX_TAGS = 8;
export const MAX_TAG_CHARS = 12;
export const MAX_NICKNAME = 16;

export type ListingFacets = {
  domains: Domain[];
  /** The spec the share is for; `null` fits every spec. */
  specCfgId: number | null;
  classKey: string | null;
};

/**
 * Which market filters a share belongs to. Its areas: those of everything the
 * author picked, but for a whole loadout only those of its monitored content
 * (every loadout carries each area's looks, so they say nothing). The
 * loadout's spec only when it holds skill content (boss timers or DPS columns
 * fit every spec).
 */
export function listingFacets(input: {
  entries: readonly { domain: Domain; category: Category }[];
  whole: boolean;
  specCfgId: number | null;
  classKey: string | null;
}): ListingFacets {
  const content = input.entries.filter((entry) => entry.category === "content");
  const domains = new Set(
    (input.whole ? content : input.entries).map((entry) => entry.domain),
  );
  const skill = content.some((entry) => entry.domain === "skill");
  const { specCfgId, classKey } = input;
  return {
    domains: MARKET_DOMAINS.filter((domain) => domains.has(domain)),
    specCfgId: skill ? specCfgId : null,
    classKey: skill ? classKey : null,
  };
}

/** The items of a bundle as facet entries (unknown kinds are left out). */
export function bundleEntries(
  bundle: ShareBundle,
): { domain: Domain; category: Category }[] {
  return bundle.items.flatMap((item) => {
    const kind = kindOf(item.kind);
    return kind ? [{ domain: kind.domain, category: kind.category }] : [];
  });
}

function tagKey(tag: string): string {
  return tag.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

/** Trimmed, deduplicated (ignoring case and width) tags within the limits,
 * like the server. */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim().replace(/\s+/g, " ").slice(0, MAX_TAG_CHARS);
    const key = tagKey(tag);
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length === MAX_TAGS) break;
  }
  return out;
}

/** The nickname, or `玩家#xxxxxx`. */
export function authorLabel(listing: {
  author: string;
  nickname: string | null;
}): string {
  return listing.nickname || t("share.market.author", { id: listing.author });
}

/** Compares dotted numeric versions (`0.3.1`); missing parts count as 0. */
export function compareAppVersions(a: string, b: string): number {
  const parse = (version: string) =>
    version.split(/[.+-]/).map((part) => Number.parseInt(part, 10) || 0);
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length, 3); i += 1) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff !== 0) return Math.sign(diff);
  }
  return 0;
}

/** Short, stable hash of an item's content (`canonical` JSON), to notice
 * changes between versions and local edits. */
export function itemHash(value: unknown): string {
  const text = canonical(value) ?? "";
  // cyrb53: two 32-bit lanes, plenty for telling versions of one item apart.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
