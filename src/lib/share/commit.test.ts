import { beforeEach, describe, expect, it } from "vitest";
import { applyActiveLiveProfileToMirror } from "$lib/live-meter-profile.svelte.js";
import { findLoadout, listLoadouts } from "$lib/loadouts.svelte.js";
import {
  createDefaultMonitoringSettingsState,
  SETTINGS,
  type Loadout,
} from "$lib/settings-store";
import { applyPlan } from "./apply";
import {
  changedParts,
  commitImport,
  fontResolver,
  readTargetSet,
  type ImportTarget,
} from "./commit";
import {
  canonical,
  defaultSelectionOf,
  planImport,
  resolveSelection,
} from "./plan";
import { readProfileSet } from "./profile-set";
import { comparable, richProfileSet, wholeBundle } from "./test-fixtures";
import { unpackBundle } from "./unpack";

function reset(): Loadout {
  const state = createDefaultMonitoringSettingsState();
  const loadout: Loadout = {
    id: "loadout_a",
    name: "A",
    skillProfileId: state.skillMonitor.profiles[0]!.id,
    monsterProfileId: state.monsterMonitor.profiles[0]!.id,
    liveProfileId: state.liveMeter.profiles[0]!.id,
    damageProfileId: state.skillDamage.profiles[0]!.id,
    starterPlaceholder: false,
    linkedTalentStageCfgId: null,
  };
  state.loadouts = {
    activeId: loadout.id,
    items: [loadout],
    firstRunPromptDismissed: true,
    autoSwitchBySpec: true,
  };
  state.monsterMonitor.mirroredProfileId = loadout.monsterProfileId;
  state.liveMeter.mirroredProfileId = loadout.liveProfileId;
  Object.assign(SETTINGS.monitoring.state, state);
  Object.assign(
    SETTINGS.monsterMonitor.state,
    state.monsterMonitor.profiles[0],
  );
  applyActiveLiveProfileToMirror();
  return loadout;
}

function runImport(target: ImportTarget, origins?: string[]) {
  const unpacked = unpackBundle(wholeBundle(richProfileSet()));
  const set = readTargetSet(target)!;
  const plan = planImport(unpacked, set, {
    mode: target.mode,
  });
  const selected = origins ? new Set(origins) : defaultSelectionOf(plan);
  const { rows } = resolveSelection(plan, selected);
  const fonts = fontResolver(plan.fonts);
  const draft = applyPlan(plan, rows, {
    useAuthorAudio: true,
    clipPhraseIds: null,
    resolveFontId: fonts.resolve,
  });
  return { draft, result: commitImport(target, draft, fonts.fontsFor(draft))! };
}

describe("commit", () => {
  beforeEach(() => {
    reset();
  });

  it("writes into the active loadout through the mirror", () => {
    const loadout = findLoadout("loadout_a")!;
    const { result } = runImport({ mode: "merge", loadoutId: loadout.id }, [
      "dbm.skill|3310021",
      "buff.monitor|-101",
    ]);
    // The mirror holds the active monster profile's live data.
    expect(SETTINGS.monsterMonitor.state.dbmAliases).toEqual({
      "3310021": "撞球",
    });
    expect(
      SETTINGS.skillMonitor.state.buffComposites.map((item) => item.id),
    ).toEqual([-101]);
    const after = readProfileSet(loadout)!;
    expect(after.skill.monitoredBuffIds).toContain(-101);
    expect(result.loadoutId).toBe(loadout.id);
  });

  it("writes only the profiles the import changed", () => {
    const loadout = findLoadout("loadout_a")!;
    const before = readProfileSet(loadout)!;
    const skillProfiles = SETTINGS.skillMonitor.state.profiles;
    const { draft } = runImport({ mode: "merge", loadoutId: loadout.id }, [
      "dbm.skill|3310021",
    ]);
    expect(changedParts(before, draft)).toEqual(["monster"]);
    // The skill profiles were not written again.
    expect(SETTINGS.skillMonitor.state.profiles).toBe(skillProfiles);
    expect(changedParts(null, draft)).toEqual([
      "skill",
      "monster",
      "live",
      "damage",
    ]);
  });

  it("gives a new loadout the author's damage groups, else the default one", () => {
    const whole = runImport({ mode: "new" });
    const groups = readProfileSet(findLoadout(whole.result.loadoutId)!)!.damage
      .groups;
    expect(groups.map((group) => group.entries)).toEqual([
      [{ skillId: 1001, alias: "斩" }],
    ]);
    const partial = runImport({ mode: "new" }, ["dbm.skill|3310021"]);
    const starter = readProfileSet(findLoadout(partial.result.loadoutId)!)!
      .damage.groups;
    expect(starter.map((group) => group.entries)).toEqual([[]]);
  });

  it("creates a new loadout with everything", () => {
    const { draft, result } = runImport({ mode: "new" });
    expect(listLoadouts()).toHaveLength(2);
    const created = findLoadout(result.loadoutId)!;
    expect(created.name).toBe("Rich");
    expect(canonical(comparable(readProfileSet(created)!))).toBe(
      canonical(comparable(draft)),
    );
  });
});
