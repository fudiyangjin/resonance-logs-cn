import { describe, it, expect } from "vitest";
import type { Loadout } from "../settings-store";
import {
  applyEdits,
  panelKey,
  panelId,
  rekeyPanels,
  normalizePanel,
} from "./model";

const a: Loadout = {
  id: "a",
  name: "one",
  skillProfileId: "x/y",
  monsterProfileId: "m",
  damageProfileId: "d",
  liveProfileId: "l",
  starterPlaceholder: false,
  linkedTalentStageCfgId: null,
};
const b = {
  ...a,
  id: "b",
  name: "two",
  skillProfileId: "x",
  monsterProfileId: "m2",
  damageProfileId: "d2",
};
describe("HUD layout keys", () => {
  it("keeps fixed slots across profile switches and qualifies dynamic ids by their owning profile", () => {
    for (const id of [
      "monster:hpPanel",
      "minimap:mapPanel",
      "game:textBuffPanel",
    ])
      expect(panelKey(a, id)).toBe(panelKey(b, id));
    for (const id of [
      "game:skillCd:1",
      "game:customPanel:1",
      "game:buffGroup:1",
      "monster:buff:1",
      "damage:1",
      "game:resource:a/b",
    ]) {
      const key = panelKey(a, id);
      expect(panelId(b, key)).toBeNull();
      expect(panelId(a, key)).toBe(id);
      expect(panelKey({ ...a, name: "renamed" }, id)).toBe(key);
      expect(rekeyPanels({ [key]: 7 }, a, b)).toEqual({ [panelKey(b, id)]: 7 });
    }
  });
  it("copies only the changed panel, drops inherited overrides and returns the input on a no-op", () => {
    const untouched = { width: 164 };
    const panels = { "monster:hpPanel": untouched };
    const edits = [
      { id: "game:buff:10", patch: { iconSize: 64 } },
      { id: "game:buff:10", patch: { position: { x: -5, y: 0 } } },
    ];
    const result = applyEdits(a, panels, edits);
    expect(result["monster:hpPanel"]).toBe(untouched);
    const key = panelKey(a, edits[0]!.id);
    expect(result[key]).toEqual({ position: { x: -5, y: 0 }, iconSize: 64 });
    expect(applyEdits(a, result, edits)).toBe(result);
    const cleared = applyEdits(a, result, [
      { id: "game:buff:10", patch: { position: undefined } },
    ]);
    expect(cleared[key]).toEqual({ iconSize: 64 });
    expect(
      applyEdits(a, cleared, [{ id: "game:buff:10", patch: null }]),
    ).toEqual(panels);
  });
  it("drops corrupt overrides without replacing valid fields with defaults", () => {
    expect(
      normalizePanel({
        scale: 100,
        iconSize: 1,
        width: -2,
        position: { x: NaN, y: 1 },
        nudge: { x: -2, y: 0 },
      }),
    ).toEqual({ scale: 2.5, iconSize: 24, nudge: { x: -2, y: 0 } });
    expect(normalizePanel({})).toEqual({});
  });
});
