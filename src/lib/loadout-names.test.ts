import { beforeEach, describe, expect, it } from "vitest";
import {
  createDefaultMonitoringSettingsState,
  SETTINGS,
} from "./settings-store";
import {
  createLoadout,
  duplicateLoadout,
  setLoadoutMonsterProfile,
} from "./loadouts.svelte";
import {
  fillableProfiles,
  invalidNameField,
  readLoadoutNames,
  saveLoadoutNames,
} from "./loadout-names";

describe("editing a loadout's names", () => {
  let source: string;
  let copy: string;
  beforeEach(() => {
    Object.assign(
      SETTINGS.monitoring.state,
      createDefaultMonitoringSettingsState(),
    );
    source = createLoadout({ name: "Daily" });
    copy = duplicateLoadout(source)!;
  });

  it("renames an inactive copy and all four of its profiles without touching the source", () => {
    const before = readLoadoutNames(source)!;
    const editor = readLoadoutNames(copy)!;
    const next = {
      loadout: "Raid",
      skill: "Burst",
      monster: "Boss",
      live: "Team DPS",
      damage: "Numbers",
    };
    expect(saveLoadoutNames(editor, { ...next, loadout: " Raid " })).toBe(true);
    expect(readLoadoutNames(copy)?.names).toEqual(next);
    expect(readLoadoutNames(source)).toEqual(before);
    expect(SETTINGS.loadouts.state.activeId).toBe(source);
  });

  it("preserves unnamed profiles and ignores changes to unrelated names while the editor is open", () => {
    const editor = readLoadoutNames(copy)!;
    expect(editor.names.monster).toBe("");
    expect(
      saveLoadoutNames(editor, { ...editor.names, skill: "Changed elsewhere" }),
    ).toBe(true);
    expect(saveLoadoutNames(editor, { ...editor.names, loadout: "Raid" })).toBe(
      true,
    );
    expect(readLoadoutNames(copy)?.names).toEqual({
      ...editor.names,
      loadout: "Raid",
      skill: "Changed elsewhere",
    });
  });

  it("excludes shared and manually edited fields from fill, and allows deliberate shared renames", () => {
    const monster = readLoadoutNames(source)!.profiles.find(
      (r) => r.kind === "monster",
    )!;
    setLoadoutMonsterProfile(copy, monster.id);
    const editor = readLoadoutNames(copy)!;
    expect(
      editor.profiles.find((r) => r.kind === "monster")?.sharedWith,
    ).toEqual([{ id: source, name: "Daily" }]);
    expect(
      fillableProfiles(editor, { damage: true }).map((r) => r.kind),
    ).toEqual(["skill", "live"]);
    expect(
      saveLoadoutNames(editor, { ...editor.names, monster: "Shared boss" }),
    ).toBe(true);
    expect(readLoadoutNames(source)?.names.monster).toBe("Shared boss");
  });

  it("rejects blanks for required names before changing any field", () => {
    const initial = readLoadoutNames(copy)!;
    saveLoadoutNames(initial, { ...initial.names, live: "Columns" });
    const editor = readLoadoutNames(copy)!;
    expect(invalidNameField(editor, { ...editor.names, loadout: " " })).toBe(
      "loadout",
    );
    const draft = { ...editor.names, loadout: "Raid", live: "  " };
    expect(invalidNameField(editor, draft)).toBe("live");
    expect(saveLoadoutNames(editor, draft)).toBe(false);
    expect(readLoadoutNames(copy)?.names).toEqual(editor.names);
  });

  it.each(["replaced", "newly shared", "renamed"] as const)(
    "rejects the entire save when a changed profile was %s during editing",
    (change) => {
      const editor = readLoadoutNames(copy)!;
      const owner = readLoadoutNames(source)!;
      const monsterId = (e: typeof editor) =>
        e.profiles.find((r) => r.kind === "monster")!.id;
      if (change === "replaced")
        setLoadoutMonsterProfile(copy, monsterId(owner));
      if (change === "newly shared")
        setLoadoutMonsterProfile(source, monsterId(editor));
      if (change === "renamed")
        saveLoadoutNames(editor, { ...editor.names, monster: "Elsewhere" });
      const before = readLoadoutNames(copy)!;
      expect(
        saveLoadoutNames(editor, {
          ...editor.names,
          loadout: "Raid",
          skill: "New",
          monster: "Boss",
        }),
      ).toBe(false);
      expect(readLoadoutNames(copy)).toEqual(before);
    },
  );
});
