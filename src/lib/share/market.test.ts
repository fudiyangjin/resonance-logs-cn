import { describe, expect, it } from "vitest";
import fixtures from "../../../docs/market-fixtures.json";
import { buildLoadoutPresets } from "$lib/config/loadout-presets";
import { readBundleText } from "./bundle";
import {
  appendCards,
  buildManifest,
  compareAppVersions,
  formatShareCode,
  itemHash,
  listingFacets,
  manifestItemCount,
  normalizeShareCode,
  normalizeTags,
} from "./market";
import { richProfileSet, wholeBundle } from "./test-fixtures";
import { publishItems } from "./tree";

describe("share codes", () => {
  it("accepts the spellings players paste", () => {
    for (const input of [
      "RL-AB12-CD34",
      "rl-ab12-cd34",
      " ab12 cd34 ",
      "AB12CD34",
    ]) {
      expect(normalizeShareCode(input)).toBe("AB12CD34");
    }
    // Letters Crockford Base32 leaves out read as their look-alike digits.
    expect(normalizeShareCode("RL-ABlO-CDI4")).toBe("AB10CD14");
    expect(formatShareCode("AB12CD34")).toBe("RL-AB12-CD34");
  });

  it("no longer reads share page links (the site has no share page)", () => {
    expect(normalizeShareCode("https://bptimer.cn/s/AB12CD34")).toBeNull();
  });

  it("rejects anything else", () => {
    for (const input of ["", "RL-AB12", "AB12CD345", "AB12-CD3U", "分享码"]) {
      expect(normalizeShareCode(input)).toBeNull();
    }
  });
});

describe("manifests", () => {
  it("label every bundle item by section", () => {
    const set = richProfileSet();
    const bundle = wholeBundle(set);
    const manifest = buildManifest(bundle, publishItems(set), 3, "zh-CN");
    expect(manifest.items).toHaveLength(bundle.items.length);
    expect(manifest.truncated).toBeUndefined();
    expect(manifest.voice).toEqual({ bindings: 3, clips: 0, clipBytes: 0 });
    for (const item of manifest.items) {
      expect(manifest.kinds[item.kind]).toBeTruthy();
      expect([
        "skill",
        "monster",
        "live",
        "damage",
        "appearance",
        "layout",
      ]).toContain(item.section);
    }
  });

  it("stay under the server's size limit", () => {
    const set = richProfileSet();
    const bundle = wholeBundle(set);
    const many = Array.from({ length: 800 }, (_, i) => ({
      kind: "dbm.skill",
      v: 1,
      key: String(1000 + i),
      data: {},
    }));
    const long = { ...bundle, items: [...bundle.items, ...many] };
    const labels = many.map((item) => ({
      id: `${item.kind}|${item.key}`,
      kind: "dbm.skill" as const,
      domain: "monster" as const,
      category: "content" as const,
      title: "很长的技能名称".repeat(4),
      subtitle: "说明".repeat(20),
      disabled: false,
    }));
    const manifest = buildManifest(
      long,
      [...publishItems(set), ...labels],
      0,
      "zh-CN",
    );
    expect(
      new TextEncoder().encode(JSON.stringify(manifest)).length,
    ).toBeLessThanOrEqual(30 * 1024);
    expect(manifest.truncated).toBeGreaterThan(0);
    expect(manifestItemCount(manifest)).toBe(long.items.length);
  });

  it("match the shape the server fixtures use", () => {
    const sample = fixtures.valid[0]!.manifest;
    expect(sample.v).toBe(1);
    expect(Object.keys(sample.voice).sort()).toEqual([
      "bindings",
      "clipBytes",
      "clips",
    ]);
    expect(sample.items.every((item) => "section" in item)).toBe(true);
  });
});

/** The server's envelope rules (`bptimer-main/apps/server/src/market/validate.rs`). */
function envelopeProblems(value: unknown, path = "$", depth = 0): string[] {
  const forbidden = [
    "secret",
    "token",
    "apikey",
    "password",
    "packagepath",
    "transformerpath",
  ];
  if (depth > 32) return [`${path}: too deep`];
  if (typeof value === "string") {
    const problems: string[] = [];
    if (new TextEncoder().encode(value).length > 4096)
      problems.push(`${path}: long string`);
    if (value.trimStart().toLowerCase().startsWith("data:"))
      problems.push(`${path}: data url`);
    return problems;
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, i) =>
      envelopeProblems(item, `${path}[${i}]`, depth + 1),
    );
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => [
      ...(forbidden.includes(key.toLowerCase())
        ? [`${path}.${key}: forbidden key`]
        : []),
      ...envelopeProblems(child, `${path}.${key}`, depth + 1),
    ]);
  }
  return [];
}

