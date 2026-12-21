import { describe, expect, it } from "vitest";
import * as v from "valibot";
import {
  DEFAULT_TEXT_ROW_TRACK,
  adoptRowWidthFromGap,
  textRowSizes,
  detachRowStyle,
  ensureRowStyles,
  followRowStyle,
  legacyRowWidth,
  ownRowStylePatch,
  rowStyleValues,
  splitRowStylePatch,
  type RowStyle,
  ROW_HEIGHT_MAX,
  ROW_WIDTH_MIN,
  TEXT_ROW_PANELS,
  autoRowHeight,
  ensureTextRowLayout,
  ensureTextRowTrack,
  hasBarTrack,
  rowIconsOn,
  textRowHeight,
  textRowMotion,
  textRowTrackCss,
} from "./hud-text-row";
import { customPanelGroupSchema } from "./loadout-import";
import {
  detachRowStyles,
  mapMonsterRowStyles,
  mapSkillRowStyles,
  rowStyleRefsOf,
} from "./row-style-refs";
import {
  createDefaultCustomPanelGroup,
  createDefaultCustomPanelStyle,
} from "./settings-store";
import {
  ensureTextBuffPanelStyle,
  normalizeCustomPanelStyle,
} from "./skill-monitor-normalize";

describe("row layout", () => {
  it("keeps only the fields that are set, clamped", () => {
    expect(ensureTextRowLayout(undefined)).toEqual({});
    expect(ensureTextRowLayout({ rowWidth: 50, rowHeight: 99.6 })).toEqual({
      rowWidth: ROW_WIDTH_MIN,
      rowHeight: ROW_HEIGHT_MAX,
    });
    expect(
      ensureTextRowLayout({
        rowWidth: Number.NaN,
        rowHeight: "30" as unknown as number,
        showIcon: false,
      }),
    ).toEqual({});
    expect(ensureTextRowLayout({ showIcon: true })).toEqual({ showIcon: true });
  });

  it("makes a bar as tall as its text unless set", () => {
    expect(autoRowHeight(10)).toBe(20);
    expect(autoRowHeight(14)).toBe(21);
    expect(autoRowHeight(28)).toBe(38);
    expect(textRowHeight({ fontSize: 14 })).toBe(21);
    expect(textRowHeight({ fontSize: 14, rowHeight: 30 })).toBe(30);
  });

  it("draws icons only on panels whose rows have them", () => {
    expect(rowIconsOn("customGroup", { showIcon: true })).toBe(true);
    expect(rowIconsOn("customGroup", {})).toBe(false);
    expect(rowIconsOn("hp", { showIcon: true })).toBe(false);
    expect(rowIconsOn("roster", { showIcon: true })).toBe(false);
  });

  it("gives every text-row panel and the roster a bar track", () => {
    for (const panel of Object.keys(TEXT_ROW_PANELS)) {
      expect(hasBarTrack(panel as keyof typeof TEXT_ROW_PANELS)).toBe(true);
    }
    expect(hasBarTrack("roster")).toBe(true);
    expect(hasBarTrack("teammateCd")).toBe(false);
    expect(hasBarTrack("buffCoverage")).toBe(false);
  });

  it("moves a countdown bar from its deadline, any other bar statically", () => {
    const base = {
      key: "k",
      label: "L",
      valueText: "",
      progressPercent: 40,
      showProgress: true,
    };
    expect(textRowMotion(base)).toEqual({ kind: "static", scale: 0.4 });
    expect(
      textRowMotion({
        ...base,
        temporal: { deadlineMs: 5_000, durationMs: 2_000 },
      }),
    ).toEqual({ kind: "countdown", deadlineMs: 5_000, spanMs: 2_000 });
  });
});

describe("row track", () => {
  it("defaults to the light track rows always had", () => {
    expect(ensureTextRowTrack(undefined)).toEqual(DEFAULT_TEXT_ROW_TRACK);
    expect(textRowTrackCss(DEFAULT_TEXT_ROW_TRACK)).toBe(
      "color-mix(in srgb, #ffffff 16%, transparent)",
    );
    expect(
      ensureTextRowTrack({ trackColor: " ", trackOpacity: Number.NaN }),
    ).toEqual(DEFAULT_TEXT_ROW_TRACK);
    expect(
      ensureTextRowTrack({ trackColor: "#0f172a", trackOpacity: 2 }),
    ).toEqual({ trackColor: "#0f172a", trackOpacity: 1 });
  });
});

