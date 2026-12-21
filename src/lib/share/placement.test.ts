import { describe, expect, it } from "vitest";
import {
  currentLayoutFrame,
  rememberLayoutFrame,
  shareFrame,
} from "$lib/hud-layout/local-frame";
import { frameTransform } from "$lib/hud-layout/transform";
import { patchPanel, readPanel } from "$lib/hud-layout/layouts.svelte";
import {
  createLoadout,
  findLoadout,
  removeLoadout,
} from "$lib/loadouts.svelte";
import { SETTINGS } from "$lib/settings-store";
import { applyPlan, writesMovedPlacement } from "./apply";
import { buildItems, readBundle } from "./bundle";
import { changedParts, writeSet } from "./commit";
import stormblade from "./fixtures/v2/0.3.1-stormblade.json";
import { planImport, resolveSelection, type ImportPlan } from "./plan";
import { readProfileSet } from "./profile-set";
import { forTargetFrame, openBundle } from "./session";
import { richProfileSet, wholeBundle } from "./test-fixtures";
import { unpackBundle } from "./unpack";

function apply(plan: ImportPlan, ...origins: string[]) {
  const { rows } = resolveSelection(plan, new Set(origins));
  return applyPlan(plan, rows, {
    useAuthorAudio: false,
    clipPhraseIds: null,
    resolveFontId: () => null,
  });
}

function frame(width: number) {
  const height = (width * 9) / 16;
  return {
    monitorKey: "0,0",
    width,
    height,
    game: { left: 0, top: 0, width, height },
  };
}

