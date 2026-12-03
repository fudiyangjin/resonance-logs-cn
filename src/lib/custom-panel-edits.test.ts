import { describe, expect, it } from "vitest";
import {
  addCustomPanelEntry,
  addCustomPanelGroup,
  patchCustomPanelGroup,
  removeUserCounterRule,
} from "./custom-panel-edits";
import { ensureCustomPanelGroups } from "./custom-panel-utils";
import {
  createDefaultSkillMonitorProfile,
  type SkillMonitorProfile,
} from "./settings-store";

function profile(): SkillMonitorProfile {
  return { ...createDefaultSkillMonitorProfile("test"), customPanelGroups: [] };
}

describe("addCustomPanelGroup", () => {
  it("keeps one season panel at most", () => {
    const once = addCustomPanelGroup(profile(), "seasonCultivateFactor");
    expect(addCustomPanelGroup(once, "seasonCultivateFactor")).toBe(once);
    const manual = addCustomPanelGroup(once, "manual");
    expect(manual.customPanelGroups?.map((group) => group.kind)).toEqual([
      "seasonCultivateFactor",
      "manual",
    ]);
  });
});

describe("addCustomPanelEntry", () => {
  it("shows a buff in one panel only", () => {
    let current = addCustomPanelGroup(profile(), "manual");
    current = addCustomPanelGroup(current, "manual");
    const [first, second] = ensureCustomPanelGroups(current);
    const buff = { sourceType: "buff" as const, sourceId: 7 };
    current = addCustomPanelEntry(current, first!.id, buff, "");
    expect(addCustomPanelEntry(current, second!.id, buff, "")).toBe(current);
  });
});

describe("patchCustomPanelGroup", () => {
  it("lets a name be cleared back to the default", () => {
    const current = addCustomPanelGroup(profile(), "manual");
    const id = ensureCustomPanelGroups(current)[0]!.id;
    const named = patchCustomPanelGroup(current, id, { name: "A" });
    const cleared = patchCustomPanelGroup(named, id, { name: "" });
    expect(cleared.customPanelGroups?.[0]?.name).toBe("");
  });
});

describe("removeUserCounterRule", () => {
  it("drops the panel rows that show the rule", () => {
    let current = addCustomPanelGroup(profile(), "manual");
    const id = ensureCustomPanelGroups(current)[0]!.id;
    current = addCustomPanelEntry(
      current,
      id,
      { sourceType: "counter", sourceId: 10001, counterSlotId: 1 },
      "",
    );
    const removed = removeUserCounterRule(current, 10001);
    expect(removed.customPanelGroups?.[0]?.entries).toEqual([]);
  });
});