describe("text panel styles", () => {
  it("default to the built-in look", () => {
    const style = createDefaultCustomPanelStyle();
    expect(style).toMatchObject(DEFAULT_TEXT_ROW_TRACK);
    expect(style).not.toHaveProperty("rowWidth");
    expect(style).not.toHaveProperty("rowHeight");
    expect(style).not.toHaveProperty("showIcon");
  });

  it("keep the row layout and track through normalizing", () => {
    const style = normalizeCustomPanelStyle({
      ...createDefaultCustomPanelStyle(),
      rowWidth: 320,
      rowHeight: 28,
      showIcon: true,
      trackColor: "#0f172a",
      trackOpacity: 0.65,
    });
    expect(style).toMatchObject({
      rowWidth: 320,
      rowHeight: 28,
      showIcon: true,
      trackColor: "#0f172a",
      trackOpacity: 0.65,
    });
  });

  it("drop a cleared field instead of storing it", () => {
    const style = normalizeCustomPanelStyle({
      ...createDefaultCustomPanelStyle(),
      rowWidth: undefined,
      showIcon: undefined,
    });
    expect(Object.keys(style)).not.toContain("rowWidth");
    expect(Object.keys(style)).not.toContain("showIcon");
  });

  it("normalize the text-buff panel like any text panel", () => {
    const textBuffPanelStyle = {
      ...createDefaultCustomPanelStyle(),
      displayMode: "classic" as const,
      rowWidth: 280,
      fontSize: 99,
    };
    expect(
      ensureTextBuffPanelStyle({ textBuffPanelStyle } as Parameters<
        typeof ensureTextBuffPanelStyle
      >[0]),
    ).toEqual({
      ...normalizeCustomPanelStyle(textBuffPanelStyle),
      displayMode: "classic",
    });
  });
});

const STYLE_A: RowStyle = {
  id: "a",
  name: "A",
  fontSize: 20,
  gap: 3,
  rowWidth: 280,
  showIcon: true,
};

/** A panel with its own sizes, following `id`. */
function panel(id?: string) {
  return {
    ...createDefaultCustomPanelStyle(),
    fontSize: 12,
    rowHeight: 30,
    nameColor: "#123456",
    ...(id ? { rowStyleId: id } : {}),
  };
}

describe("shared row styles", () => {
  it("recovers old widths for migration, including an automatic shared width", () => {
    const old = { ...panel("a"), rowWidth: 333 };
    expect(legacyRowWidth(old, [STYLE_A])).toBe(280);
    expect(
      legacyRowWidth(old, [{ ...STYLE_A, rowWidth: undefined }]),
    ).toBeUndefined();
    expect(legacyRowWidth(old, [])).toBe(333);
  });

  it("draw a following panel with the style's fields only", () => {
    const drawn = followRowStyle({ ...panel("a"), rowWidth: 333 }, [STYLE_A]);
    expect(drawn).toMatchObject({
      fontSize: 20,
      gap: 3,
      rowWidth: 333,
      showIcon: true,
      nameColor: "#123456",
      rowStyleId: "a",
    });
    expect(followRowStyle(panel("a"), [STYLE_A])).not.toHaveProperty(
      "rowWidth",
    );
    expect(rowStyleValues(drawn)).not.toHaveProperty("rowWidth");
    // The style leaves the bar height automatic: the panel's own one goes.
    expect(drawn).not.toHaveProperty("rowHeight");
  });

  it("leave a panel on its own values while its style is gone", () => {
    const own = panel("gone");
    expect(followRowStyle(own, [STYLE_A])).toBe(own);
    expect(followRowStyle(panel(), [STYLE_A])).toMatchObject({ fontSize: 12 });
  });

  it("keep the look when a panel stops following", () => {
    const detached = detachRowStyle(panel("a"), [STYLE_A]);
    expect(detached).toEqual({
      ...followRowStyle(panel("a"), [STYLE_A]),
      rowStyleId: undefined,
    });
    expect(detached).not.toHaveProperty("rowStyleId");
    expect(ownRowStylePatch(followRowStyle(panel("a"), [STYLE_A]))).toEqual({
      fontSize: 20,
      gap: 3,
      rowHeight: undefined,
      showIcon: true,
      rowStyleId: undefined,
    });
  });

  it("leaves width out of shared style edits", () => {
    expect(
      splitRowStylePatch({
        fontSize: 16,
        rowWidth: undefined,
        nameColor: "#f",
      }),
    ).toEqual({
      shared: { fontSize: 16 },
      own: { nameColor: "#f", rowWidth: undefined },
    });
  });

  it("clean the stored library", () => {
    expect(ensureRowStyles(null)).toEqual([]);
    expect(
      ensureRowStyles([
        { ...STYLE_A, name: "  A  ", fontSize: 99, rowHeight: 2 },
        { ...STYLE_A, name: "duplicate id" },
        { name: "no id" },
        { id: "b", name: " " },
      ]),
    ).toEqual([
      { ...STYLE_A, fontSize: 28, rowHeight: 16 },
      { id: "b", name: "#2", fontSize: 14, gap: 6 },
    ]);
  });

  it("survive normalizing, and never come in with an import", () => {
    expect(normalizeCustomPanelStyle(panel("a")).rowStyleId).toBe("a");
    expect(normalizeCustomPanelStyle(panel("")).rowStyleId).toBeUndefined();
    const group = createDefaultCustomPanelGroup("", 1);
    const imported = v.parse(customPanelGroupSchema, {
      ...group,
      style: panel("a"),
    });
    expect(imported.style).not.toHaveProperty("rowStyleId");
  });
});

