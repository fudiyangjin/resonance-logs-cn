import { beforeEach, describe, expect, it } from "vitest";
import { applyActiveLiveProfileToMirror } from "$lib/live-meter-profile.svelte.js";
import {
  createLoadout,
  findLoadout,
  listLoadouts,
  removeSkillProfileEverywhere,
  setLoadoutMonsterProfile,
  setLoadoutSkillProfile,
  switchLoadout,
} from "$lib/loadouts.svelte.js";
import { setIconCatchAll } from "$lib/skill-buff-display";
import { setResourceSectionVisible } from "$lib/resource-sections";
import { updateActiveProfile } from "$lib/skill-monitor-profile.svelte.js";
import { createMonsterProfile } from "$lib/monster-monitor-profile.svelte";
import {
  localLayout,
  patchPanel,
  readPanel,
  saveLocalLayout,
} from "$lib/hud-layout/layouts.svelte";
import { panelKey } from "$lib/hud-layout/model";
import { rememberLayoutFrame, shareFrame } from "$lib/hud-layout/local-frame";
import {
  createDefaultMonitoringSettingsState,
  createDefaultMinimapConfig,
  SETTINGS,
  type Loadout,
} from "$lib/settings-store";
import { applyPlan } from "./apply";
import { ImportWrites, receiptData } from "./import-history";
import { previewUndo, saveReceipt, undoImport } from "./history";
import { receiptContentPresent } from "./imports.svelte";
import { pruneUnusedSkillDamageFonts } from "$lib/skill-damage-profile.svelte.js";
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
import { forTargetFrame, openBundle } from "./session";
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
    layoutsById: {},
    activeId: loadout.id,
    items: [loadout],
    firstRunPromptDismissed: true,
    autoSwitchBySpec: true,
  };
  state.monsterMonitor.mirroredProfileId = loadout.monsterProfileId;
  state.liveMeter.mirroredProfileId = loadout.liveProfileId;
  Object.assign(SETTINGS.monitoring.state, state);
  SETTINGS.hudDisplayLayout.state.byLoadout = {};
  Object.assign(
    SETTINGS.monsterMonitor.state,
    state.monsterMonitor.profiles[0],
  );
  applyActiveLiveProfileToMirror();
  return loadout;
}

function runImport(
  target: ImportTarget,
  origins?: string[],
  source = richProfileSet(),
) {
  const unpacked = unpackBundle(wholeBundle(source));
  const set = readTargetSet(target)!;
  const plan = planImport(unpacked, set, {
    mode: target.mode,
  });
  const selected = origins ? new Set(origins) : defaultSelectionOf(plan);
  const { rows } = resolveSelection(plan, selected);
  const fonts = fontResolver(plan.fonts);
  const trace = new ImportWrites();
  const draft = applyPlan(plan, rows, {
    trace,
    useAuthorAudio: true,
    clipPhraseIds: null,
    resolveFontId: fonts.resolve,
  });
  return {
    draft,
    result: commitImport(target, draft, fonts.fontsFor(draft))!,
    rows,
    trace,
    before: set,
  };
}

function recordedImport(
  id: string,
  target: ImportTarget,
  origins: string[],
  source = richProfileSet(),
) {
  const { draft, result, rows, trace, before } = runImport(
    target,
    origins,
    source,
  );
  const loadout = findLoadout(result.loadoutId)!;
  const after = readProfileSet(loadout)!;
  if (target.mode === "new" && !draft.damage.groups.length)
    before.damage.groups = after.damage.groups;
  saveReceipt(
    {
      id,
      time: 1,
      title: id,
      target: { ...loadout },
      created: target.mode === "new",
      previous: null,
      fonts: [],
      ...receiptData(before, after, rows, trace),
    },
    after,
  );
  return loadout;
}

