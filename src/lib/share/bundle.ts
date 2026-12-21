/**
 * @file Building a bundle from a loadout and reading one back.
 *
 * Reading only checks the envelope; each item is validated by its kind when
 * the bundle is unpacked (`share/unpack.ts`), so one bad item never rejects
 * the rest. Building runs the same check, so an export always reads back.
 * Old `resonance-logs-loadout` files are read as whole bundles.
 */
import * as v from "valibot";
import type { ExportedPhraseAudio } from "$lib/bindings";
import type { BuffComposite } from "$lib/buff-composites";
import { parseLoadoutExport, type LoadoutExport } from "$lib/loadout-import";
import {
  SKILL_DAMAGE_FONT_DATA_URL,
  SKILL_DAMAGE_FONT_MAX_LENGTH,
} from "$lib/skill-damage-settings";
import type { SkillDamageFont } from "$lib/skill-damage-settings";
import { keyIndex } from "./kind";
import { detachedPanels, omittedMonsterGeometry } from "./placement";
import { profileSetFromLegacy } from "./profile-set";
import { expandRowStyleRefs } from "./row-styles";
import { kindOf, kindOrder, KINDS } from "./registry";
import { readItem } from "./unpack";
import {
  MAX_SHARE_BUNDLE_CHARS,
  refId,
  SHARE_FORMAT,
  SHARE_KIND,
  type ItemRef,
  type ProfileSet,
  type ShareAsset,
  type ShareBundle,
  type ShareItem,
  type ShareMeta,
} from "./types";
import {
  CLIP_PREFIX,
  exportBinding,
  mapPhraseBindings,
  type CatalogPhrase,
} from "./voice";

/** Lowest app that reads every kind version this build writes. */
export const SHARE_MIN_APP = "0.0.0";
const MAX_ITEMS = 5_000;

// --- Build ------------------------------------------------------------------

/** Every item a set holds, in apply order. */
export function listRefs(set: ProfileSet): ItemRef[] {
  return KINDS.flatMap((kind) =>
    kind.list(set).map((key): ItemRef => ({ kind: kind.id, key })),
  );
}

/** `refs` plus everything they depend on, in apply order. */
export function withDeps(set: ProfileSet, refs: readonly ItemRef[]): ItemRef[] {
  const out = new Map<string, ItemRef>();
  const keys = keyIndex(set);
  const visit = (ref: ItemRef) => {
    const id = refId(ref);
    if (out.has(id)) return;
    const kind = kindOf(ref.kind);
    if (!kind || !keys(kind).has(ref.key)) return;
    out.set(id, ref);
    for (const dep of kind.deps?.(set, ref.key) ?? []) visit(dep);
  };
  for (const ref of refs) visit(ref);
  return [...out.values()].sort(
    (a, b) => kindOrder(a.kind) - kindOrder(b.kind),
  );
}

/** The item `ref` names, as this machine stores it. */
function localItem(set: ProfileSet, ref: ItemRef): ShareItem {
  const kind = kindOf(ref.kind)!;
  return {
    kind: ref.kind,
    v: kind.version,
    key: ref.key,
    data: kind.extract(set, ref.key),
  };
}

/** An item left out of an export: importing would reject it, so the local
 * data breaks its own schema (a bug, reported to the author). */
export type RejectedItem = { ref: ItemRef; issue: string };

/**
 * Items for `refs` (with their dependencies). Voice bindings are converted
 * for another machine; the result lists the library phrases whose custom
 * audio the bundle must carry. Each item, as written, passes the same check
 * importing runs; one that does not is left out and listed in `rejected`.
 */
