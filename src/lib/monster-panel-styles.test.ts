import { describe, expect, it } from "vitest";
import {
  patchMonsterPanelStyle,
  resolveMonsterPanelStyle,
} from "./monster-panel-styles";
import { createDefaultMonsterMonitorProfile } from "./settings-store";

function monster() {
  return createDefaultMonsterMonitorProfile("test");
}

describe("resolveMonsterPanelStyle", () => {
  it("starts an unstyled panel from the target buff panel's look", () => {
    const state = monster();
    state.panelStyle = { ...state.panelStyle, nameColor: "#123456" };
    delete (state as Partial<typeof state>).hatePanelStyle;
    expect(resolveMonsterPanelStyle(state, "hate").nameColor).toBe("#123456");
  });

  it("starts the roster from the HP list's look, with its width", () => {
    const state = monster();
    state.hpPanelStyle = { ...state.hpPanelStyle, valueColor: "#abcdef" };
    delete (state as Partial<typeof state>).rosterPanelStyle;
    const roster = resolveMonsterPanelStyle(state, "roster");
    expect(roster.valueColor).toBe("#abcdef");
    expect(roster.rowWidth).toBeGreaterThan(0);
  });
});

describe("patchMonsterPanelStyle", () => {
  it("writes the panel's own style, copied from its fallback", () => {
    const state = monster();
    delete (state as Partial<typeof state>).rosterPanelStyle;
    const patch = patchMonsterPanelStyle(state, "roster", { gap: 7 });
    expect(Object.keys(patch)).toEqual(["rosterPanelStyle"]);
    expect(patch.rosterPanelStyle).toMatchObject({
      gap: 7,
      valueColor: state.hpPanelStyle.valueColor,
    });
  });
});
