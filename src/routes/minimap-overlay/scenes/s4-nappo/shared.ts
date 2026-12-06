import { t, type MessageKey } from "$lib/i18n/index.svelte";
import type { MinimapEntity } from "$lib/api";
import type { MapIcon } from "../../scene-types";

export type Point = { x: number; z: number };
export type NappoKey<K = MessageKey> = K extends `minimap.nappo.${infer S}`
  ? S
  : never;
export const label = (key: NappoKey) => t(`minimap.nappo.${key}`);
export const isParty = (e: MinimapEntity) =>
  e.kind === "local" || e.kind === "teammate";

export function pin(
  at: Point,
  glyph: string,
  color: string,
  caption?: NappoKey,
): MapIcon {
  return {
    x: at.x,
    z: at.z,
    sizePx: 22,
    fallbackLabel: glyph,
    fallbackColor: color,
    ...(caption && { caption: label(caption) }),
  };
}