export function buildItems(
  input: ProfileSet,
  refs: readonly ItemRef[],
  phrases: ReadonlyMap<string, CatalogPhrase>,
  includeAudio: boolean,
): { items: ShareItem[]; clipPhraseIds: string[]; rejected: RejectedItem[] } {
  // Panels following a shared style carry the values they draw with.
  const set = expandRowStyleRefs(input);
  const clips = new Set<string>();
  const items: ShareItem[] = [];
  const rejected: RejectedItem[] = [];
  const ordered = withDeps(set, refs);
  const layouts = detachedPanels(set, new Set(ordered.map(refId)));
  for (const ref of ordered) {
    const local = localItem(set, ref);
    const panels = layouts.get(refId(ref));
    if (panels) local.data = { ...(local.data as object), panels };
    const itemClips: string[] = [];
    const item = {
      ...local,
      data: mapPhraseBindings(local.data, (binding) => {
        const exported = exportBinding(binding, phrases, includeAudio);
        if (exported.source === "phrase")
          itemClips.push(exported.phraseId.slice(CLIP_PREFIX.length));
        return exported;
      }),
    };
    const read = readItem(item);
    if (read.status !== "ok") {
      rejected.push({ ref, issue: read.issue ?? read.status });
      continue;
    }
    items.push(item);
    for (const clip of itemClips) clips.add(clip);
  }
  if (rejected.length > 0) console.warn("share export rejected", rejected);
  return { items, clipPhraseIds: [...clips], rejected };
}

export function assembleBundle(input: {
  items: ShareItem[];
  assets: ShareAsset[];
  fonts: SkillDamageFont[];
  meta: ShareMeta;
  appVersion: string;
  locale: string;
}): ShareBundle {
  const fontIds = new Set(
    input.items.flatMap((item) => {
      const data = item.data as { fontId?: unknown } | null;
      return item.kind === "damage.group" && typeof data?.fontId === "string"
        ? [data.fontId]
        : [];
    }),
  );
  return {
    kind: SHARE_KIND,
    format: SHARE_FORMAT,
    createdBy: { app: input.appVersion, locale: input.locale },
    requires: { minApp: SHARE_MIN_APP },
    meta: input.meta,
    items: input.items,
    assets: input.assets,
    fonts: input.fonts.filter((font) => fontIds.has(font.id)),
  };
}

/**
 * The bundle of `refs`: the items with their dependencies, the custom clips
 * they play and the fonts they use. What needs the app (the voice library's
 * clip bytes) comes in through `readClip`.
 */
export async function buildShareBundle(input: {
  set: ProfileSet;
  refs: readonly ItemRef[];
  phrases: ReadonlyMap<string, CatalogPhrase>;
  includeAudio: boolean;
  readClip: (phraseId: string) => Promise<ExportedPhraseAudio>;
  fonts: SkillDamageFont[];
  meta: ShareMeta;
  appVersion: string;
  locale: string;
}): Promise<ShareBundle> {
  const { items, clipPhraseIds } = buildItems(
    input.set,
    input.refs,
    input.phrases,
    input.includeAudio,
  );
  const assets: ShareAsset[] = [];
  for (const phraseId of clipPhraseIds) {
    const audio = await input.readClip(phraseId);
    const phrase = input.phrases.get(phraseId)!;
    assets.push({
      id: phraseId,
      type: "audio/wav",
      sha256: audio.sha256,
      bytes: audio.bytes,
      durationMs: audio.durationMs,
      fileName: audio.fileName,
      name: phrase.name,
      text: phrase.text,
      language: phrase.language,
      data: audio.dataBase64,
    });
  }
  return assembleBundle({
    items,
    assets,
    fonts: input.fonts,
    meta: input.meta,
    appVersion: input.appVersion,
    locale: input.locale,
  });
}

/** A file or copied text over `MAX_SHARE_BUNDLE_CHARS`: it could not be
 * imported again (custom audio and damage-number fonts make it that big). */
export class ShareTooLargeError extends Error {
  constructor(readonly chars: number) {
    super(`${chars} characters; at most ${MAX_SHARE_BUNDLE_CHARS}`);
    this.name = "ShareTooLargeError";
  }
}

