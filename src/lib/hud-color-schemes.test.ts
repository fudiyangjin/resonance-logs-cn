import { describe, expect, it } from "vitest";
import {
  HUD_COLOR_SCHEMES,
  HUD_SCHEME_SWATCHES,
  MONSTER_HUD_PANELS,
  MONSTER_PANEL_STYLE_KEYS,
  SEMANTIC_HUD_PANELS,
  SKILL_HUD_PANELS,
  applySchemeToMonsterStyles,
  applySchemeToSkillStyles,
  getHudColorScheme,
  inferSkillSchemeId,
  listWhitePanels,
  matchesPatch,
  schemePatch,
  type MonsterSchemeStyles,
} from "./hud-color-schemes";
import { monsterSchemeStyles } from "./hud-color-scheme-actions";
import { TEXT_ROW_PANELS, hasBarTrack } from "./hud-text-row";
import {
  createDefaultCustomPanelGroup,
  createDefaultMonsterMonitorConfig,
  createDefaultMonsterMonitorState,
  createDefaultSkillMonitorProfile,
} from "./settings-store";

const HEX = /^#[0-9a-f]{6}$/;

function monsterStyles(): MonsterSchemeStyles {
  const config = createDefaultMonsterMonitorConfig();
  const styles = {} as Record<string, unknown>;
  for (const key of Object.values(MONSTER_PANEL_STYLE_KEYS)) {
    styles[key] = config[key];
  }
  return styles as MonsterSchemeStyles;
}

function skillStyles(groupCount = 3) {
  const profile = createDefaultSkillMonitorProfile();
  return {
    textBuffPanelStyle: profile.textBuffPanelStyle!,
    buffCoverageStyle: profile.buffCoverageStyle!,
    customPanelGroups: Array.from({ length: groupCount }, (_, index) =>
      createDefaultCustomPanelGroup("", index + 1),
    ),
  };
}

describe("HUD color schemes", () => {
  it("define valid colors for every panel", () => {
    for (const scheme of HUD_COLOR_SCHEMES) {
      for (const panel of [...SKILL_HUD_PANELS, ...MONSTER_HUD_PANELS]) {
        const colors = scheme.panels[panel];
        expect(colors.nameColor, `${scheme.id}.${panel}`).toMatch(HEX);
        expect(colors.valueColor).toMatch(HEX);
        expect(colors.progressColor).toMatch(HEX);
        expect(colors.progressOpacity).toBeGreaterThan(0);
        expect(colors.progressOpacity).toBeLessThanOrEqual(1);
        expect(colors.trackColor).toMatch(HEX);
        expect(colors.trackOpacity).toBeGreaterThanOrEqual(0);
        expect(colors.trackOpacity).toBeLessThanOrEqual(1);
      }
      expect(scheme.customGroups.length).toBeGreaterThan(0);
    }
    expect(new Set(HUD_COLOR_SCHEMES.map((scheme) => scheme.id)).size).toBe(
      HUD_COLOR_SCHEMES.length,
    );
  });

  it("keep the vivid semantic colors in every light scheme", () => {
    const vivid = getHudColorScheme("vivid");
    // The dark-bar scheme deepens them for its dark track (below).
    for (const scheme of HUD_COLOR_SCHEMES) {
      if (scheme.id === "contrast") continue;
      for (const panel of SEMANTIC_HUD_PANELS) {
        expect(scheme.panels[panel]).toEqual(vivid.panels[panel]);
      }
    }
  });

  it("offer every scheme color as a swatch", () => {
    for (const scheme of HUD_COLOR_SCHEMES) {
      for (const colors of Object.values(scheme.panels)) {
        expect(HUD_SCHEME_SWATCHES).toContain(colors.progressColor);
      }
    }
    expect(new Set(HUD_SCHEME_SWATCHES).size).toBe(HUD_SCHEME_SWATCHES.length);
  });

  it("keep white text readable on the dark bars, over any scene", () => {
    // Worst case for white text: a white scene behind the panel. Both the
    // filled part and the bare track must stay at 4.5:1 (WCAG AA).
    const contrast = getHudColorScheme("contrast");
    const all = [
      ...Object.entries(contrast.panels).filter(([panel]) =>
        Object.hasOwn(TEXT_ROW_PANELS, panel),
      ),
      ...contrast.customGroups.map(
        (colors) => ["customGroup", colors] as const,
      ),
    ];
    for (const [panel, colors] of all) {
      const track = over(colors.trackColor, colors.trackOpacity, WHITE_RGB);
      const fill = over(colors.progressColor, colors.progressOpacity, track);
      for (const text of [colors.nameColor, colors.valueColor]) {
        expect(contrastRatio(rgb(text), track), panel).toBeGreaterThan(4.5);
        expect(contrastRatio(rgb(text), fill), panel).toBeGreaterThan(4.5);
      }
    }
  });

  it("falls back to vivid for an unknown id", () => {
    expect(getHudColorScheme("nope").id).toBe("vivid");
  });
});

