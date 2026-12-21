import { describe, expect, it } from "vitest";
import type { RowStyle } from "$lib/hud-text-row";
import { applyPlan } from "./apply";
import { planImport, resolveSelection } from "./plan";
import { normalizeProfileSet } from "./profile-set";
import { expandRowStyleRefs } from "./row-styles";
import { comparable, richProfileSet, wholeBundle } from "./test-fixtures";
import type { ProfileSet } from "./types";
import { unpackBundle } from "./unpack";

const STYLE_A: RowStyle = {
  id: "rowstyle_a",
  name: "A",
  fontSize: 20,
  gap: 3,
  rowWidth: 280,
  showIcon: true,
};

/** The rich set with a custom panel and the hate panel following style A
 * (the custom panel's own sizes differ from A's). */
function linkedSet(): ProfileSet {
  const set = richProfileSet();
  set.globals.rowStyles = [STYLE_A];
  const group = set.skill.customPanelGroups![0]!;
  group.style = { ...group.style, rowStyleId: STYLE_A.id, rowWidth: 310 };
  set.monster.hatePanelStyle = {
    ...set.monster.hatePanelStyle,
    rowStyleId: STYLE_A.id,
  };
  return set;
}

describe("an older share", () => {
  it("keeps the width a large name-value gap gave its panels", () => {
    const set = richProfileSet();
    const group = set.skill.customPanelGroups![0]!;
    group.style = { ...group.style, columnGap: 160 };
    delete group.style.rowWidth;
    const imported = normalizeProfileSet(set);
    expect(imported.skill.customPanelGroups![0]!.style).toMatchObject({
      rowWidth: 360,
      columnGap: 12,
    });
  });
});

describe("shared row styles in a share", () => {
  it("leave as the values the panels draw with, never as a reference", () => {
    const set = linkedSet();
    const bundle = wholeBundle(set);
    const text = JSON.stringify(bundle);
    expect(text).not.toContain("rowStyleId");
    expect(text).not.toContain(STYLE_A.id);

    const source = unpackBundle(bundle).source;
    const panel = source.skill.customPanelGroups![0]!.style;
    expect(panel).toMatchObject({
      fontSize: 20,
      gap: 3,
      rowWidth: 310,
      showIcon: true,
    });
    // Style A sets no bar height: the panel's own one is not drawn either.
    expect(panel).not.toHaveProperty("rowHeight");
    expect(source.monster.hatePanelStyle).toMatchObject({ fontSize: 20 });
    expect(comparable(source)).toEqual(comparable(expandRowStyleRefs(set)));
  });

  it("preserve a ring panel's own label size when expanding its text style", () => {
    const set = linkedSet();
    const group = set.skill.customPanelGroups![0]!;
    group.entries = group.entries.filter(
      (item) => item.sourceType === "counter",
    );
    group.appearance = "ring";
    group.style.fontSize = 16;

    const { source } = unpackBundle(wholeBundle(set));
    const ring = source.skill.customPanelGroups![0]!;
    expect(ring.appearance).toBe("ring");
    expect(ring.style.fontSize).toBe(16);
    expect(ring.style.rowStyleId).toBeUndefined();
  });

  it("leave the set they were read from untouched", () => {
    const set = linkedSet();
    wholeBundle(set);
    expect(set.skill.customPanelGroups![0]!.style.rowStyleId).toBe(STYLE_A.id);
  });

  it("compare as drawn when importing", () => {
    const target = linkedSet();
    const plan = planImport(unpackBundle(wholeBundle(target)), target, {
      mode: "merge",
    });
    expect(plan.byOrigin.get("panel.custom|panel_a")?.state).toBe("same");
  });

  it("stay followed by panels an import leaves alone", () => {
    const target = linkedSet();
    const plan = planImport(
      unpackBundle(wholeBundle(richProfileSet())),
      target,
      {
        mode: "merge",
      },
    );
    const { rows } = resolveSelection(plan, new Set(["skill.options"]));
    const result = applyPlan(plan, rows, {
      useAuthorAudio: true,
      clipPhraseIds: null,
      resolveFontId: (id: string | null) => id,
    });
    expect(result.skill.customPanelGroups![0]!.style.rowStyleId).toBe(
      STYLE_A.id,
    );
    expect(result.monster.hatePanelStyle.rowStyleId).toBe(STYLE_A.id);
  });
});
