import { describe, expect, it } from "vitest";
import { frameTransform } from "$lib/hud-layout/transform";
import {
  transformDamageProfile,
  transformMonsterProfile,
  transformSkillProfile,
} from "$lib/hud-layout/walk";
import { normalizeProfileSet } from "./profile-set";
import { KINDS, kindOf } from "./registry";
import type { ProfileSet } from "./types";
import { comparable, richProfileSet, wholeBundle } from "./test-fixtures";
import { unpackBundle } from "./unpack";

// A windowed 1600x900 game on 2560x1440, onto a fullscreen 1920x1080 one:
// every position moves and every size scales by 1.2.
const transform = frameTransform(
  {
    width: 2560,
    height: 1440,
    game: { left: 300, top: 200, width: 1600, height: 900 },
  },
  {
    width: 1920,
    height: 1080,
    game: { left: 0, top: 0, width: 1920, height: 1080 },
  },
)!;

function walk(set: ProfileSet): ProfileSet {
  return normalizeProfileSet({
    ...set,
    skill: transformSkillProfile(set.skill, transform),
    monster: transformMonsterProfile(set.monster, transform),
    damage: transformDamageProfile(set.damage, transform),
  });
}

describe("share relayout", () => {
  it("moves a shared loadout as the local walker moves the profile", () => {
    const set = richProfileSet();
    const walked = walk(set);
    const unpacked = unpackBundle(wholeBundle(set), transform);
    expect(unpacked.items.filter((item) => item.status !== "ok")).toEqual([]);
    expect(comparable(unpacked.source)).toEqual(comparable(walked));
  });

  // Without the layout items, new containers and icons take their place
  // from their own item: each must move as the walker moves it.
  it("moves each item on its own as the walker moves it", () => {
    const set = richProfileSet();
    const walked = walk(set);
    const bundle = wholeBundle(set);
    const items = bundle.items.filter(
      (item) => kindOf(item.kind)?.category !== "layout",
    );
    const unpacked = unpackBundle({ ...bundle, items }, transform);
    for (const item of items) {
      const kind = kindOf(item.kind)!;
      if (!kind.relayout) continue;
      expect(
        kind.extract(unpacked.source, item.key),
        `${item.kind}|${item.key}`,
      ).toEqual(kind.extract(walked, item.key));
    }
  });

  it("marks the items whose positions or sizes moved", () => {
    const unpacked = unpackBundle(wholeBundle(richProfileSet()), transform);
    expect(unpacked.moved.has("layout.skill|")).toBe(true);
    expect(unpacked.moved.has("layout.monster|")).toBe(true);
    expect(
      [...unpacked.moved].some((origin) => origin.startsWith("dbm.")),
    ).toBe(false);
  });

  it("leaves the bundle as written without a transform", () => {
    const set = richProfileSet();
    const unpacked = unpackBundle(wholeBundle(set));
    expect(unpacked.moved.size).toBe(0);
    expect(comparable(unpacked.source)).toEqual(comparable(set));
  });

  it("gives every kind that places something on screen a relayout", () => {
    const missing = KINDS.filter(
      (kind) =>
        (kind.category === "layout" ||
          (kind.placement ?? []).some((field) => field !== "index")) &&
        !kind.relayout,
    ).map((kind) => kind.id);
    expect(missing).toEqual([]);
  });
});
