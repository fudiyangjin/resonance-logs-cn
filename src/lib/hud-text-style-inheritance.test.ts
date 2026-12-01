import { describe, expect, it } from "vitest";
import {
  adoptMonsterTextStyles,
  adoptSkillTextStyles,
  mostCommonTextStyle,
  resolvePanelTextStyle,
} from "./hud-text-style-inheritance";
import type { PanelTextStyle } from "./settings-store";

const plain = {
  textShadowEnabled: true,
  backgroundEnabled: false,
  backgroundOpacity: 0.76,
};
const dark = {
  textShadowEnabled: false,
  backgroundEnabled: true,
  backgroundOpacity: 0.5,
};

type Loose = Record<string, unknown>;
const panel = (data: unknown, key: string) =>
  (data as Record<string, PanelTextStyle>)[key]!;

describe("resolvePanelTextStyle", () => {
  it("draws the default while following and keeps own values otherwise", () => {
    const own: PanelTextStyle = { ...dark, followBase: false };
    expect(resolvePanelTextStyle(own, plain)).toBe(own);
    const following = resolvePanelTextStyle(
      { ...dark, followBase: true },
      plain,
    );
    expect(following).toMatchObject({ ...plain, followBase: true });
  });
});

describe("adoptSkillTextStyles", () => {
  it("follows exactly the panels that already look like the default", () => {
    const adopted = adoptSkillTextStyles({
      overlayTextStyle: plain,
      textBuffPanelStyle: { ...plain },
      shieldDetailStyle: { ...dark },
      customPanelGroups: [{ style: { ...plain } }, { style: { ...dark } }],
    } as Loose);
    expect(panel(adopted, "textBuffPanelStyle").followBase).toBe(true);
    expect(panel(adopted, "shieldDetailStyle").followBase).toBe(false);
    const groups = adopted["customPanelGroups"] as { style: PanelTextStyle }[];
    expect(groups.map((group) => group.style.followBase)).toEqual([
      true,
      false,
    ]);
  });

  it("keeps an explicit flag", () => {
    const adopted = adoptSkillTextStyles({
      overlayTextStyle: plain,
      textBuffPanelStyle: { ...plain, followBase: false },
    } as Loose);
    expect(panel(adopted, "textBuffPanelStyle").followBase).toBe(false);
  });

  it("draws the same thing before and after", () => {
    const adopted = adoptSkillTextStyles({
      overlayTextStyle: plain,
      shieldDetailStyle: { ...dark },
    } as Loose);
    expect(
      resolvePanelTextStyle(panel(adopted, "shieldDetailStyle"), plain),
    ).toMatchObject(dark);
  });
});

describe("adoptMonsterTextStyles", () => {
  it("picks the most common panel style as the default", () => {
    const adopted = adoptMonsterTextStyles({
      panelStyle: { ...dark },
      hatePanelStyle: { ...dark },
      stunPanelStyle: { ...plain },
    } as Loose);
    expect(adopted["hudTextStyle"]).toEqual(dark);
    expect(panel(adopted, "panelStyle").followBase).toBe(true);
    expect(panel(adopted, "stunPanelStyle").followBase).toBe(false);
  });

  it("falls back to the built-in default without panels", () => {
    expect(mostCommonTextStyle([])).toEqual(plain);
  });
});
