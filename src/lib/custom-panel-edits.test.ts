import { describe, expect, it } from "vitest";
import {
  addCustomPanelEntry,
  addCustomPanelGroup,
  moveCounterToPanel,
  patchCustomPanelGroup,
  removeUserCounterRule,
} from "./custom-panel-edits";
import { ensureCustomPanelGroups } from "./custom-panel-utils";
import {
  createDefaultSkillMonitorProfile,
  type InlineBuffEntry,
  type SkillMonitorProfile,
} from "./settings-store";

function profile(): SkillMonitorProfile {
  return { ...createDefaultSkillMonitorProfile("test"), customPanelGroups: [] };
}

const counter: InlineBuffEntry = {
  id: "casts",
  sourceType: "counter",
  sourceId: 4,
  counterSlotId: 1,
  label: "Casts",
  hideWhenZero: true,
  format: "timer",
};
const buff: InlineBuffEntry = {
  id: "buff",
  sourceType: "buff",
  sourceId: 7,
  label: "",
  format: "active",
};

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
    current = addCustomPanelEntry(current, first!.id, buff, "");
    expect(addCustomPanelEntry(current, second!.id, buff, "")).toBe(current);
  });

  it("only accepts counters in a ring panel until switched back to text", () => {
    let current = addCustomPanelGroup(profile(), "manual");
    const id = ensureCustomPanelGroups(current)[0]!.id;
    current = patchCustomPanelGroup(current, id, { appearance: "ring" });
    expect(addCustomPanelEntry(current, id, buff, "")).toBe(current);
    current = addCustomPanelEntry(current, id, counter, counter.label);
    expect(ensureCustomPanelGroups(current)[0]).toMatchObject({
      appearance: "ring",
      entries: [{ sourceType: "counter" }],
    });
    current = patchCustomPanelGroup(current, id, { appearance: "text" });
    current = addCustomPanelEntry(current, id, buff, "");
    expect(ensureCustomPanelGroups(current)[0]!.entries).toHaveLength(2);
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

  it("keeps mixed and season panels in text mode, including on load", () => {
    const current = addCustomPanelGroup(
      { ...profile(), inlineBuffEntries: [buff, counter] },
      "seasonCultivateFactor",
    );
    for (const group of current.customPanelGroups!) {
      expect(
        patchCustomPanelGroup(current, group.id, { appearance: "ring" }),
      ).toBe(current);
      group.appearance = "ring";
    }
    const groups = ensureCustomPanelGroups(current);
    expect(groups.map((group) => group.appearance)).toEqual(["text", "text"]);
    expect(groups[0]!.entries).toEqual([buff, counter]);
  });
});

describe("moveCounterToPanel", () => {
  it("splits out just one slot and can move it back without losing the empty ring panel", () => {
    const cooldown = { ...counter, id: "cooldown", counterSlotId: 2 };
    const current = profile();
    current.inlineBuffEntries = [buff, counter, cooldown];
    current.presetCounterVoiceConfigs = {
      "4": {
        "1": { threshold: { enabled: true, phrase: { source: "auto" } } },
      },
    };
    const [source] = ensureCustomPanelGroups(current);
    expect(source!.appearance).toBe("text");
    const split = moveCounterToPanel(current, source!.id, counter.id, null);
    expect(current.inlineBuffEntries).toEqual([buff, counter, cooldown]);
    expect(split.inlineBuffEntries).toEqual([]);
    const [text, ring] = ensureCustomPanelGroups(split);
    expect(text!.entries).toEqual([buff, cooldown]);
    expect(ring).toMatchObject({
      name: counter.label,
      appearance: "ring",
      entries: [counter],
    });
    expect(addCustomPanelEntry(split, text!.id, counter, "")).toBe(split);

    const moved = moveCounterToPanel(split, ring!.id, counter.id, text!.id);
    expect(moved.presetCounterVoiceConfigs).toEqual(
      current.presetCounterVoiceConfigs,
    );
    expect(moved.customPanelGroups).toEqual([
      { ...text, entries: [buff, cooldown, counter] },
      { ...ring, entries: [] },
    ]);
    expect(split.customPanelGroups![1]!.entries).toEqual([counter]);
  });

  it("ignores invalid moves without creating a panel or removing an entry", () => {
    const current = addCustomPanelGroup(
      { ...profile(), inlineBuffEntries: [counter, buff] },
      "seasonCultivateFactor",
    );
    const [from, season] = ensureCustomPanelGroups(current);
    expect(moveCounterToPanel(current, from!.id, buff.id, null)).toBe(current);
    expect(moveCounterToPanel(current, from!.id, "gone", null)).toBe(current);
    for (const target of [from!.id, season!.id, "gone"]) {
      expect(moveCounterToPanel(current, from!.id, counter.id, target)).toBe(
        current,
      );
    }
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