describe("uploaded bundles", () => {
  it("pass the server's envelope rules", () => {
    const bundles = [
      wholeBundle(richProfileSet()),
      ...buildLoadoutPresets("zh-CN").flatMap((preset) => {
        const read = readBundleText(JSON.stringify(preset.data));
        return read.success ? [read.bundle] : [];
      }),
    ];
    expect(bundles.length).toBeGreaterThan(1);
    for (const bundle of bundles) {
      // As uploaded: no font files, clip bytes stored separately.
      const uploaded = {
        ...bundle,
        fonts: [],
        assets: bundle.assets.map((asset) => ({ ...asset, data: "" })),
      };
      expect(envelopeProblems(uploaded)).toEqual([]);
      for (const item of bundle.items) {
        expect(item.kind).toMatch(/^[a-z]+(\.[A-Za-z]+)+$/);
        expect(item.key.length).toBeLessThanOrEqual(64);
      }
    }
  });
});

describe("public market helpers", () => {
  it("gives a spec only to shares with skill content", () => {
    const monster = [
      { domain: "monster" as const, category: "content" as const },
    ];
    const skill = [
      ...monster,
      { domain: "skill" as const, category: "content" as const },
      { domain: "damage" as const, category: "layout" as const },
    ];
    const facets = (
      entries: Parameters<typeof listingFacets>[0]["entries"],
      whole: boolean,
    ): ReturnType<typeof listingFacets> =>
      listingFacets({ entries, whole, specCfgId: 5, classKey: "moonblade" });
    expect(facets(monster, false)).toEqual({
      domains: ["monster"],
      specCfgId: null,
      classKey: null,
    });
    // A partial share is about everything picked; a whole loadout is about its content.
    expect(facets(skill, false).domains).toEqual([
      "skill",
      "monster",
      "damage",
    ]);
    expect(facets(skill, true)).toEqual({
      domains: ["skill", "monster"],
      specCfgId: 5,
      classKey: "moonblade",
    });
    // Looks alone (DPS columns, say) still find their area.
    expect(
      facets([{ domain: "live", category: "appearance" }], false).domains,
    ).toEqual(["live"]);
  });

  it("normalizes tags like the server (shared fixture)", () => {
    expect(normalizeTags(fixtures.tags.input)).toEqual(
      fixtures.tags.normalized,
    );
  });

  it("caps tag length and count", () => {
    expect(
      normalizeTags([
        " S4 ",
        "老二",
        "s4",
        "",
        "Ｓ４",
        "一二三四五六七八九十一二三",
      ]),
    ).toEqual(["S4", "老二", "一二三四五六七八九十一二"]);
    expect(
      normalizeTags(Array.from({ length: 10 }, (_, i) => `t${i}`)),
    ).toHaveLength(8);
  });

  it("compares app versions numerically", () => {
    expect(compareAppVersions("0.10.0", "0.9.9")).toBe(1);
    expect(compareAppVersions("1.2", "1.2.0")).toBe(0);
    expect(compareAppVersions("0.3.1", "0.3.2")).toBe(-1);
  });

  it("hashes content regardless of key order", () => {
    expect(itemHash({ a: 1, b: [2, 3] })).toBe(itemHash({ b: [2, 3], a: 1 }));
    expect(itemHash({ a: 1 })).not.toBe(itemHash({ a: 2 }));
  });
});

describe("market pages", () => {
  it("appends a page without repeating cards that moved up", () => {
    const first = [
      { id: "a", likes: 1 },
      { id: "b", likes: 1 },
    ];
    // A like moved "b" down: the next page starts with it again.
    const next = [
      { id: "b", likes: 2 },
      { id: "c", likes: 0 },
    ];
    expect(appendCards(first, next)).toEqual([
      { id: "a", likes: 1 },
      { id: "b", likes: 2 },
      { id: "c", likes: 0 },
    ]);
    expect(appendCards([], next)).toEqual(next);
  });
});
