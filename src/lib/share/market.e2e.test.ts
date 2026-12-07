/**
 * @file Market end to end, window side. Driven by `scripts/e2e/market.mjs`,
 * which starts a real bptimer server and runs, in order:
 *
 * 1. `MARKET_E2E_PHASE=export` (here): an author's loadout goes through the
 *    real export pipeline (items, custom clip, manifest, market facets) into
 *    two versions of a bundle;
 * 2. the Rust market client (`src-tauri/src/market/e2e.rs`) publishes them
 *    through the server, has the share approved, browses, likes, opens each
 *    version like the wizard and fetches its clips by hash;
 * 3. `MARKET_E2E_PHASE=import` (here): the opened bundles are the exported
 *    ones without the audio bytes, import into another loadout, and the
 *    second version updates only what the author changed while flagging a
 *    local edit.
 *
 * Skipped unless `MARKET_E2E_DIR` is set, so `npm test` stays offline.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { MarketListing } from "$lib/bindings";
import { buildLoadoutPresets } from "$lib/config/loadout-presets";
import { applyPlan } from "./apply";
import { buildShareBundle, listRefs, readBundleText } from "./bundle";
import {
  buildImportRecord,
  localEdits,
  pinnedKeys,
  updateSelection,
} from "./imports";
import { buildManifest, bundleEntries, listingFacets } from "./market";
import {
  canonical,
  defaultSelectionOf,
  planImport,
  resolveSelection,
} from "./plan";
import { profileSetFromLegacy } from "./profile-set";
import { richProfileSet } from "./test-fixtures";
import { publishItems } from "./tree";
import type { ProfileSet, ShareBundle } from "./types";
import type { CatalogPhrase } from "./voice";
import { unpackBundle } from "./unpack";

const DIR = process.env["MARKET_E2E_DIR"];
const PHASE = process.env["MARKET_E2E_PHASE"];

const CLIP_ID = "imported_e2e";
const CHANGED = "dbm.skill|3310021";
const KEPT = "dbm.skill|3310022";
const ADDED = "dbm.skill|3310099";

/** 0.4 s of mono 16-bit PCM at 24 kHz, as the app stores imported clips. */
function wav(): Buffer {
  const rate = 24_000;
  const samples = Math.round(rate * 0.4);
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    data.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const PHRASES = new Map<string, CatalogPhrase>([
  [
    CLIP_ID,
    {
      id: CLIP_ID,
      name: "叮",
      text: "",
      language: "zhCn",
      customAudio: true,
      durationMs: 400,
    },
  ],
]);

/** The author's loadout: boss timers, one of them playing an imported clip.
 * Both versions start from the same loadout (its ids stay put between them). */
const AUTHOR = richProfileSet();

function authorSet(aliases: Record<string, string>): ProfileSet {
  const set = structuredClone(AUTHOR);
  set.monster.dbmAliases = aliases;
  set.monster.dbmVoiceConfigs = {
    "3310022": {
      onCast: {
        enabled: true,
        phrase: { source: "phrase", phraseId: CLIP_ID },
      },
    },
  };
  return set;
}

/** Exports like `session.exportBundle`, with a generated clip standing in
 * for the voice library. */
async function exportVersion(set: ProfileSet): Promise<{
  bundle: ShareBundle;
  manifest: unknown;
  domains: string[];
}> {
  const bundle = await buildShareBundle({
    set,
    refs: listRefs(set),
    phrases: PHRASES,
    includeAudio: true,
    readClip: async (phraseId) => {
      expect(phraseId).toBe(CLIP_ID);
      const bytes = wav();
      return {
        dataBase64: bytes.toString("base64"),
        sha256: createHash("sha256").update(bytes).digest("hex"),
        bytes: bytes.length,
        durationMs: 400,
        fileName: "叮.wav",
      };
    },
    fonts: [],
    meta: {
      title: "E2E 方案",
      description: "端到端测试",
      whole: true,
      loadoutName: set.name,
      classKey: set.skill.selectedClass,
      specCfgId: set.linkedTalentStageCfgId,
      frame: null,
    },
    appVersion: "0.3.1",
    locale: "zh-CN",
  });
  expect(bundle.assets.map((asset) => asset.id)).toEqual([CLIP_ID]);
  return {
    bundle,
    manifest: buildManifest(bundle, publishItems(set), 1, "zh-CN"),
    domains: listingFacets({
      entries: bundleEntries(bundle),
      whole: bundle.meta.whole,
      specCfgId: null,
      classKey: null,
    }).domains,
  };
}

function read(name: string): string {
  return readFileSync(join(DIR!, name), "utf8");
}

function write(name: string, value: unknown) {
  writeFileSync(join(DIR!, name), JSON.stringify(value));
}

function vanguard(): ProfileSet {
  const preset = buildLoadoutPresets("zh-CN").find(
    (item) => item.id === "vanguard",
  )!;
  return profileSetFromLegacy(preset.data).set;
}

function opened(name: string): ShareBundle {
  const result = readBundleText(read(name), []);
  if (!result.success) throw new Error(`${name}: ${result.error}`);
  return result.bundle;
}

describe.skipIf(!DIR || PHASE !== "export")("market e2e: export", () => {
  it("writes two versions of an author's share", async () => {
    const v1 = await exportVersion(
      authorSet({ "3310021": "撞球", "3310022": "分散" }),
    );
    const v2 = await exportVersion(
      authorSet({
        "3310021": "撞球！",
        "3310022": "分散",
        "3310099": "新机制",
      }),
    );
    expect(v1.domains).toContain("monster");
    write("bundle-v1.json", v1.bundle);
    write("manifest-v1.json", v1.manifest);
    write("bundle-v2.json", v2.bundle);
    write("manifest-v2.json", v2.manifest);
    write("facets.json", { domains: v1.domains });
  });
});

describe.skipIf(!DIR || PHASE !== "import")("market e2e: import", () => {
  it("opens exactly what was published, without the audio", () => {
    // The desktop side fetched every clip by hash and compared its bytes.
    for (const rev of ["v1", "v2"]) {
      const sent = JSON.parse(read(`bundle-${rev}.json`)) as ShareBundle;
      const got = JSON.parse(read(`opened-${rev}.json`)) as ShareBundle;
      expect(canonical(got)).toBe(
        canonical({
          ...sent,
          fonts: [],
          assets: sent.assets.map((asset) => ({ ...asset, data: "" })),
        }),
      );
    }
  });

  it("imports a share, then updates only what the author changed", () => {
    const listing = JSON.parse(read("listing-v1.json")) as MarketListing;
    const v1 = opened("opened-v1.json");
    const plan1 = planImport(unpackBundle(v1), vanguard(), {
      mode: "merge",
    });
    const { rows } = resolveSelection(plan1, defaultSelectionOf(plan1));
    expect(rows.map((row) => row.origin)).toEqual(
      expect.arrayContaining([CHANGED, KEPT]),
    );
    const after = applyPlan(plan1, rows, {
      useAuthorAudio: true,
      clipPhraseIds: new Map([[CLIP_ID, "local_clip"]]),
      resolveFontId: (id) => id,
    });
    expect(
      after.monster.monsterBuffPanels.find((p) => p.id === "burst"),
    ).toMatchObject({
      name: "Burst",
      position: { x: 440, y: 220 },
      scale: 1.25,
      entries: [
        { buffId: 501, scope: "global" },
        { buffId: 502, scope: "self" },
      ],
    });
    expect(after.monster.dbmAliases).toMatchObject({
      "3310021": "撞球",
      "3310022": "分散",
    });
    // The author's clip plays from the phrase the import created.
    expect(after.monster.dbmVoiceConfigs?.["3310022"]?.onCast?.phrase).toEqual({
      source: "phrase",
      phraseId: "local_clip",
    });

    const record = buildImportRecord({
      previous: null,
      listing: {
        listingId: listing.id,
        code: listing.code,
        title: listing.title,
        author: listing.author,
        rev: listing.rev,
      },
      loadoutId: "L1",
      bundle: v1,
      rows,
      target: after,
      now: Date.now(),
    });
    expect(record.rev).toBe(1);

    // The player renames one timer; the author publishes version 2.
    after.monster.dbmAliases = {
      ...after.monster.dbmAliases,
      "3310022": "我改的",
    };
    const listing2 = JSON.parse(read("listing-v2.json")) as MarketListing;
    expect(listing2.rev).toBe(2);
    const v2 = opened("opened-v2.json");
    const plan2 = planImport(unpackBundle(v2), after, {
      mode: "merge",
      pinned: pinnedKeys(record),
    });
    expect(updateSelection(plan2, v2, record)).toEqual(
      new Set([CHANGED, ADDED]),
    );
    expect(localEdits(plan2, record)).toEqual(new Set([KEPT]));
  });
});