/**
 * The bundle as a file or copied text holds it.
 *
 * @throws {ShareTooLargeError} past what `readBundleText` takes.
 */
export function bundleText(bundle: ShareBundle): string {
  const text = JSON.stringify(bundle);
  if (text.length > MAX_SHARE_BUNDLE_CHARS) {
    throw new ShareTooLargeError(text.length);
  }
  return text;
}

// --- Read -------------------------------------------------------------------

const assetSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  type: v.literal("audio/wav"),
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  bytes: v.pipe(v.number(), v.integer(), v.minValue(0)),
  durationMs: v.pipe(v.number(), v.minValue(0)),
  fileName: v.optional(v.string(), "clip.wav"),
  name: v.optional(v.string(), ""),
  text: v.optional(v.string(), ""),
  language: v.optional(v.picklist(["zhCn", "enUs", "jaJp"]), "zhCn"),
  data: v.string(),
});

const fontSchema = v.object({
  id: v.string(),
  name: v.string(),
  dataUrl: v.pipe(
    v.string(),
    v.maxLength(SKILL_DAMAGE_FONT_MAX_LENGTH),
    v.regex(SKILL_DAMAGE_FONT_DATA_URL),
  ),
});

const positive = v.pipe(v.number(), v.finite(), v.minValue(1));

/** A frame that does not read is no frame: positions import as written. So
 * is one without the game window, which says nothing to adapt them from. */
const finite = v.pipe(v.number(), v.finite());
const frameRectSchema = v.object({
  left: finite,
  top: finite,
  width: positive,
  height: positive,
});
const frameSchema = v.fallback(
  v.nullable(
    v.object({
      width: positive,
      height: positive,
      game: frameRectSchema,
      // Unreadable boxes only lose the grouping, not the frame.
      panels: v.optional(
        v.fallback(
          v.array(
            v.object({
              at: v.object({ x: finite, y: finite }),
              box: v.object({
                left: finite,
                top: finite,
                width: v.pipe(finite, v.minValue(0)),
                height: v.pipe(finite, v.minValue(0)),
              }),
            }),
          ),
          [],
        ),
        [],
      ),
    }),
  ),
  null,
);

const metaSchema = v.object({
  title: v.optional(v.string(), ""),
  description: v.optional(v.string(), ""),
  whole: v.optional(v.boolean(), false),
  loadoutName: v.optional(v.nullable(v.string()), null),
  classKey: v.optional(v.nullable(v.string()), null),
  specCfgId: v.optional(v.nullable(v.number()), null),
  frame: v.optional(frameSchema, null),
});

const bundleSchema = v.pipe(
  v.object({
    kind: v.literal(SHARE_KIND),
    format: v.literal(SHARE_FORMAT),
    createdBy: v.optional(v.object({ app: v.string(), locale: v.string() }), {
      app: "",
      locale: "",
    }),
    requires: v.optional(v.object({ minApp: v.string() }), {
      minApp: SHARE_MIN_APP,
    }),
    meta: v.optional(metaSchema, {}),
    items: v.pipe(
      v.array(
        v.object({
          kind: v.pipe(v.string(), v.regex(/^[a-z]+(\.[a-zA-Z]+)+$/)),
          v: v.pipe(v.number(), v.integer(), v.minValue(1)),
          key: v.string(),
          data: v.unknown(),
        }),
      ),
      v.maxLength(MAX_ITEMS),
    ),
    assets: v.optional(v.array(assetSchema), []),
    fonts: v.optional(v.array(fontSchema), []),
  }),
  v.check(
    (bundle) =>
      new Set(bundle.items.map((item) => refId(item))).size ===
      bundle.items.length,
    "duplicate item",
  ),
);

export type BundleReadError =
  | "tooLarge"
  | "notJson"
  | "unknownFormat"
  | "invalid";

