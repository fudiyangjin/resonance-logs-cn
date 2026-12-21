import { describe, expect, it } from "vitest";
import {
  RESOURCE_SECTION_STACK_OFFSET,
  ensureResourceSections,
  shownResourceOwnedBuffIds,
  setResourceSectionVisible,
} from "./resource-sections";
import type { SkillMonitorProfile } from "./settings-store";

function profile(
  overrides: Partial<SkillMonitorProfile> = {},
): SkillMonitorProfile {
  return {
    selectedClass: "verdant_oracle",
    overlayPositions: { resourceGroup: { x: 100, y: 200 } },
    overlaySizes: { resourceGroupScale: 1.2 },
    overlayVisibility: { showResourceGroup: true },
    ...overrides,
  } as unknown as SkillMonitorProfile;
}

describe("ensureResourceSections", () => {
  it("derives the bar parts, the flower and the counter in order", () => {
    const sections = ensureResourceSections(profile());
    expect(sections.map((section) => section.content.type)).toEqual([
      "bar",
      "dots",
      "flowerRotation",
      "professionCount",
    ]);
    expect(sections.map((section) => section.key)).toEqual([
      "bar:15001:15007",
      "charges:15011:15017",
      "flowerRotation:2202716",
      "professionCount",
    ]);
  });

  it("keys the stormblade supplement and the shield side bar", () => {
    expect(
      ensureResourceSections(profile({ selectedClass: "stormblade" })).map(
        (section) => section.key,
      ),
    ).toEqual([
      "bar:12051:12057",
      "charges:12041:12047",
      "professionCount",
      "stackRing:2200602",
    ]);
    expect(
      ensureResourceSections(profile({ selectedClass: "shield_knight" })).map(
        (section) => section.content.type,
      ),
    ).toEqual(["bar", "dots", "siderLine", "professionCount"]);
  });

  it("puts the flame berserker's axe ball right below the bar", () => {
    const sections = ensureResourceSections(
      profile({ selectedClass: "flame_berserker" }),
    );
    expect(sections.map((section) => section.key)).toEqual([
      "bar:13011:13017",
      "axeBall:13021:13027",
      "charges:13001:13007",
      "professionCount",
    ]);
    expect(sections[1]?.layout).toEqual({
      position: { x: 100, y: 200 + RESOURCE_SECTION_STACK_OFFSET },
      scale: 1.2,
      visible: true,
    });
  });

  it("keeps the axe ball shown when every other section is hidden", () => {
    const hidden = { position: { x: 0, y: 0 }, scale: 1, visible: false };
    const sections = ensureResourceSections(
      profile({
        selectedClass: "flame_berserker",
        resourceSectionLayouts: {
          "bar:13011:13017": hidden,
          "charges:13001:13007": hidden,
          professionCount: hidden,
        },
      }),
    );
    expect(
      sections
        .filter((section) => section.layout.visible)
        .map((section) => section.content.type),
    ).toEqual(["axeBall"]);
  });

  it("keeps layouts stored under the earlier bar and charges keys", () => {
    const stored = { position: { x: 7, y: 8 }, scale: 1.5, visible: false };
    const sections = ensureResourceSections(
      profile({
        selectedClass: "wind_knight",
        resourceSectionLayouts: { "charges:14001:14007": stored },
      }),
    );
    expect(sections[1]?.layout).toEqual(stored);
  });

  it("stacks defaults below the legacy resource group position", () => {
    const sections = ensureResourceSections(profile());
    expect(sections[0]?.layout).toEqual({
      position: { x: 100, y: 200 },
      scale: 1.2,
      visible: true,
    });
    expect(sections[2]?.layout.position).toEqual({
      x: 100,
      y: 200 + 2 * RESOURCE_SECTION_STACK_OFFSET,
    });
  });

  it("stacks unpositioned sections on the loadout root without storing defaults", () => {
    const skill = setResourceSectionVisible(
      profile(),
      "flowerRotation:2202716",
      false,
    );
    const sections = ensureResourceSections(skill, undefined, {
      position: { x: 400, y: 500 },
      scale: 1.4,
    });
    expect(sections[2]?.layout).toEqual({
      position: { x: 400, y: 500 + 2 * RESOURCE_SECTION_STACK_OFFSET },
      scale: 1.4,
      visible: false,
    });
    expect(skill.resourceSectionLayouts).toEqual({
      "flowerRotation:2202716": { visible: false },
    });
  });

  it("prefers stored layouts and ignores unknown keys", () => {
    const sections = ensureResourceSections(
      profile({
        resourceSectionLayouts: {
          "flowerRotation:2202716": {
            position: { x: 5, y: 6 },
            scale: 9,
            visible: false,
          },
          "bar:1:2": { position: { x: 1, y: 1 }, scale: 1, visible: true },
        },
      }),
    );
    expect(sections).toHaveLength(4);
    expect(sections[2]?.layout).toEqual({
      position: { x: 5, y: 6 },
      scale: 2.5,
      visible: false,
    });
  });

  it("follows the class count", () => {
    expect(
      ensureResourceSections(profile({ selectedClass: "wind_knight" })),
    ).toHaveLength(3);
    expect(ensureResourceSections(profile({ selectedClass: "nope" }))).toEqual(
      [],
    );
  });
});

describe("setResourceSectionVisible", () => {
  it("stores visibility without materialising the resolved geometry", () => {
    const next = setResourceSectionVisible(
      profile(),
      "flowerRotation:2202716",
      false,
    );
    expect(next.resourceSectionLayouts?.["flowerRotation:2202716"]).toEqual({
      visible: false,
    });
    expect(shownResourceOwnedBuffIds(next)).toEqual([]);
  });

  it("ignores keys that do not belong to the class", () => {
    const base = profile();
    expect(setResourceSectionVisible(base, "bar:1:2", false)).toBe(base);
  });
});

describe("shownResourceOwnedBuffIds", () => {
  const hidden = (key: string) => ({
    resourceSectionLayouts: {
      [key]: { position: { x: 0, y: 0 }, scale: 1, visible: false },
    },
  });

  it("requires the master toggle and the section toggle", () => {
    expect(shownResourceOwnedBuffIds(profile())).toEqual([
      2202716, 2202713, 2202714, 2202715,
    ]);
    expect(
      shownResourceOwnedBuffIds(
        profile({ overlayVisibility: { showResourceGroup: false } } as never),
      ),
    ).toEqual([]);
    expect(
      shownResourceOwnedBuffIds(profile(hidden("flowerRotation:2202716"))),
    ).toEqual([]);
    expect(
      shownResourceOwnedBuffIds(profile({ selectedClass: "wind_knight" })),
    ).toEqual([]);
  });

  it("covers the stack ring's stack and charge buffs", () => {
    const stormblade = { selectedClass: "stormblade" };
    expect(shownResourceOwnedBuffIds(profile(stormblade))).toEqual([
      2200602, 2200601,
    ]);
    expect(
      shownResourceOwnedBuffIds(
        profile({ ...stormblade, ...hidden("stackRing:2200602") }),
      ),
    ).toEqual([]);
  });
});
