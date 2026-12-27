import { describe, expect, it } from "vitest";
import { getGameData } from "$lib/i18n/game-data";
import { searchBuffsByName } from "./buff-name-table";
import { searchMonsters } from "./monster-search";
import { hasDbmName, resolveDbmSkillName } from "./dbm-table";
import { lookupDamageIdName } from "./recount-table";
import { monsterSkillIdsOf, monsterSkillTiming } from "./monster-skill-timing";

const locales = ["zh-CN", "en-US", "ja-JP"] as const;
const legacyIds = [
  13028010101, 133901700101, 137020106, 137040102, 2220506003, 2240430101,
  2240430103,
];

describe("game data compatibility", () => {
  it("uses current Chinese names and keeps a previous name for an empty field", () => {
    const data = getGameData("zh-CN");
    expect(searchMonsters("多戈尔曼之王", "zh-CN")).toContainEqual(
      expect.objectContaining({ monsterId: 11245, name: "多戈尔曼之王" }),
    );
    expect(searchMonsters("山贼护卫", "zh-CN")).toContainEqual(
      expect.objectContaining({ monsterId: 11255, name: "山贼护卫" }),
    );
    expect(data.monsterInfoById[133117]?.Name).toBe("被腐蚀的黯影士兵");
    expect(data.sceneNames[1]).toBe("login");
    expect(data.recountTable[108]?.RecountName).toBe("爆破箭矢");
    expect(data.recountTable[108]?.DamageId).toEqual([322010800, 2220331101]);
  });

  it("keeps difficulty labels distinct for scenes with the same official name", () => {
    const { sceneNames } = getGameData("zh-CN");
    expect(sceneNames[1031]).toBe("普通-蒂娜精神之界");
    expect(sceneNames[1032]).toBe("困难-蒂娜精神之界");
    expect(sceneNames[1033]).toBe("大师-蒂娜精神之界");
    expect(sceneNames[1421]).toBe("幻华流月之野-普通");
  });

  it("finds user-defined buff aliases and the original name", () => {
    for (const keyword of ["霹雳符印", "Alias"]) {
      expect(
        searchBuffsByName(keyword, { 2200690: "Alias" }, null, "zh-CN"),
      ).toContainEqual(
        expect.objectContaining({ baseId: 2200690, name: "Alias" }),
      );
    }
  });

  it("keeps new and legacy entries in every catalog without locale fallback", () => {
    const source = getGameData("zh-CN");
    for (const locale of locales) {
      const data = getGameData(locale);
      for (const table of [
        "damageAttrIdNames",
        "monsterSkillNames",
        "monsterInfoById",
        "sceneNames",
      ] as const) {
        expect(Object.keys(data[table]).sort()).toEqual(
          Object.keys(source[table]).sort(),
        );
      }
      expect(data.buffNames.map((buff) => buff.Id)).toEqual(
        source.buffNames.map((buff) => buff.Id),
      );
      for (const id of [...legacyIds, 3376000, 384267102]) {
        expect(data.damageAttrIdNames[id]?.trim()).toBeTruthy();
      }
      expect(data.monsterSkillNames[941023]?.trim()).toBeTruthy();
      expect(data.monsterInfoById[11262]?.Name).toBeTruthy();
      expect(data.sceneNames[5921]?.trim()).toBeTruthy();
      expect(hasDbmName(103701101, locale)).toBe(true);
    }
    expect(
      resolveDbmSkillName(103701101, 1037011, { 103701101: "Custom" }),
    ).toBe("Custom");
  });

  it("groups new hits consistently and keeps old independent hits separate", () => {
    const memberships = (locale: (typeof locales)[number]) =>
      Object.values(getGameData(locale).recountTable).map(
        ({ Id, DamageId }) => [Id, DamageId],
      );
    for (const locale of locales) {
      const data = getGameData(locale);
      expect(memberships(locale)).toEqual(memberships("zh-CN"));
      expect(lookupDamageIdName(14701990101, locale)).toBe(
        data.recountTable[364]?.RecountName,
      );
      for (const id of [114170102, 120016280102]) {
        expect(
          Object.values(data.recountTable).some((row) =>
            row.DamageId.includes(id),
          ),
        ).toBe(false);
        expect(lookupDamageIdName(id, locale)).toBe(data.damageAttrIdNames[id]);
      }
    }
  });

  it("keeps the previous monster abilities alongside new attacks", () => {
    expect(monsterSkillIdsOf(11245)).toEqual(
      expect.arrayContaining([1123601, 1123602, 1124501]),
    );
    expect(monsterSkillTiming(10377103).singSeconds).toBe(14.63);
  });
});