describe("commit", () => {
  beforeEach(() => {
    reset();
  });

  it("retains replaced font bytes for undo and rechecks a stale preview", () => {
    const loadout = findLoadout("loadout_a")!;
    const group = SETTINGS.monitoring.state.skillDamage.profiles.find(
      (p) => p.id === loadout.damageProfileId,
    )!.groups[0]!;
    group.fontId = "old-font";
    SETTINGS.skillDamageFonts.state.fonts = [
      { id: "old-font", name: "Local", dataUrl: "data:font/woff2;base64,AAAA" },
    ];
    const before = readProfileSet(loadout)!;
    const source = richProfileSet();
    source.damage.groups[0]!.id = group.id;
    const plan = planImport(unpackBundle(wholeBundle(source)), before, {
      mode: "merge",
    });
    const { rows } = resolveSelection(
      plan,
      new Set(["damage.group|" + group.id]),
    );
    const trace = new ImportWrites();
    const draft = applyPlan(plan, rows, {
      useAuthorAudio: false,
      clipPhraseIds: null,
      resolveFontId: () => null,
      trace,
    });
    commitImport({ mode: "merge", loadoutId: loadout.id }, draft, [], {
      retainFonts: ["old-font"],
    });
    const after = readProfileSet(loadout)!;
    const id = "test-font-undo";
    saveReceipt(
      {
        id,
        time: 1,
        title: "Font",
        target: loadout,
        created: false,
        previous: null,
        fonts: ["old-font"],
        ...receiptData(before, after, rows, trace),
      },
      after,
    );
    pruneUnusedSkillDamageFonts();
    expect(SETTINGS.skillDamageFonts.state.fonts).toHaveLength(1);
    const preview = previewUndo(id)!;
    const { x, y } = after.damage.groups[0]!.layout;
    patchPanel(
      "damage:" + group.id,
      { position: { x: x + 10, y } },
      loadout.id,
    );
    expect(undoImport(id, false, preview.token)).toBe(false);
    expect(undoImport(id, false, previewUndo(id)!.token)).toBe(true);
    expect(readProfileSet(loadout)!.damage.groups[0]?.fontId).toBe("old-font");
    expect(SETTINGS.skillDamageFonts.state.undoFontIds).toEqual([]);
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

  it("keeps an inherited resource position until layout is picked and never shares a width", () => {
    const before = richProfileSet();
    delete before.skill.resourceSectionLayouts;
    const source = structuredClone(before);
    source.skill.overlaySizes.panelAttrFontSize = 30;
    source.skill.resourceSectionLayouts = {
      professionCount: { position: { x: 420, y: 360 } },
    };
    source.skill.textBuffPanelStyle!.rowWidth = 450;
    const plan = planImport(unpackBundle(wholeBundle(source)), before, {
      mode: "merge",
    });
    const apply = (...selection: string[]) =>
      applyPlan(plan, resolveSelection(plan, new Set(selection)).rows, {
        useAuthorAudio: false,
        clipPhraseIds: null,
        resolveFontId: () => null,
      });
    const hidden = apply("skill.resources|", "skill.style|");
    expect(
      hidden.skill.resourceSectionLayouts?.["professionCount"],
    ).toBeUndefined();
    expect(hidden.skill.textBuffPanelStyle!.rowWidth).toBe(
      before.skill.textBuffPanelStyle!.rowWidth,
    );
    const explicit = apply("layout.skill|");
    expect(explicit.skill.resourceSectionLayouts).toEqual(
      source.skill.resourceSectionLayouts,
    );
    expect(explicit.skill.textBuffPanelStyle!.rowWidth).toBe(450);
    expect(explicit.skill.overlaySizes.panelAttrFontSize).toBe(
      before.skill.overlaySizes.panelAttrFontSize,
    );
    expect(changedParts(before, explicit)).toEqual([]);
  });

  it("recomputes the preview from the author's coordinates for each target frame", () => {
    const frame = (width: number) => ({
      monitorKey: "0,0",
      width,
      height: (width * 9) / 16,
      game: { left: 0, top: 0, width, height: (width * 9) / 16 },
    });
    const active = findLoadout("loadout_a")!;
    const other = { ...active, id: "loadout_b", name: "B" };
    SETTINGS.loadouts.state.items.push(other);
    rememberLayoutFrame(frame(1920), active.id);
    rememberLayoutFrame(frame(1280), other.id);
    const source = richProfileSet();
    source.skill.overlayPositions.textBuffPanel = { x: 400, y: 240 };
    const bundle = wholeBundle(source);
    bundle.meta.frame = shareFrame(frame(2560));
    const opened = openBundle(JSON.stringify(bundle), "inline", frame(1600));
    if (!("unpacked" in opened)) throw new Error(opened.error);
    const position = (target: ImportTarget) =>
      forTargetFrame(opened, target).unpacked.source.skill.overlayPositions
        .textBuffPanel;
    expect(position({ mode: "merge", loadoutId: active.id })).toEqual({
      x: 300,
      y: 180,
    });
    expect(position({ mode: "merge", loadoutId: other.id })).toEqual({
      x: 200,
      y: 120,
    });
    expect(position({ mode: "new" })).toEqual({ x: 250, y: 150 });
  });

  it("exports, imports and undoes layout on an inactive loadout sharing every profile", () => {
    const active = findLoadout("loadout_a")!;
    const target = { ...active, id: "loadout_b", name: "B" };
    SETTINGS.loadouts.state.items.push(target);
    const panel = "game:textBuffPanel";
    patchPanel(panel, { position: { x: 101, y: 102 }, scale: 1.2 }, active.id);
    patchPanel(panel, { position: { x: 301, y: 302 }, scale: 1.4 }, target.id);
    const before = readProfileSet(target)!;
    expect(
      unpackBundle(wholeBundle(before)).source.skill.overlayPositions
        .textBuffPanel,
    ).toEqual({ x: 301, y: 302 });
    const source = readProfileSet(active)!;
    const plan = planImport(unpackBundle(wholeBundle(source)), before, {
      mode: "merge",
    });
    const { rows } = resolveSelection(plan, new Set(["layout.skill|"]));
    const trace = new ImportWrites();
    const draft = applyPlan(plan, rows, {
      useAuthorAudio: false,
      clipPhraseIds: null,
      resolveFontId: () => null,
      trace,
    });
    const sharedProfiles = SETTINGS.skillMonitor.state.profiles;
    expect(changedParts(before, draft)).toEqual([]);
    commitImport({ mode: "merge", loadoutId: target.id }, draft, []);
    const after = readProfileSet(target)!;
    expect(after.skill.overlayPositions.textBuffPanel).toEqual({
      x: 101,
      y: 102,
    });
    expect(after.skill.overlaySizes.textBuffPanelScale).toBe(1.2);
    expect(SETTINGS.skillMonitor.state.profiles).toBe(sharedProfiles);
    const id = "test-undo-layout";
    saveReceipt(
      {
        id,
        time: 1,
        title: "Layout",
        target,
        created: false,
        previous: null,
        fonts: [],
        ...receiptData(before, after, rows, trace),
      },
      after,
    );
    const preview = previewUndo(id)!;
    expect(preview.shared).toEqual([]);
    expect(preview.keepCurrent).toBe(false);
    patchPanel(panel, { position: { x: 205, y: 206 } }, active.id);
    expect(undoImport(id, false, preview.token)).toBe(true);
    expect(
      readProfileSet(target)!.skill.overlayPositions.textBuffPanel,
    ).toEqual({ x: 301, y: 302 });
    expect(readProfileSet(target)!.skill.overlaySizes.textBuffPanelScale).toBe(
      1.4,
    );
    expect(
      readProfileSet(active)!.skill.overlayPositions.textBuffPanel,
    ).toEqual({ x: 205, y: 206 });
    expect(SETTINGS.skillMonitor.state.profiles).toBe(sharedProfiles);
  });

  it.each(["layout.skill|", "skill.resources|"])(
    "undoes a first %s resource override independently of visibility and geometry",
    (origin) => {
      const a = findLoadout("loadout_a")!;
      const b = createLoadout({
        skillProfileId: a.skillProfileId,
        activate: false,
      });
      const key = "bar:14011:14017";
      const panel = "game:resource:" + key;
      const geometry = { position: { x: 202, y: 420 }, scale: 1.5 };
      const source = readProfileSet(a)!;
      source.skill.resourceSectionLayouts = {
        [key]: { ...geometry, visible: false },
      };
      const id = "resource-" + origin;
      recordedImport(id, { mode: "merge", loadoutId: a.id }, [origin], source);
      const layout = origin === "layout.skill|";
      expect(readPanel(panel, a.id)).toEqual(layout ? geometry : {});
      switchLoadout(b);
      if (layout)
        updateActiveProfile((profile) =>
          setResourceSectionVisible(profile, key, false),
        );
      else patchPanel(panel, geometry, a.id);
      expect(
        readProfileSet(findLoadout(b)!)!.skill.resourceSectionLayouts?.[key],
      ).toEqual({ visible: false });
      const preview = previewUndo(id)!;
      expect(preview.keepCurrent).toBe(false);
      expect(preview.keptChanges).toBe(0);
      expect(undoImport(id, false, preview.token)).toBe(true);
      expect(readPanel(panel, a.id)).toEqual(layout ? {} : geometry);
      expect(readPanel(panel, b)).toEqual({});
      expect(
        readProfileSet(findLoadout(b)!)!.skill.resourceSectionLayouts?.[key],
      ).toEqual(layout ? { visible: false } : undefined);
    },
  );

  it.each(["replace", "delete"])(
    "restores only fixed panels after %s of a profile, even with matching region ids",
    (operation) => {
      const a = findLoadout("loadout_a")!;
      const b = findLoadout(createLoadout({ activate: false }))!;
      const fixed = "game:textBuffPanel";
      const dynamic = "game:skillCd:skill_cd_region_1";
      const original = { position: { x: 40, y: 90 }, scale: 1.2 };
      const other = { position: { x: 55, y: 33 }, scale: 1.5 };
      patchPanel(fixed, original, a.id);
      patchPanel(fixed, other, b.id);
      patchPanel(dynamic, original, a.id);
      const id = "rebind-" + operation;
      recordedImport(id, { mode: "merge", loadoutId: a.id }, ["layout.skill|"]);
      const imported = readPanel(dynamic, a.id);
      expect(imported).not.toEqual(original);
      if (operation === "replace")
        setLoadoutSkillProfile(a.id, b.skillProfileId);
      else removeSkillProfileEverywhere(a.skillProfileId);
      patchPanel(dynamic, imported, a.id);
      const preview = previewUndo(id)!;
      expect(receiptContentPresent(preview.receipt)).toBe(true);
      expect(preview.keepCurrent).toBe(false);
      expect(preview.shared).toEqual([]);
      expect(undoImport(id, false, preview.token)).toBe(true);
      expect(readPanel(fixed, a.id)).toEqual(original);
      expect(readPanel(fixed, b.id)).toEqual(other);
      expect(readPanel(dynamic, a.id)).toEqual(imported);
      expect(readPanel(dynamic, b.id)).toEqual({});
    },
  );

  it("preserves a shared panel moved in another loadout and its dependencies", () => {
    const a = findLoadout("loadout_a")!;
    const b = { ...a, id: "loadout_b", name: "B" };
    SETTINGS.loadouts.state.items.push(b);
    const id = "shared-addition";
    const panel = "game:customPanel:panel_a";
    recordedImport(id, { mode: "merge", loadoutId: a.id }, [
      "panel.custom|panel_a",
      "dbm.skill|3310021",
    ]);
    const untouched = previewUndo(id)!;
    expect(untouched.moved).toEqual([]);
    const edit = { position: { x: 23, y: 94 }, scale: 1.6, width: 412 };
    patchPanel(panel, edit, b.id);
    expect(undoImport(id, false, untouched.token)).toBe(false);
    const preview = previewUndo(id)!;
    expect(preview.moved).toHaveLength(1);
    expect(undoImport(id, false, preview.token)).toBe(true);
    expect(readPanel(panel, b.id)).toEqual(edit);
    const set = readProfileSet(b)!;
    expect(set.skill.customPanelGroups?.some((p) => p.id === "panel_a")).toBe(
      true,
    );
    expect(set.globals.composites.map((c) => c.id)).toContain(-101);
    expect(set.monster.dbmAliases["3310021"]).toBeUndefined();
  });

  it("keeps a shared composite icon moved in another loadout and its group", () => {
    const a = findLoadout("loadout_a")!;
    const b = createLoadout({
      skillProfileId: a.skillProfileId,
      activate: false,
    });
    const id = "shared-composite";
    recordedImport(id, { mode: "merge", loadoutId: a.id }, [
      "buff.monitor|-101",
      "dbm.skill|3310021",
    ]);
    const untouched = previewUndo(id)!;
    expect(untouched.moved).toEqual([]);
    const edit = { position: { x: 575, y: 328 }, iconSize: 59 };
    patchPanel("game:buff:-101", edit, b);
    expect(undoImport(id, false, untouched.token)).toBe(false);
    const preview = previewUndo(id)!;
    expect(preview.moved).toHaveLength(1);
    expect(undoImport(id, false, preview.token)).toBe(true);
    expect(readPanel("game:buff:-101", b)).toEqual(edit);
    expect(readPanel("game:buff:-101", a.id)).toEqual({});
    const set = readProfileSet(a)!;
    expect(set.skill.monitoredBuffIds).toContain(-101);
    expect(
      set.skill.buffGroups.find((g) => g.id === "grp_b")?.buffIds,
    ).toContain(-101);
    expect(set.globals.composites.map((c) => c.id)).toContain(-101);
    expect(set.monster.dbmAliases["3310021"]).toBeUndefined();
  });

  it("protects a composite's parked secondary placement under another skill profile", () => {
    const b = findLoadout(createLoadout({ activate: false }))!;
    const id = "parked-composite";
    recordedImport(id, { mode: "merge", loadoutId: "loadout_a" }, [
      "buff.composite|-101",
    ]);
    const key = panelKey(b, "game:buff:-101");
    const point = { displayId: "right", x: 500, y: 420 };
    saveLocalLayout(
      { ...localLayout(b.id), placements: { [key]: point } },
      b.id,
    );
    const preview = previewUndo(id)!;
    expect(preview.moved).toHaveLength(1);
    expect(preview.draft.globals.composites.map((c) => c.id)).toContain(-101);
    const forced = previewUndo(id, true)!;
    expect(forced.shared).toContain(b.name);
    localLayout(b.id).placements[key]!.x += 2;
    expect(undoImport(id, true, forced.token)).toBe(false);
    expect(undoImport(id, true, previewUndo(id, true)!.token)).toBe(true);
    expect(localLayout(b.id).placements[key]).toBeUndefined();
    expect(SETTINGS.skillMonitor.state.buffComposites).toHaveLength(0);
  });

  it.each(["loadout_a", "loadout_b"])(
    "protects a secondary-screen-only move in %s until explicitly removed",
    (owner) => {
      const a = findLoadout("loadout_a")!;
      const b = { ...a, id: "loadout_b", name: "B" };
      SETTINGS.loadouts.state.items.push(b);
      const id = "secondary-" + owner;
      recordedImport(id, { mode: "merge", loadoutId: a.id }, [
        "monster.buffPanel|burst",
      ]);
      const key = panelKey(a, "monster:buff:burst");
      const point = { displayId: "right", x: 500, y: 420 };
      saveLocalLayout(
        { ...localLayout(owner), placements: { [key]: point } },
        owner,
      );
      const preview = previewUndo(id)!;
      expect(preview.moved).toEqual(["Burst"]);
      expect(
        preview.draft.monster.monsterBuffPanels.some((p) => p.id === "burst"),
      ).toBe(true);
      const forced = previewUndo(id, true)!;
      expect(forced.shared).toContain(b.name);
      localLayout(owner).placements[key]!.x += 2;
      expect(undoImport(id, true, forced.token)).toBe(false);
      expect(undoImport(id, true, previewUndo(id, true)!.token)).toBe(true);
      expect(localLayout(owner).placements[key]).toBeUndefined();
      expect(
        readProfileSet(b)!.monster.monsterBuffPanels.some(
          (p) => p.id === "burst",
        ),
      ).toBe(false);
    },
  );

  it("removes only the old owner's panel when the importing loadout has been rebound", () => {
    const a = findLoadout("loadout_a")!;
    const b = { ...a, id: "loadout_b", name: "B" };
    SETTINGS.loadouts.state.items.push(b);
    const id = "rebound";
    recordedImport(id, { mode: "merge", loadoutId: a.id }, [
      "monster.buffPanel|burst",
    ]);
    const panel = "monster:buff:burst";
    const replacement = createMonsterProfile(
      "replacement",
      richProfileSet().monster,
    );
    setLoadoutMonsterProfile(a.id, replacement);
    patchPanel(panel, { scale: 1.9 }, a.id);
    expect(previewUndo(id)!.moved).toEqual([]);
    patchPanel(panel, { scale: 1.3 }, b.id);
    expect(previewUndo(id)!.moved).toEqual(["Burst"]);
    expect(undoImport(id, true, previewUndo(id, true)!.token)).toBe(true);
    expect(readPanel(panel, b.id)).toEqual({});
    expect(readPanel(panel, a.id)).toEqual({ scale: 1.9 });
    expect(
      SETTINGS.loadouts.state.layoutsById[a.id]!.panels[panelKey(b, panel)],
    ).toBeUndefined();
  });

  it("ignores an automatic frame, empty overrides and migrated default minimap rectangles", () => {
    const id = "unmodified-new";
    const loadout = recordedImport(id, { mode: "new" }, ["dbm.skill|3310021"]);
    const preview = previewUndo(id)!;
    expect(preview.removeTarget).toBe(true);
    rememberLayoutFrame(
      {
        monitorKey: "0,0",
        width: 1920,
        height: 1080,
        game: { left: 0, top: 0, width: 1920, height: 1080 },
      },
      loadout.id,
    );
    const { x, y, width, scale } = createDefaultMinimapConfig().mapPanel;
    patchPanel(
      "minimap:mapPanel",
      { position: { x, y }, width, scale },
      loadout.id,
    );
    SETTINGS.loadouts.state.layoutsById[loadout.id]!.panels[
      "minimap:infoPanel"
    ] = {};
    expect(undoImport(id, false, preview.token)).toBe(true);
    expect(findLoadout(loadout.id)).toBeUndefined();
  });

  it("keeps a new loadout whose catch-all grid was moved then hidden", () => {
    const id = "hidden-catch-all";
    const loadout = recordedImport(id, { mode: "new" }, ["dbm.skill|3310021"]);
    const untouched = previewUndo(id)!;
    expect(untouched.removeTarget).toBe(true);
    switchLoadout(loadout.id);
    updateActiveProfile((p) => setIconCatchAll(p, true));
    const edit = { position: { x: 120, y: 160 }, iconSize: 53 };
    patchPanel("game:individualAllGroup", edit);
    updateActiveProfile((p) => setIconCatchAll(p, false));
    expect(undoImport(id, false, untouched.token)).toBe(false);
    const preview = previewUndo(id)!;
    expect(preview.removeTarget).toBe(false);
    expect(undoImport(id, false, preview.token)).toBe(true);
    expect(findLoadout(loadout.id)).toBeDefined();
    expect(readPanel("game:individualAllGroup", loadout.id)).toEqual(edit);
  });

  it.each(["multiscreen", "base", "placement", "minimap"])(
    "preserves new imports with local %s edits",
    (field) => {
      const id = "local-new-" + field;
      const loadout = recordedImport(id, { mode: "new" }, [
        "dbm.skill|3310021",
      ]);
      const preview = previewUndo(id)!;
      expect(preview.removeTarget).toBe(true);
      const local = localLayout(loadout.id);
      if (field === "multiscreen") local.multiScreen = true;
      if (field === "base") local.baseDisplayId = "left";
      if (field === "placement")
        local.placements["game:textBuffPanel"] = {
          displayId: "right",
          x: 24,
          y: 36,
        };
      if (field === "minimap")
        patchPanel("minimap:infoPanel", { width: 522 }, loadout.id);
      expect(undoImport(id, false, preview.token)).toBe(false);
      const updated = previewUndo(id)!;
      expect(updated.removeTarget).toBe(false);
      expect(undoImport(id, false, updated.token)).toBe(true);
      expect(findLoadout(loadout.id)).toBeDefined();
      expect(localLayout(loadout.id)).toEqual(local);
      if (field === "minimap")
        expect(readPanel("minimap:infoPanel", loadout.id).width).toBe(522);
    },
  );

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
    expect(
      SETTINGS.skillMonitor.state.profiles.find(
        (p) => p.id === created.skillProfileId,
      ),
    ).not.toHaveProperty("overlayPositions");
    expect(canonical(comparable(readProfileSet(created)!))).toBe(
      canonical(comparable(draft)),
    );
  });
});
