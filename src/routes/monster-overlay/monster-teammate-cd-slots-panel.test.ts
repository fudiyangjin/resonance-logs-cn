import { render } from "svelte/server";
import { afterEach, expect, it, vi } from "vitest";
import {
  SETTINGS,
  createDefaultTeammateCdPanelStyle,
} from "$lib/settings-store";
import { liveTeamStore } from "$lib/stores/live-topics.svelte";
import Panel from "./MonsterTeammateCdSlotsPanel.svelte";
import { monsterRuntime } from "./monster-runtime.svelte";

vi.mock("./team-panel-frame.svelte", () => ({
  teamPanelGame: () => ({ left: 0, top: 0, width: 1920, height: 1080 }),
  loadTeamPanelGame: vi.fn(),
}));

const config = SETTINGS.monsterMonitor.state;
const originalStyle = config.teammateCdPanelStyle;
afterEach(() => {
  config.teammateCdPanelStyle = originalStyle;
  monsterRuntime.isEditing = false;
  liveTeamStore.data = null;
});

// Read the position of each rendered icon row in grid order.
function iconRows(html: string) {
  return Array.from(
    html.matchAll(/<div class="slot-row\b[^>]*>/g),
    ([tag]) => ({
      placeholder: tag.includes("placeholder"),
      left: Number(/left:\s*([-\d.]+)px/.exec(tag)?.[1]),
      top: Number(/top:\s*([-\d.]+)px/.exec(tag)?.[1]),
    }),
  );
}

it("places live icons at the editor placeholders with room for the leader's buttons", () => {
  const style = createDefaultTeammateCdPanelStyle();
  Object.assign(style.slots, {
    previewKind: "twenty",
    iconSize: 43,
    iconGap: 0,
  });
  style.slots.twenty.leftFirstIconGap = 68;
  config.teammateCdPanelStyle = style;
  monsterRuntime.isEditing = true;
  const preview = iconRows(render(Panel).body);
  expect(preview).toHaveLength(20);
  expect(preview[0]).toEqual({ placeholder: true, left: -68, top: -5.5 });
  expect(preview[5]!.left).toBeCloseTo(205.07 + 160.468);

  monsterRuntime.isEditing = false;
  const members = [1, 2].map((group) => ({
    uuid: String(group),
    group,
    row: 1,
    schoolId: null,
    isSelf: false,
  }));
  liveTeamStore.data = {
    revision: 1,
    linkOnline: true,
    layout: { kind: "twenty", resetRevision: 0, slots: members },
    teammates: members.map(({ uuid }) => ({
      uuid,
      name: uuid,
      classId: 4,
      skillIds: [1420, 1430],
      skillCds: [],
      source: "shared",
    })),
  };
  const html = render(Panel).body;
  expect(iconRows(html)).toEqual(
    [0, 5].map((i) => ({ ...preview[i], placeholder: false })),
  );
  expect(html).toMatch(/--icon-gap:\s*0px/);
  expect(html.match(/class="skill-cell\b/g)).toHaveLength(4);
});
