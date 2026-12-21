import { describe, expect, it } from "vitest";
import {
  addCustomPanelEntry,
  addCustomPanelGroup,
  moveCounterToPanel,
  patchCustomPanelGroup,
  removeUserCounterRule,
} from "./custom-panel-edits";
import {
  ensureCustomPanelContent,
  ensureCustomPanelGroups,
} from "./custom-panel-utils";
import { skillContent, type SkillProfileContent } from "./profile-content";
import { normalizeSkillProfile } from "./skill-monitor-normalize";
import {
  createDefaultSkillMonitorProfile,
  createDefaultCustomPanelStyle,
  type InlineBuffEntry,
} from "./settings-store";

function profile(): SkillProfileContent {
  return skillContent({
    ...createDefaultSkillMonitorProfile("test"),
    customPanelGroups: [],
  });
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

describe("custom panel content", () => {
  it("keeps inline rows and legacy geometry when normalizing an old profile", () => {
    const old = createDefaultSkillMonitorProfile("inline");
    old.inlineBuffEntries = [buff, counter];
    old.customPanelGroups = [];
    old.customPanelStyle = {
      ...createDefaultCustomPanelStyle(),
      rowWidth: 284,
    };
    old.overlayPositions.customPanelGroup = { x: 112, y: 214 };
    old.overlaySizes.customPanelGroupScale = 1.8;
    const normalized = normalizeSkillProfile(old);
    expect(normalized.customPanelGroups).toMatchObject([
      {
        id: "custom_panel_group_1",
        entries: [buff, counter],
        position: { x: 112, y: 214 },
        scale: 1.8,
        style: { rowWidth: 284 },
      },
    ]);
    const current = ensureCustomPanelContent(old);
    expect(normalizeSkillProfile(normalized)).toEqual(normalized);
    expect(current).toEqual(skillContent(normalized).customPanelGroups);
    expect(current[0]).not.toHaveProperty("position");
    expect(current[0]!.style).not.toHaveProperty("rowWidth");
    expect(old.customPanelStyle.rowWidth).toBe(284);
  });

  it("edits only content and restores missing geometry when exporting", () => {
    const first = addCustomPanelGroup(profile(), "manual");
    const next = addCustomPanelGroup(first, "manual");
    for (const group of next.customPanelGroups!) {
      expect(group).not.toHaveProperty("position");
      expect(group).not.toHaveProperty("scale");
      expect(group.style).not.toHaveProperty("rowWidth");
    }
    const portable = ensureCustomPanelGroups(next);
    expect(portable).toMatchObject([
      { position: { x: 700, y: 280 }, scale: 1 },
      { position: { x: 740, y: 320 }, scale: 1 },
    ]);
    portable[1]!.position = { x: 48, y: 720 };
    portable[1]!.scale = 1.35;
    portable[1]!.style.rowWidth = 369;
    expect(
      ensureCustomPanelGroups({ ...next, customPanelGroups: portable }),
    ).toEqual(portable);
  });
});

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
    const [first, second] = ensureCustomPanelContent(current);
    current = addCustomPanelEntry(current, first!.id, buff, "");
    expect(addCustomPanelEntry(current, second!.id, buff, "")).toBe(current);
  });

  it("only accepts counters in a ring panel until switched back to text", () => {
    let current = addCustomPanelGroup(profile(), "manual");
    const id = ensureCustomPanelContent(current)[0]!.id;
    current = patchCustomPanelGroup(current, id, { appearance: "ring" });
    expect(addCustomPanelEntry(current, id, buff, "")).toBe(current);
    current = addCustomPanelEntry(current, id, counter, counter.label);
    expect(ensureCustomPanelContent(current)[0]).toMatchObject({
      appearance: "ring",
      entries: [{ sourceType: "counter" }],
    });
    current = patchCustomPanelGroup(current, id, { appearance: "text" });
    current = addCustomPanelEntry(current, id, buff, "");
    expect(ensureCustomPanelContent(current)[0]!.entries).toHaveLength(2);
  });
});

describe("patchCustomPanelGroup", () => {
  it("lets a name be cleared back to the default", () => {
    const current = addCustomPanelGroup(profile(), "manual");
    const id = ensureCustomPanelContent(current)[0]!.id;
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
    const groups = ensureCustomPanelContent(current);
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
    const [source] = ensureCustomPanelContent(current);
    expect(source!.appearance).toBe("text");
    const split = moveCounterToPanel(current, source!.id, counter.id, null);
    expect(current.inlineBuffEntries).toEqual([buff, counter, cooldown]);
    expect(split.inlineBuffEntries).toEqual([]);
    const [text, ring] = ensureCustomPanelContent(split);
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
    const [from, season] = ensureCustomPanelContent(current);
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
    const id = ensureCustomPanelContent(current)[0]!.id;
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