describe("schemePatch", () => {
  const vivid = getHudColorScheme("vivid");

  it("writes only name colors for panels without a bar", () => {
    expect(Object.keys(schemePatch(vivid, "teammateCd"))).toEqual([
      "nameColor",
    ]);
    expect(Object.keys(schemePatch(vivid, "fantasy")).sort()).toEqual([
      "nameColor",
      "valueColor",
    ]);
  });

  it("writes the track only to panels that draw one", () => {
    const contrast = getHudColorScheme("contrast");
    for (const panel of [...SKILL_HUD_PANELS, ...MONSTER_HUD_PANELS]) {
      const patch = schemePatch(contrast, panel);
      expect("trackColor" in patch, panel).toBe(hasBarTrack(panel));
      expect("trackOpacity" in patch, panel).toBe(hasBarTrack(panel));
    }
  });

  it("puts the light track back when switching to a light scheme", () => {
    const styles = applySchemeToSkillStyles(
      skillStyles(),
      getHudColorScheme("contrast"),
    );
    expect(styles.textBuffPanelStyle.trackColor).toBe("#0f172a");
    const back = applySchemeToSkillStyles(styles, getHudColorScheme("vivid"));
    expect(back.textBuffPanelStyle.trackColor).toBe("#ffffff");
    expect(back.textBuffPanelStyle.trackOpacity).toBe(0.16);
    expect(back.customPanelGroups[0]!.style.trackOpacity).toBe(0.16);
  });

  it("rotates custom groups by index", () => {
    const groups = vivid.customGroups;
    expect(schemePatch(vivid, "customGroup", 1)).toEqual(groups[1]);
    expect(schemePatch(vivid, "customGroup", groups.length)).toEqual(groups[0]);
    const ice = getHudColorScheme("ice");
    expect(schemePatch(ice, "customGroup", 4)).toEqual(ice.customGroups[0]);
  });
});

describe("applying a scheme", () => {
  it("changes only color keys of skill panels", () => {
    const styles = skillStyles();
    styles.textBuffPanelStyle.fontSize = 22;
    styles.customPanelGroups[1]!.style.gap = 9;
    const result = applySchemeToSkillStyles(styles, getHudColorScheme("ice"));
    expect(result.textBuffPanelStyle.fontSize).toBe(22);
    expect(result.textBuffPanelStyle.displayMode).toBe("modern");
    expect(result.textBuffPanelStyle.progressColor).toBe("#38bdf8");
    expect(result.customPanelGroups[1]!.style.gap).toBe(9);
    expect(result.customPanelGroups[1]!.entries).toBe(
      styles.customPanelGroups[1]!.entries,
    );
    expect(result.customPanelStyle).toBeUndefined();
    // The input is not mutated.
    expect(styles.textBuffPanelStyle.progressColor).toBe("#ffffff");
  });

  it("patches the fallback custom panel style only when present", () => {
    const styles = {
      ...skillStyles(0),
      customPanelStyle: createDefaultCustomPanelGroup("").style,
    };
    const result = applySchemeToSkillStyles(styles, getHudColorScheme("jade"));
    expect(result.customPanelStyle?.progressColor).toBe("#34d399");
  });

  it("changes only color keys of monster panels", () => {
    const styles = monsterStyles();
    styles.teammatePanelStyle.rowHeight = 30;
    const result = applySchemeToMonsterStyles(
      styles,
      getHudColorScheme("violet"),
    );
    expect(result.teammatePanelStyle.rowHeight).toBe(30);
    expect(result.teammatePanelStyle.deadNameColor).toBe("#ef4444");
    expect(result.teammatePanelStyle.progressColor).toBe("#a78bfa");
    expect(result.teammateCdPanelStyle.nameColor).toBe("#ddd6fe");
    expect(result.teammateCdPanelStyle.deadNameColor).toBe("#ef4444");
    expect(result.teammateCdPanelStyle.iconSize).toBe(
      styles.teammateCdPanelStyle.iconSize,
    );
    expect(result.fantasyPanelStyle.progressColor).toBe(
      styles.fantasyPanelStyle.progressColor,
    );
    expect(result.hpPanelStyle.progressColor).toBe("#ef4444");
    expect(result.stunPanelStyle.progressColor).toBe("#60a5fa");
  });

  it("keeps the roster panel width when applied to the monster state", () => {
    const state = createDefaultMonsterMonitorState();
    state.rosterPanelStyle = { ...state.rosterPanelStyle, rowWidth: 168 };
    const result = applySchemeToMonsterStyles(
      monsterSchemeStyles(state),
      getHudColorScheme("violet"),
    );
    expect(result.rosterPanelStyle).toMatchObject({ rowWidth: 168 });
  });
});

