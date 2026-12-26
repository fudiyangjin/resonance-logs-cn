import { describe, expect, it } from "vitest";
import {
  expandBuffSelection,
  getBuffIdsByCategory,
  resolveBuffCategoryKey,
  resolveBuffDisplayName,
  searchBuffCandidates,
  searchBuffsByName,
} from "./buff-name-table";

describe("buff categories", () => {
  it("keeps food and alchemy members after the official name update", () => {
    const food = getBuffIdsByCategory("food");
    const alchemy = getBuffIdsByCategory("alchemy");
    expect(food).toHaveLength(190);
    expect(food).toContain(2032011);
    expect(food).toContain(2032411);
    expect(alchemy).toHaveLength(264);
    expect(alchemy).toContain(2033011);
    expect(alchemy).toContain(2033411);
    expect(resolveBuffCategoryKey(2032011)).toBe("food");
    expect(resolveBuffCategoryKey(2033011)).toBe("alchemy");
  });

  it("displays the new buff names in each locale and retains user aliases", () => {
    expect(resolveBuffDisplayName(2110190, {}, "zh-CN")).toBe("魔素共鸣");
    expect(resolveBuffDisplayName(2110190, {}, "en-US")).toBe(
      "Magicule Resonance",
    );
    expect(resolveBuffDisplayName(2110190, {}, "ja-JP")).toBe("魔素共鳴");
    expect(
      resolveBuffDisplayName(2110190, { "2110190": "Custom" }, "ja-JP"),
    ).toBe("Custom");
    expect(resolveBuffDisplayName(3040011, {}, "en-US")).toBe("#3040011");
  });

  it("excludes unrelated buffs that share the category icons", () => {
    // 海风之宴 and 沉梦抗性1生效 share the food and alchemy icons.
    expect(resolveBuffCategoryKey(2010003)).toBeUndefined();
    expect(resolveBuffCategoryKey(2010064)).toBeUndefined();
  });

  it("expands selected categories into monitored ids without duplicates", () => {
    const ids = expandBuffSelection([2032011], ["food", "alchemy"]);
    expect(ids).toHaveLength(454);
    expect(ids).toContain(2032011);
    expect(ids).toContain(2033011);
  });
});

describe("searchBuffCandidates", () => {
  const composites = [
    { id: -5, name: "箭雨组合", memberIds: [91_234_567, 91_234_568] },
    {
      id: -6,
      name: "任一箭雨",
      memberIds: [91_234_567, 91_234_568],
      minActive: 1,
    },
    {
      id: -7,
      name: "最急箭雨",
      memberIds: [91_234_568, 91_234_567],
      mode: "mostUrgent" as const,
    },
  ];
  const aliases = {
    "-5": "箭雨组合",
    "-6": "任一箭雨",
    "-7": "最急箭雨",
    "91234567": "箭雨甲",
  };

  it("matches composites by name or member name, ahead of catalog buffs", () => {
    expect(searchBuffCandidates("箭雨组合", aliases, composites)[0]).toEqual({
      baseId: -5,
      name: "箭雨组合",
      hasSpriteFile: false,
      inCatalog: true,
      composite: { minActive: 2, memberCount: 2, mode: undefined },
    });

    const byMember = searchBuffCandidates("箭雨甲", aliases, composites);
    expect(byMember.slice(0, 3)).toMatchObject([
      { baseId: -5, composite: { minActive: 2, memberCount: 2 } },
      { baseId: -6, name: "任一箭雨", composite: { minActive: 1 } },
      {
        baseId: -7,
        name: "最急箭雨",
        composite: { minActive: 1, memberCount: 2, mode: "mostUrgent" },
      },
    ]);
  });

  it("returns plain catalog results when no composite matches", () => {
    const results = searchBuffCandidates("#91234567", aliases, composites);
    expect(results.map((item) => item.baseId)).toEqual([91_234_567]);
    expect(searchBuffCandidates("  ", aliases, composites)).toEqual([]);
  });
});

describe("resolveBuffDisplayName", () => {
  it("reads one alias key without rebuilding the alias table", () => {
    const aliases = {
      "11": "  迅捷  ",
      "12": "坚韧",
    };
    expect(resolveBuffDisplayName(11, aliases)).toBe("迅捷");
    expect(resolveBuffDisplayName(12, aliases)).toBe("坚韧");
  });

  it("falls back to the catalog id when the alias is blank", () => {
    expect(resolveBuffDisplayName(91_234_567, { "91234567": "   " })).toBe(
      "#91234567",
    );
  });
});

describe("searchBuffsByName", () => {
  it("surfaces a catalog entry with an empty NameDesign by exact id", () => {
    const results = searchBuffsByName("2033171");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      baseId: 2_033_171,
      name: "#2033171",
      inCatalog: false,
    });
  });

  it("surfaces an id missing from BuffName.json entirely", () => {
    const results = searchBuffsByName("91234567");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      baseId: 91_234_567,
      name: "#91234567",
      inCatalog: false,
    });
  });

  it("accepts a leading # for exact id search", () => {
    const results = searchBuffsByName("#91234567");
    expect(results).toHaveLength(1);
    expect(results[0]?.baseId).toBe(91_234_567);
  });

  it("does not duplicate a catalogued buff on exact id search", () => {
    const results = searchBuffsByName("866438");
    const matches = results.filter((item) => item.baseId === 866_438);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.inCatalog).toBe(true);
  });

  it.each(["0", "2147483648", "abc"])(
    "does not synthesize a result for %s",
    (keyword) => {
      const results = searchBuffsByName(keyword);
      expect(results.some((item) => !item.inCatalog)).toBe(false);
    },
  );

  it("keeps the synthesized result within a small limit", () => {
    const results = searchBuffsByName("91234567", undefined, 3);
    expect(results.some((item) => item.baseId === 91_234_567)).toBe(true);
  });
});