export type BundleReadResult =
  | { success: true; bundle: ShareBundle; legacy: boolean }
  | { success: false; error: BundleReadError; issues: string[] };

function issuesOf(issues: readonly v.BaseIssue<unknown>[]): string[] {
  return issues.slice(0, 5).map((issue) => {
    const path = v.getDotPath(issue);
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}

/** A parsed v2 loadout file as a whole bundle. */
export function bundleFromLegacyExport(
  data: LoadoutExport,
  localComposites: readonly BuffComposite[] = [],
): ShareBundle {
  const { set, fonts } = profileSetFromLegacy(data, localComposites);
  // A loadout file is this machine's own: bindings stay as stored, and the
  // import keeps the phrases the machine still has.
  return assembleBundle({
    items: withDeps(set, listRefs(set)).map((ref) => localItem(set, ref)),
    assets: [],
    fonts,
    meta: {
      title: data.name,
      description: "",
      whole: true,
      loadoutName: data.name,
      classKey: set.skill.selectedClass,
      specCfgId: data.linkedTalentStageCfgId ?? null,
      frame: null,
    },
    appVersion: "",
    locale: "",
  });
}

/** Parsing a v2 file backfills the fields needed for rendering. Preserve
 * which geometry it actually supplied, just like an older share bundle. */
function retainLegacyFields(bundle: ShareBundle, raw: LoadoutExport) {
  for (const item of bundle.items) {
    if (item.kind === "layout.skill" || item.kind === "layout.monster") {
      const source =
        item.kind === "layout.skill" ? raw.skillProfile : raw.monsterProfile;
      const layout = item.data as typeof source;
      for (const field of ["overlayPositions", "overlaySizes"] as const)
        for (const key of Object.keys(layout[field]))
          if (!Object.hasOwn(source[field], key))
            Reflect.deleteProperty(layout[field], key);
    }
    if (item.kind === "monster.style") {
      const omitted = omittedMonsterGeometry(raw.monsterProfile);
      const style = item.data as ProfileSet["monster"];
      for (const key of omitted.offsets)
        Reflect.deleteProperty(style.teammateCdPanelStyle.slots[key], "nudge");
      if (omitted.rosterWidth) delete style.rosterPanelStyle.rowWidth;
    }
  }
}

/**
 * Reads a bundle (or a v2 loadout file). `localComposites` are this
 * install's composite buffs, which a v2 file may reference.
 */
export function readBundle(
  input: unknown,
  localComposites: readonly BuffComposite[] = [],
): BundleReadResult {
  const kind = (input as { kind?: unknown } | null)?.kind;
  if (kind === "resonance-logs-loadout") {
    const parsed = parseLoadoutExport(input);
    if (!parsed.success) {
      return { success: false, error: "invalid", issues: parsed.issues };
    }
    const bundle = bundleFromLegacyExport(parsed.output, localComposites);
    retainLegacyFields(bundle, input as LoadoutExport);
    return { success: true, legacy: true, bundle };
  }
  if (kind !== SHARE_KIND) {
    return { success: false, error: "unknownFormat", issues: [] };
  }
  const format = (input as { format?: unknown }).format;
  if (typeof format === "number" && format > SHARE_FORMAT) {
    return { success: false, error: "unknownFormat", issues: [] };
  }
  const result = v.safeParse(bundleSchema, input);
  if (!result.success) {
    return {
      success: false,
      error: "invalid",
      issues: issuesOf(result.issues),
    };
  }
  return {
    success: true,
    legacy: false,
    bundle: result.output as ShareBundle,
  };
}

export function readBundleText(
  text: string,
  localComposites: readonly BuffComposite[] = [],
): BundleReadResult {
  if (text.length > MAX_SHARE_BUNDLE_CHARS) {
    return { success: false, error: "tooLarge", issues: [] };
  }
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    return { success: false, error: "notJson", issues: [] };
  }
  return readBundle(input, localComposites);
}