describe("walking a profile's panel styles", () => {
  const skill = () => ({
    customPanelGroups: [
      { ...createDefaultCustomPanelGroup("", 1), style: panel("a") },
      { ...createDefaultCustomPanelGroup("", 2), style: panel() },
    ],
    textBuffPanelStyle: { ...panel("a"), displayMode: "classic" as const },
  });
  const monster = () => ({
    panelStyle: panel("b"),
    hatePanelStyle: panel("a"),
    rosterPanelStyle: panel("b"),
  });

  it("lists every reference, once per panel", () => {
    expect(rowStyleRefsOf(skill(), monster()).sort()).toEqual([
      "a",
      "a",
      "a",
      "b",
      "b",
    ]);
  });

  it("detaches only the panels following the deleted style", () => {
    const detach = detachRowStyles([STYLE_A], "a");
    const nextSkill = mapSkillRowStyles(skill(), detach);
    expect(nextSkill.customPanelGroups[0]!.style).toMatchObject({
      fontSize: 20,
    });
    expect(nextSkill.customPanelGroups[0]!.style).not.toHaveProperty(
      "rowStyleId",
    );
    expect(nextSkill.textBuffPanelStyle).toMatchObject({
      displayMode: "classic",
      fontSize: 20,
    });
    const nextMonster = mapMonsterRowStyles(monster(), detach);
    expect(nextMonster.panelStyle.rowStyleId).toBe("b");
    expect(nextMonster.hatePanelStyle).not.toHaveProperty("rowStyleId");
    expect(rowStyleRefsOf(nextSkill, nextMonster)).toEqual(["b", "b"]);
  });
});

describe("text row sizes", () => {
  const base = { ...createDefaultCustomPanelStyle(), fontSize: 14 };

  it("never draw a bar lower than its text; the slider starts there", () => {
    expect(textRowSizes("customGroup", base)).toMatchObject({
      height: 21,
      heightRange: [21, 45],
    });
    expect(textRowSizes("customGroup", { ...base, rowHeight: 30 }).height).toBe(
      30,
    );
    // A bar set lower than a larger font needs draws as tall as the text.
    expect(
      textRowSizes("customGroup", { ...base, fontSize: 28, rowHeight: 24 }),
    ).toMatchObject({ height: 38, heightRange: [38, 62] });
  });

  it("never draw a row too narrow for the icon, the value and a name", () => {
    expect(textRowSizes("customGroup", base)).toMatchObject({
      width: null,
      widthRange: [124, 600],
      autoWidth: [260, 360],
    });
    expect(
      textRowSizes("customGroup", { ...base, showIcon: true }).widthRange[0],
    ).toBe(124 + 21 + 4);
    // No icon where the panel's rows have none.
    expect(
      textRowSizes("hate", { ...base, showIcon: true }).widthRange[0],
    ).toBe(124);
    expect(textRowSizes("customGroup", { ...base, rowWidth: 110 }).width).toBe(
      124,
    );
    expect(textRowSizes("customGroup", { ...base, rowWidth: 300 }).width).toBe(
      300,
    );
  });

  it("give the battle roster its HP column width, 240 unless set", () => {
    expect(textRowSizes("roster", base)).toMatchObject({
      width: 240,
      autoWidth: 240,
    });
    expect(textRowSizes("roster", { ...base, rowWidth: 180 }).width).toBe(180);
  });
});

describe("panels widened by their name-value gap", () => {
  const wide = { ...createDefaultCustomPanelStyle(), columnGap: 160 };

  it("keep the width they were drawn at, once", () => {
    const adopted = adoptRowWidthFromGap(wide, "customGroup");
    expect(adopted).toMatchObject({ rowWidth: 360, columnGap: 12 });
    expect(adoptRowWidthFromGap(adopted, "customGroup")).toBe(adopted);
  });

  it("leave every other panel alone", () => {
    const fixed = { ...wide, rowWidth: 300 };
    expect(adoptRowWidthFromGap(fixed, "customGroup")).toBe(fixed);
    const narrowGap = { ...wide, columnGap: 40 };
    expect(adoptRowWidthFromGap(narrowGap, "customGroup")).toBe(narrowGap);
    expect(adoptRowWidthFromGap(wide, "roster")).toBe(wide);
  });
});
