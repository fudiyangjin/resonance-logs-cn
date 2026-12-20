import { render } from "svelte/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { PlayerRow } from "$lib/api";
import { SETTINGS } from "$lib/settings-store";
import { liveBuild } from "$lib/stores/live-build.svelte";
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
