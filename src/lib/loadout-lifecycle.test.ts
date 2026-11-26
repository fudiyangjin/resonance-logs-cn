import { describe, expect, it } from "vitest";
import {
  loadoutsSharingProfiles,
  profilesToCollectAfterLoadoutRemoval,
} from "./loadout-lifecycle";
import type { Loadout } from "./settings-store";

function loadout(
  id: string,
  skillProfileId: string,
  monsterProfileId: string,
  liveProfileId = "live",
  damageProfileId = "damage",
): Loadout {
  return {
    id,
    name: id,
    skillProfileId,
    monsterProfileId,
    liveProfileId,
    damageProfileId,
    starterPlaceholder: false,
    linkedTalentStageCfgId: null,
  };
}

describe("loadoutsSharingProfiles", () => {
  it("lists the other loadouts on the same profile of the parts asked", () => {
    const a = loadout("a", "skill-1", "monster-1");
    const b = loadout("b", "skill-1", "monster-2", "live-2", "damage-2");
    const c = loadout("c", "skill-2", "monster-1", "live-2", "damage-2");
    const all = [a, b, c];
    const ids = (parts: Parameters<typeof loadoutsSharingProfiles>[1]) =>
      loadoutsSharingProfiles(a, parts, all).map((item) => item.id);
    expect(ids(["skill"])).toEqual(["b"]);
    expect(ids(["monster"])).toEqual(["c"]);
    expect(ids(["skill", "monster", "skill"])).toEqual(["b", "c"]);
    expect(ids(["live", "damage"])).toEqual([]);
    expect(ids([])).toEqual([]);
  });
});

describe("profilesToCollectAfterLoadoutRemoval", () => {
  it("collects profiles owned only by the removed loadout", () => {
    expect(
      profilesToCollectAfterLoadoutRemoval(
        loadout("a", "skill-a", "monster-a", "live-a", "damage-a"),
        [loadout("b", "skill-b", "monster-b", "live-b", "damage-b")],
      ),
    ).toEqual({
      skillProfileId: "skill-a",
      monsterProfileId: "monster-a",
      liveProfileId: "live-a",
      damageProfileId: "damage-a",
    });
  });

  it("keeps profiles that are still shared", () => {
    expect(
      profilesToCollectAfterLoadoutRemoval(loadout("a", "skill", "monster"), [
        loadout("b", "skill", "monster"),
      ]),
    ).toEqual({
      skillProfileId: null,
      monsterProfileId: null,
      liveProfileId: null,
      damageProfileId: null,
    });
  });
});
