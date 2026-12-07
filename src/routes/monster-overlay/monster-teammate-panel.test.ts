import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SETTINGS, createDefaultTeammatePanelStyle } from "$lib/settings-store";
import Panel from "./MonsterTeammateBuffPanel.svelte";
import { monsterRuntime } from "./monster-runtime.svelte";
import {
  indexTeammateColumns,
  projectTeammateBuffs,
} from "./monster-teammate-projection";

vi.mock("@tauri-store/svelte", () => ({
  RuneStore: class {
    constructor(
      _name: string,
      public state: unknown,
    ) {}
  },
}));

describe("teammate Buff layouts", () => {
  const config = SETTINGS.monsterMonitor.state;
  const original = {
    style: config.teammatePanelStyle,
    colors: config.teammateBuffColumnStyles,
  };
  afterEach(() => {
    config.teammatePanelStyle = original.style;
    if (original.colors) config.teammateBuffColumnStyles = original.colors;
    else delete config.teammateBuffColumnStyles;
    monsterRuntime.teammateColumns = [];
    monsterRuntime.teammateRows = [];
  });

  it("renders the same active cells in both layouts, with blanks only in the matrix", () => {
    const ids = [10001, 10002];
    const view = projectTeammateBuffs({
      index: indexTeammateColumns(
        ids.map((id) => ({
          key: `buff:${id}`,
          buffIds: [id],
          label: `Buff ${id}`,
        })),
      ),
      buffs: new Map(
        ids.map((id, i) => [
          String(i),
          new Map([
            [
              id,
              {
                baseId: id,
                durationMs: 0,
                layer: i,
                createTimeMs: 0,
                sourceRemodelLevel: null,
              },
            ],
          ]),
        ]),
      ),
      now: 0,
      dead: new Set(["3"]),
      placement: "last",
      playerName: String,
      buffName: String,
      alerts: {},
    });
    monsterRuntime.teammateRows = view.rows;
    monsterRuntime.teammateColumns = view.columns;
    config.teammateBuffColumnStyles = {
      "buff:10002": { valueColor: "#11ee77" },
    };
    for (const layoutMode of ["matrix", "compact"] as const) {
      config.teammatePanelStyle = {
        ...createDefaultTeammatePanelStyle(),
        layoutMode,
      };
      const html = render(Panel).body;
      expect(html.match(/class="buff-cell\b/g)).toHaveLength(2);
      expect(html.match(/class="teammate-name\b/g)).toHaveLength(3);
      expect(html.match(/class="empty-cell\b/g) ?? []).toHaveLength(
        layoutMode === "matrix" ? 4 : 0,
      );
      expect(html.match(/class="cell-name\b/g) ?? []).toHaveLength(
        layoutMode === "compact" ? 2 : 0,
      );
      expect(html).toContain("#11ee77");
      expect(html).toContain("∞");
    }
  });
});