describe("selective placement imports", () => {
  it("shares geometry on its own without importing content or appearance", () => {
    const target = richProfileSet();
    const source = structuredClone(target);
    source.skill.textBuffPanelStyle!.rowWidth = 410;
    source.skill.customPanelGroups![0]!.style.rowWidth = 370;
    source.skill.resourceSectionLayouts = {
      "bar:15001:15007": {
        position: { x: 80, y: 400 },
        scale: 1.2,
        visible: false,
      },
    };
    Object.assign(source.skill.individualMonitorAllGroup!, {
      position: { x: 400, y: 600 },
      iconSize: 60,
    });
    source.monster.hpPanelStyle.rowWidth = 360;
    source.monster.monsterBuffPanels[1]!.style.rowWidth = 390;
    source.monster.teammateCdPanelStyle.slots.twenty.nudge = { x: -6, y: 8 };
    const { items } = buildItems(
      source,
      [
        { kind: "layout.skill", key: "" },
        { kind: "layout.monster", key: "" },
        { kind: "layout.monsterBuffPanel", key: "burst" },
      ],
      new Map(),
      false,
    );
    expect(items).toHaveLength(3);
    const bundle = { ...wholeBundle(source), items };
    const plan = planImport(unpackBundle(bundle), target, { mode: "merge" });
    expect(plan.rows.map((row) => row.state)).toEqual([
      "differs",
      "differs",
      "differs",
    ]);
    const result = apply(
      plan,
      "layout.skill|",
      "layout.monster|",
      "layout.monsterBuffPanel|burst",
    );
    expect(changedParts(target, result)).toEqual([]);
    expect(result.skill.textBuffPanelStyle!.rowWidth).toBe(410);
    expect(result.skill.customPanelGroups![0]!.style.rowWidth).toBe(370);
    expect(result.monster.hpPanelStyle.rowWidth).toBe(360);
    expect(result.monster.panelStyle).not.toHaveProperty("rowWidth");
    expect(result.monster.monsterBuffPanels[1]!.style.rowWidth).toBe(390);
    expect(result.monster.teammateCdPanelStyle.slots.twenty.nudge).toEqual({
      x: -6,
      y: 8,
    });
    expect(result.skill.resourceSectionLayouts).toEqual({
      "bar:15001:15007": { position: { x: 80, y: 400 }, scale: 1.2 },
    });
    expect(result.skill.individualMonitorAllGroup).toMatchObject({
      position: { x: 400, y: 600 },
      iconSize: 60,
    });
    const repeated = planImport(unpackBundle(bundle), result, {
      mode: "merge",
    });
    expect(repeated.rows.every((row) => row.state === "same")).toBe(true);
    const adapted = planImport(
      unpackBundle(bundle, frameTransform(frame(2560), frame(1920))),
      target,
      { mode: "merge" },
    );
    const { skill } = apply(adapted, "layout.skill|");
    expect(skill.individualMonitorAllGroup).toMatchObject({
      position: { x: 300, y: 450 },
      iconSize: 45,
    });
    expect(skill.resourceSectionLayouts!["bar:15001:15007"]).toEqual({
      position: { x: 60, y: 300 },
      scale: 0.9,
    });
  });

  it("takes only newly monitored category geometry when merging options, including frame conversion", () => {
    const target = richProfileSet();
    target.skill.buffDisplayMode = "individual";
    target.skill.monitoredBuffCategories = ["alchemy"];
    target.skill.overlayPositions.categoryIconPositions = {
      alchemy: { x: 16, y: 25 },
    };
    target.skill.overlaySizes.categoryIconSizes = { alchemy: 47 };
    const source = structuredClone(target);
    source.skill.monitoredBuffCategories = ["alchemy", "food"];
    source.skill.overlayPositions.categoryIconPositions = {
      alchemy: { x: 860, y: 380 },
      food: { x: 800, y: 280 },
    };
    source.skill.overlaySizes.categoryIconSizes = { alchemy: 72, food: 84 };
    const unpacked = unpackBundle(
      wholeBundle(source),
      frameTransform(frame(2560), frame(1920)),
    );
    const plan = planImport(unpacked, target, { mode: "merge" });
    const { skill } = apply(plan, "skill.options|");
    expect(skill.monitoredBuffCategories).toEqual(["alchemy", "food"]);
    expect(skill.overlayPositions.categoryIconPositions).toEqual({
      alchemy: { x: 16, y: 25 },
      food: { x: 600, y: 210 },
    });
    expect(skill.overlaySizes.categoryIconSizes).toEqual({
      alchemy: 47,
      food: 63,
    });
    const { rows } = resolveSelection(plan, new Set(["skill.options|"]));
    expect(writesMovedPlacement(plan, unpacked.moved, rows)).toBe(true);
    expect(
      apply(plan, "layout.skill|").skill.overlaySizes.categoryIconSizes,
    ).toEqual({ alchemy: 54, food: 63 });

    // The player can have a saved icon without monitoring it, or monitor
    // a category without ever having set its size or position.
    target.skill.overlayPositions.categoryIconPositions = {
      food: { x: 20, y: 24 },
    };
    target.skill.overlaySizes.categoryIconSizes = {};
    const again = planImport(unpacked, target, { mode: "merge" });
    const reenabled = apply(again, "skill.options|").skill;
    expect(reenabled.overlayPositions.categoryIconPositions).toEqual({
      food: { x: 20, y: 24 },
    });
    expect(reenabled.overlaySizes.categoryIconSizes).toEqual({});
  });

  it("shares a newly monitored category but imports its placement only into the target loadout", () => {
    const a = findLoadout(createLoadout({ activate: false }))!;
    const b = createLoadout({
      skillProfileId: a.skillProfileId,
      activate: false,
    });
    try {
      const panel = "game:category:food";
      const parked = { position: { x: 40, y: 92 }, iconSize: 48 };
      patchPanel(panel, parked, b);
      const target = readProfileSet(a)!;
      const source = richProfileSet();
      source.skill.buffDisplayMode = "individual";
      source.skill.monitoredBuffCategories = ["food"];
      source.skill.overlayPositions.categoryIconPositions = {
        food: { x: 800, y: 280 },
      };
      source.skill.overlaySizes.categoryIconSizes = { food: 84 };
      const plan = planImport(unpackBundle(wholeBundle(source)), target, {
        mode: "merge",
      });
      writeSet(a, apply(plan, "skill.options|"), target);
      expect(readPanel(panel, a.id)).toEqual({
        position: { x: 800, y: 280 },
        iconSize: 84,
      });
      expect(readPanel(panel, b)).toEqual(parked);
      expect(
        readProfileSet(findLoadout(b)!)!.skill.monitoredBuffCategories,
      ).toEqual(["food"]);
    } finally {
      removeLoadout(b);
      removeLoadout(a.id);
    }
  });

  it("keeps the local catch-all grid across disable and re-enable imports", () => {
    const id = createLoadout({ activate: false });
    const loadout = findLoadout(id)!;
    const local = { position: { x: 115, y: 260 }, iconSize: 56 };
    const source = richProfileSet();
    const off = structuredClone(source);
    off.skill.individualMonitorAllGroup = null;
    function update(set: typeof source, ...origins: string[]) {
      const target = readProfileSet(loadout)!;
      const plan = planImport(unpackBundle(wholeBundle(set)), target, {
        mode: "merge",
      });
      writeSet(loadout, apply(plan, ...origins), target);
    }
    try {
      update(source, "skill.options|", "layout.skill|");
      patchPanel("game:individualAllGroup", local, id);
      update(off, "skill.options|");
      expect(
        readProfileSet(loadout)!.skill.individualMonitorAllGroup,
      ).toBeNull();
      expect(readPanel("game:individualAllGroup", id)).toEqual(local);
      update(source, "skill.options|");
      expect(
        readProfileSet(loadout)!.skill.individualMonitorAllGroup,
      ).toMatchObject(local);
      update(source, "layout.skill|");
      expect(readPanel("game:individualAllGroup", id).position).toEqual({
        x: 1500,
        y: 300,
      });
    } finally {
      removeLoadout(id);
    }
  });

  it("keeps local slot offsets omitted from a v2 file", () => {
    const target = richProfileSet();
    target.monster.teammateCdPanelStyle.slots.five.nudge = { x: 4, y: 5 };
    target.monster.teammateCdPanelStyle.slots.twenty.nudge = { x: 6, y: 7 };
    const read = readBundle(stormblade);
    if (!read.success) throw new Error(read.issues.join("\n"));
    const plan = planImport(unpackBundle(read.bundle), target, {
      mode: "merge",
    });
    const { monster } = apply(plan, "layout.monster|", "monster.style|");
    expect(monster.teammateCdPanelStyle.slots.five.nudge).toEqual({
      x: 4,
      y: 5,
    });
    expect(monster.teammateCdPanelStyle.slots.twenty.nudge).toEqual({
      x: 6,
      y: 7,
    });
    expect(monster.rosterPanelStyle.rowWidth).toBe(240);
  });

  it("does not replace a local layout with defaults added while reading v2", () => {
    const file = structuredClone(stormblade);
    Reflect.deleteProperty(file.monsterProfile.overlayPositions, "hpPanel");
    Reflect.deleteProperty(file.monsterProfile.overlaySizes, "hpPanelScale");
    Reflect.deleteProperty(file.monsterProfile, "rosterPanelStyle");
    Reflect.deleteProperty(
      file.skillProfile.overlaySizes,
      "buffCoverageGroupScale",
    );
    const target = richProfileSet();
    target.monster.overlayPositions.hpPanel = { x: 750, y: 510 };
    target.monster.overlaySizes.hpPanelScale = 1.7;
    target.monster.rosterPanelStyle.rowWidth = 418;
    target.skill.overlaySizes.buffCoverageGroupScale = 1.3;
    const read = readBundle(file);
    if (!read.success) throw new Error(read.issues.join("\n"));
    const plan = planImport(unpackBundle(read.bundle), target, {
      mode: "merge",
    });
    const { skill, monster } = apply(
      plan,
      "layout.skill|",
      "layout.monster|",
      "monster.style|",
    );
    expect(monster.overlayPositions.hpPanel).toEqual({ x: 750, y: 510 });
    expect(monster.overlaySizes.hpPanelScale).toBe(1.7);
    expect(monster.rosterPanelStyle.rowWidth).toBe(418);
    expect(skill.overlaySizes.buffCoverageGroupScale).toBe(1.3);
  });

  it("overwrites only geometry supplied by the author, even when style is also selected", () => {
    const target = richProfileSet();
    target.skill.resourceSectionLayouts = {
      professionCount: { position: { x: 17, y: 18 }, scale: 1.9 },
      counter: { position: { x: 19, y: 20 }, scale: 0.7 },
    };
    target.skill.textBuffPanelStyle!.rowWidth = 410;
    target.skill.customPanelGroups![0]!.style.rowWidth = 350;
    target.monster.hpPanelStyle.rowWidth = 365;
    target.monster.monsterBuffPanels[1]!.style.rowWidth = 414;
    const source = structuredClone(target);
    source.skill.resourceSectionLayouts = {
      professionCount: { position: { x: 89, y: 90 }, visible: false },
      counter: { scale: 1.3 },
    };
    delete source.skill.textBuffPanelStyle!.rowWidth;
    delete source.skill.customPanelGroups![0]!.style.rowWidth;
    delete source.monster.hpPanelStyle.rowWidth;
    delete source.monster.monsterBuffPanels[1]!.style.rowWidth;
    const plan = planImport(unpackBundle(wholeBundle(source)), target, {
      mode: "merge",
    });
    const layouts = [
      "layout.skill|",
      "layout.monster|",
      "layout.monsterBuffPanel|burst",
    ];
    for (const styles of [
      [],
      [
        "skill.style|",
        "panel.custom|panel_a",
        "skill.resources|",
        "monster.style|",
        "monster.buffPanelStyle|burst",
      ],
    ]) {
      const { skill, monster } = apply(plan, ...layouts, ...styles);
      expect(skill.resourceSectionLayouts).toEqual({
        professionCount: {
          position: { x: 89, y: 90 },
          scale: 1.9,
          ...(styles.length ? { visible: false } : {}),
        },
        counter: { position: { x: 19, y: 20 }, scale: 1.3 },
      });
      expect(skill.textBuffPanelStyle!.rowWidth).toBe(410);
      expect(skill.customPanelGroups![0]!.style.rowWidth).toBe(350);
      expect(monster.hpPanelStyle.rowWidth).toBe(365);
      expect(monster.monsterBuffPanels[1]!.style.rowWidth).toBe(414);
    }
  });

  it("does not import positions, sizes or offsets synthesized for older readers", () => {
    const target = richProfileSet();
    target.monster.teammateCdPanelStyle.slots.five.nudge = { x: 7, y: 9 };
    target.monster.teammateCdPanelStyle.slots.twenty.nudge = { x: 1, y: 4 };
    target.monster.rosterPanelStyle.rowWidth = 365;
    target.monster.overlayPositions.hpPanel = { x: 740, y: 540 };
    target.monster.overlaySizes.hpPanelScale = 1.8;
    target.skill.overlaySizes.iconBuffSizes[2110054] = 72;
    const bundle = wholeBundle(richProfileSet());
    const style = bundle.items.find((item) => item.kind === "monster.style")!
      .data as typeof target.monster;
    Reflect.deleteProperty(style.teammateCdPanelStyle.slots.five, "nudge");
    Reflect.deleteProperty(style.rosterPanelStyle, "rowWidth");
    const layout = bundle.items.find((item) => item.kind === "layout.monster")!
      .data as typeof target.monster;
    Reflect.deleteProperty(layout.overlayPositions, "hpPanel");
    Reflect.deleteProperty(layout.overlaySizes, "hpPanelScale");
    const unpacked = unpackBundle(
      bundle,
      frameTransform(frame(2560), frame(1920)),
    );
    const plan = planImport(unpacked, target, { mode: "merge" });
    const result = apply(
      plan,
      "monster.style|",
      "layout.monster|",
      "layout.skill|",
    );
    const { slots } = result.monster.teammateCdPanelStyle;
    expect(slots.five.nudge).toEqual({ x: 7, y: 9 });
    expect(slots.twenty.nudge).toEqual({ x: 0, y: 0 });
    expect(result.monster.rosterPanelStyle.rowWidth).toBe(365);
    expect(result.monster.overlayPositions.hpPanel).toEqual({ x: 740, y: 540 });
    expect(result.monster.overlaySizes.hpPanelScale).toBe(1.8);
    expect(result.skill.overlaySizes.iconBuffSizes[2110054]).toBe(72);
  });

  it("assigns attribute text settings to the appearance item in new and older bundles", () => {
    const target = richProfileSet();
    const source = structuredClone(target);
    const style = {
      panelAttrFontSize: 23,
      panelAttrGap: 9,
      panelAttrColumnGap: 42,
      panelAttrTextStyle: {
        followBase: false,
        textShadowEnabled: false,
        backgroundEnabled: true,
        backgroundOpacity: 0.6,
      },
    };
    Object.assign(source.skill.overlaySizes, style);
    const bundle = wholeBundle(source);
    const appearance = bundle.items.find(
      (item) => item.kind === "skill.style",
    )!;
    const old = structuredClone(bundle);
    const oldStyle = old.items.find((item) => item.kind === "skill.style")!;
    Reflect.deleteProperty(oldStyle.data as object, "overlaySizes");
    for (const input of [bundle, old, { ...bundle, items: [appearance] }]) {
      const plan = planImport(unpackBundle(input), target, { mode: "merge" });
      expect(plan.byOrigin.get("skill.style|")!.state).toBe("differs");
      if (!plan.byOrigin.has("layout.skill|")) {
        expect(apply(plan, "skill.style|").skill.overlaySizes).toMatchObject(
          style,
        );
        continue;
      }
      expect(plan.byOrigin.get("layout.skill|")!.state).toBe("same");
      const layout = apply(plan, "layout.skill|");
      expect(layout.skill.overlaySizes).toEqual(target.skill.overlaySizes);
      expect(changedParts(target, layout)).toEqual([]);
      for (const picked of [
        ["skill.style|"],
        ["layout.skill|", "skill.style|"],
      ]) {
        const result = apply(plan, ...picked);
        expect(result.skill.overlaySizes).toMatchObject(style);
        expect(changedParts(target, result)).toEqual(["skill"]);
      }
    }
    const legacyOnly = planImport(
      unpackBundle({ ...old, items: [oldStyle] }),
      source,
      { mode: "merge" },
    );
    expect(apply(legacyOnly, "skill.style|").skill.overlaySizes).toMatchObject(
      style,
    );
  });

  it("keeps author coordinates for a different target without a recorded frame", async () => {
    const state = SETTINGS.loadouts.state;
    const previous = state.activeId;
    const active = "share-frame-a";
    const other = "share-frame-b";
    state.activeId = active;
    try {
      const source = richProfileSet();
      source.skill.overlayPositions.textBuffPanel = { x: 400, y: 240 };
      const bundle = wholeBundle(source);
      bundle.meta.frame = shareFrame(frame(2560));
      const opened = openBundle(JSON.stringify(bundle), "inline", frame(1920));
      if (!("unpacked" in opened)) throw new Error(opened.error);
      const first = forTargetFrame(opened, {
        mode: "merge",
        loadoutId: active,
      });
      expect(first.unpacked.source.skill.overlayPositions.textBuffPanel.x).toBe(
        300,
      );
      expect(await currentLayoutFrame(other)).toBeNull();
      rememberLayoutFrame(frame(1280), active);
      const saved = forTargetFrame(first, { mode: "merge", loadoutId: active });
      expect(saved.unpacked.source.skill.overlayPositions.textBuffPanel.x).toBe(
        200,
      );
      state.activeId = other;
      const fresh = forTargetFrame(saved, { mode: "merge", loadoutId: other });
      expect(fresh.unpacked.source.skill.overlayPositions.textBuffPanel.x).toBe(
        400,
      );
      expect(fresh.unpacked.moved.size).toBe(0);
      expect(fresh.relayout).toBeNull();
      expect(
        forTargetFrame(fresh, { mode: "new" }).unpacked.source.skill
          .overlayPositions.textBuffPanel.x,
      ).toBe(300);
    } finally {
      state.activeId = previous;
      delete SETTINGS.hudDisplayLayout.state.byLoadout[active];
    }
  });
});
