import { render } from "svelte/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { PlayerRow } from "$lib/api";
import { SETTINGS } from "$lib/settings-store";
import { liveBuild } from "$lib/stores/live-build.svelte";
import { getClassIcon } from "$lib/utils.svelte";
import DpsPlayerTable from "./DpsPlayerTable.svelte";

vi.mock("@tauri-store/svelte", () => ({
  RuneStore: class {
    constructor(
      _name: string,
      public state: unknown,
    ) {}
  },
}));
vi.mock("$lib/stores/live-view-source.svelte", () => ({
  liveView: { history: { encounterId: 42, buildUids: [1002] } },
}));

const general = SETTINGS.live.general.state;
const table = SETTINGS.live.tableCustomization.state;
const row = {
  entityUuid: "420020",
  displayUid: 1002,
  name: "SamplePlayer",
  className: "Marksman",
  classSpecName: "Falconry",
  totalDmg: 1234,
  dps: 45,
  tdps: 56,
  dmgPct: 100,
} as PlayerRow;

function renderRow(preview = false) {
  return render(DpsPlayerTable, {
    props: { rows: [row], preview, onrowclick: vi.fn() },
  }).body;
}

beforeEach(() => {
  liveBuild.available = true;
  liveBuild.selected = null;
  general.showOthersName = "Show Others' Name";
  general.showFantasyCastIcons = false;
  table.showTableHeader = false;
  table.playerIconSize = 16;
  table.compactMode = false;
});

it.each([
  ["Verdant Oracle", "Smite"],
  ["Beat Performer", "Dissonance"],
] as const)(
  "uses the attack PNG only for the attacking %s",
  (className, classSpecName) => {
    const player = { ...row, className, classSpecName };
    const rows = [
      { ...player, dutyId: 1 },
      { ...player, entityUuid: "420021", displayUid: 1003, dutyId: 2 },
    ];
    const icons = () =>
      render(DpsPlayerTable, {
        props: { rows, onrowclick: vi.fn() },
      }).body.match(/<img[^>]*>/g);
    for (const available of [true, false]) {
      liveBuild.available = available;
      const images = icons();
      expect(images?.[0]).toContain(className + " Attack.png");
      expect(images?.[1]).toContain(className + ".png");
    }
    general.showOthersName = "Hide Others' Name";
    expect(icons()?.[0]).toContain("blank.png");
    expect(icons()?.[0]).not.toContain("Attack.png");
  },
);

it.each([
  ["Verdant Oracle", 110, "Smite", 111],
  ["Beat Performer", 119, "Dissonance", 120],
] as const)(
  "selects the %s asset from the reported duty and spec",
  (name, schoolId, classSpecName, other) => {
    const original = "/images/classes/" + name + ".png";
    expect(getClassIcon(name, { schoolId, dutyId: 1 })).toBe(
      "/images/classes/" + name + " Attack.png",
    );
    expect(getClassIcon(name, { schoolId: other, dutyId: 1 })).toBe(original);
    expect(getClassIcon(name, { dutyId: 1 })).toBe(original);
    expect(getClassIcon(name, { classSpecName })).toBe(original);
    for (const dutyId of [0, 2, 3, null]) {
      expect(getClassIcon(name, { classSpecName, dutyId })).toBe(original);
    }
    expect(getClassIcon("Marksman", { schoolId, dutyId: 1 })).toBe(
      "/images/classes/Marksman.png",
    );
  },
);

it.each([false, true])(
  "separates the build and row buttons (compact %s)",
  (compact) => {
    table.compactMode = compact;
    const buttons = renderRow().match(/<button\b[\s\S]*?<\/button>/g);
    expect(buttons).toHaveLength(2);
    expect(buttons?.[0]).toContain('aria-pressed="false"');
    expect(buttons?.[0]).toMatch(/<img[^>]*16px/);
    expect(buttons?.[1]).toContain(row.name);

    liveBuild.selected = { encounterId: 42, uid: 1002, hideName: true };
    general.showOthersName = "Show Others' Class";
    const selected = renderRow();
    expect(selected).toContain('aria-pressed="true"');
    expect(selected).not.toContain(row.name);
  },
);

it("keeps one row button in preview, with no HUD or with a hidden class", () => {
  expect(renderRow(true).match(/<button\b/g)).toHaveLength(1);
  liveBuild.available = false;
  expect(renderRow().match(/<button\b/g)).toHaveLength(1);
  liveBuild.available = true;
  general.showOthersName = "Hide Others' Name";
  const hidden = renderRow();
  expect(hidden.match(/<button\b/g)).toHaveLength(1);
  expect(hidden).toContain("blank.png");
  expect(hidden).not.toContain(row.name);
});