describe("matchesPatch", () => {
  it("reads a missing track as the default one", () => {
    expect(
      matchesPatch(
        { nameColor: "#abcdef" },
        { nameColor: "#abcdef", trackColor: "#FFFFFF", trackOpacity: 0.16 },
      ),
    ).toBe(true);
    expect(
      matchesPatch({ nameColor: "#abcdef" }, { trackColor: "#0f172a" }),
    ).toBe(false);
  });

  it("compares colors case-insensitively and opacity loosely", () => {
    expect(
      matchesPatch(
        { nameColor: "#ABCDEF", progressOpacity: 0.4 },
        { nameColor: "#abcdef", progressOpacity: 0.4000001 },
      ),
    ).toBe(true);
    expect(
      matchesPatch({ nameColor: "#abcdef" }, { nameColor: "#abcdee" }),
    ).toBe(false);
    expect(matchesPatch(undefined, { nameColor: "#abcdef" })).toBe(false);
  });
});

describe("inferSkillSchemeId", () => {
  it("finds the scheme most panels follow", () => {
    for (const scheme of HUD_COLOR_SCHEMES) {
      const applied = applySchemeToSkillStyles(skillStyles(), scheme);
      expect(inferSkillSchemeId(applied)).toBe(scheme.id);
    }
  });

  it("falls back to vivid", () => {
    expect(inferSkillSchemeId(skillStyles())).toBe("vivid");
    expect(inferSkillSchemeId({})).toBe("vivid");
  });
});

describe("listWhitePanels", () => {
  it("lists all-white panels with a bar", () => {
    const white = listWhitePanels(skillStyles(2), monsterStyles());
    expect(white).toEqual([
      "textBuff",
      "customGroup",
      "customGroup",
      "monsterBuff",
      "teammate",
      "hate",
      "entityDuration",
      "monsterSkill",
    ]);
  });

  it("is empty once a scheme is applied", () => {
    const scheme = getHudColorScheme("muted");
    expect(
      listWhitePanels(
        applySchemeToSkillStyles(skillStyles(), scheme),
        applySchemeToMonsterStyles(monsterStyles(), scheme),
      ),
    ).toEqual([]);
  });

  it("counts a missing text-buff style as white", () => {
    expect(listWhitePanels({}, null)).toEqual(["textBuff"]);
    expect(listWhitePanels(null, null)).toEqual([]);
  });
});

type Rgb = readonly [number, number, number];

const WHITE_RGB: Rgb = [255, 255, 255];

function rgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** `hex` at `alpha` over `below`. */
function over(hex: string, alpha: number, below: Rgb): Rgb {
  const top = rgb(hex);
  return [0, 1, 2].map(
    (index) => top[index]! * alpha + below[index]! * (1 - alpha),
  ) as unknown as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}
