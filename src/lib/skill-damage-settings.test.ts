import { describe, expect, expectTypeOf, it } from "vitest";
import {
  createDamageProfileContent,
  createDamageStateContent,
  createSkillDamageGroup,
  createSkillDamageProfile,
  damageContent,
  isValidSkillDamageFontDataUrl,
  mergeSkillDamageFonts,
  normalizeSkillDamageGroup,
  normalizeSkillDamageState,
  skillDamageFontId,
  skillDamageRuntimeSnapshot,
} from "./skill-damage-settings";

describe("skill damage settings normalization", () => {
  it("keeps portable geometry out of shared profiles and their copies", () => {
    const original = createSkillDamageProfile("Original");
    original.groups[0]!.layout = { x: 17, y: 35, scale: 1.6 };
    original.groups[0]!.entries = [{ skillId: 42, alias: "A" }];
    const content = damageContent(original);
    expectTypeOf(content.groups[0]!).not.toHaveProperty("layout");
    expect(content.id).toBe(original.id);
    expect(content.groups[0]).not.toHaveProperty("layout");
    expect(
      createDamageStateContent().profiles[0]!.groups[0],
    ).not.toHaveProperty("layout");
    const copy = createDamageProfileContent("Copy", original);
    expect(copy.id).not.toBe(original.id);
    expect(copy.groups).toEqual(content.groups);
    copy.groups[0]!.entries[0]!.alias = "B";
    expect(original.groups[0]).toMatchObject({
      entries: [{ alias: "A" }],
      layout: { x: 17, y: 35, scale: 1.6 },
    });
  });

  it("always keeps one profile, each starting with an editable group", () => {
    for (const input of [undefined, null, {}, { profiles: [] }]) {
      const state = normalizeSkillDamageState(input);
      expect(state.profiles).toHaveLength(1);
      expect(state.profiles[0]!.groups).toHaveLength(1);
      expect(state.profiles[0]!.enabled).toBe(false);
    }
  });

  it("drops duplicate profile and group ids", () => {
    const profile = createSkillDamageProfile("A");
    const group = profile.groups[0]!;
    profile.groups = [group, { ...group }];
    const state = normalizeSkillDamageState({ profiles: [profile, profile] });
    expect(state.profiles).toHaveLength(1);
    expect(state.profiles[0]!.groups).toHaveLength(1);
  });

  it("clamps ranges and replaces invalid values with defaults", () => {
    const group = normalizeSkillDamageGroup({
      id: "g",
      entries: [
        { skillId: 5, alias: "a" },
        { skillId: 5, alias: "duplicate" },
        { skillId: -1, alias: "negative" },
        { skillId: 1.5 },
        "junk",
      ],
      maxVisible: 20,
      durationMs: 5,
      labelMode: "sideways",
      fontWeight: 450,
      fontSize: 1000,
      iconBackground: { mode: "gradient", color: "#abcdef", endColor: "red" },
      numberStyle: { outlineWidth: -3, fill: { color: "nope" } },
      layout: { x: 12, y: Number.NaN, scale: 10 },
    });
    expect(group.id).toBe("g");
    expect(group.entries).toEqual([{ skillId: 5, alias: "a" }]);
    expect(group.maxVisible).toBe(8);
    expect(group.durationMs).toBe(100);
    expect(group.labelMode).toBe("text");
    expect(group.fontWeight).toBe(700);
    expect(group.fontSize).toBe(120);
    expect(group.iconBackground).toMatchObject({
      mode: "gradient",
      color: "#abcdef",
      endColor: "#abcdef",
    });
    expect(group.numberStyle.outlineWidth).toBe(0);
    expect(group.numberStyle.fill.color).toBe("#ffd86b");
    expect(group.layout).toEqual({ x: 12, y: 300, scale: 2.5 });
  });

  it("staggers new groups so they do not overlap", () => {
    expect(createSkillDamageGroup("", 0).layout.y).not.toBe(
      createSkillDamageGroup("", 1).layout.y,
    );
  });
});

describe("skillDamageRuntimeSnapshot", () => {
  const off = { watchedSkillKeys: [], watchedCastIds: [], monitorAll: false };

  it("collects enabled groups of an enabled profile, deduplicated and sorted", () => {
    const profile = createSkillDamageProfile("");
    const first = profile.groups[0]!;
    first.entries = [
      { skillId: 30, alias: "" },
      { skillId: 10, alias: "" },
    ];
    const second = createSkillDamageGroup("", 1);
    second.entries = [{ skillId: 10, alias: "" }];
    const disabled = createSkillDamageGroup("", 2);
    disabled.enabled = false;
    disabled.entries = [{ skillId: 99, alias: "" }];
    profile.groups = [first, second, disabled];

    expect(skillDamageRuntimeSnapshot(profile)).toEqual(off);
    profile.enabled = true;
    expect(skillDamageRuntimeSnapshot(profile)).toEqual({
      ...off,
      watchedSkillKeys: [10, 30],
    });
    expect(skillDamageRuntimeSnapshot(null)).toEqual(off);
  });

  it("watches trigger skills and preset casts only for the window rule in use", () => {
    const profile = createSkillDamageProfile("");
    profile.enabled = true;
    const group = profile.groups[0]!;
    group.entries = [{ skillId: 10, alias: "" }];
    group.continuousStartSkillIds = [20];
    group.continuousEndSkillIds = [30];
    group.continuousCastPreset = "infusion";

    // Merge mode ignores every continuous setting.
    group.continuousWindowMode = "skills";
    expect(skillDamageRuntimeSnapshot(profile)).toEqual({
      ...off,
      watchedSkillKeys: [10],
    });
    group.displayMode = "continuous";
    expect(skillDamageRuntimeSnapshot(profile)).toEqual({
      ...off,
      watchedSkillKeys: [10, 20, 30],
    });
    group.continuousWindowMode = "cast";
    expect(skillDamageRuntimeSnapshot(profile)).toEqual({
      ...off,
      watchedSkillKeys: [10],
      watchedCastIds: [1520],
    });
    group.continuousWindowMode = "rolling";
    expect(skillDamageRuntimeSnapshot(profile)).toEqual({
      ...off,
      watchedSkillKeys: [10],
    });
  });
});

describe("skill damage fonts", () => {
  const url = "data:font/woff2;base64,AAAA";

  it("identifies fonts by content", () => {
    expect(skillDamageFontId(url)).toBe(skillDamageFontId(url));
    expect(skillDamageFontId(url)).not.toBe(skillDamageFontId(`${url}B`));
    expect(skillDamageFontId(url)).toMatch(/^font_[0-9a-f]{16}$/);
  });

  it("stores each font once", () => {
    const font = { id: skillDamageFontId(url), name: "A", dataUrl: url };
    expect(mergeSkillDamageFonts([font], [{ ...font, name: "B" }])).toEqual([
      font,
    ]);
  });

  it("accepts only base64 data URLs", () => {
    expect(isValidSkillDamageFontDataUrl(url)).toBe(true);
    expect(isValidSkillDamageFontDataUrl("https://example.com/a.woff2")).toBe(
      false,
    );
    expect(isValidSkillDamageFontDataUrl(42)).toBe(false);
  });
});
