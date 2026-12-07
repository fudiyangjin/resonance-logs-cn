import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SETTINGS } from "$lib/settings-store";
import RowGlow from "./table-row-glow.svelte";

vi.mock("@tauri-store/svelte", () => ({
  RuneStore: class {
    constructor(
      _name: string,
      public state: unknown,
    ) {}
  },
}));

describe("DPS row appearance", () => {
  const table = SETTINGS.live.tableCustomization.state;
  const original = { ...table };
  afterEach(() => Object.assign(table, original));

  it.each(["Marksman", "Frost Mage", "Heavy Guardian"])(
    "retains the configured fill opacity and independent underline for %s",
    (className) => {
      table.rowGlowMode = "gradient-underline";
      table.rowGlowOpacity = 0.87;
      for (const percentage of [0, 39, 100]) {
        const { body } = render(RowGlow, {
          props: { className, percentage, kind: "player" },
        });
        const cells = [...body.matchAll(/<td\b[^>]*>/g)].map((m) => m[0]);
        expect(cells).toHaveLength(2);
        expect(cells[0]).toMatch(/opacity:\s*0\.87/);
        for (const cell of cells) expect(cell).toContain(percentage + "%");
        const hue = SETTINGS.live.appearance.state.classColors[className];
        expect(cells[0]).toContain(hue);
        expect(cells[1]).toContain(hue);
        expect(cells[1]).toContain("box-shadow");
        expect(cells[1]).not.toContain("opacity");
      }
    },
  );

  it("renders the selected skill fill without a player underline", () => {
    table.rowGlowMode = "gradient-underline";
    table.skillRowGlowMode = "solid";
    table.skillRowGlowOpacity = 0.95;
    const { body } = render(RowGlow, {
      props: { className: "Marksman", percentage: 25, kind: "skill" },
    });
    expect(body.match(/<td\b/g)).toHaveLength(1);
    expect(body).toMatch(/opacity:\s*0\.95/);
    expect(body).not.toContain("gradient");
  });
});
