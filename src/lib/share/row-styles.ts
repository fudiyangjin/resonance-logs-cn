/**
 * @file Shared row styles never leave this install: what a set exports,
 * and what an import compares against, is the look each panel draws with,
 * not a reference the receiver could not resolve.
 */
import {
  detachRowStyles,
  mapMonsterRowStyles,
  mapSkillRowStyles,
} from "$lib/row-style-refs";
import type { ProfileSet } from "./types";

/** `set` with every shared-style reference turned into plain values. */
export function expandRowStyleRefs(set: ProfileSet): ProfileSet {
  const detach = detachRowStyles(set.globals.rowStyles ?? []);
  return {
    ...set,
    skill: mapSkillRowStyles(set.skill, detach),
    monster: mapMonsterRowStyles(set.monster, detach),
  };
}
