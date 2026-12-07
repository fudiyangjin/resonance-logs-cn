import { getContext, setContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { SETTINGS, type LiveMeterProfileData } from "./settings-store";
const context = Symbol("DPS settings preview");
export function initMeterDrafts() {
  return setContext(context, new SvelteMap<string, number>());
}
export function meterDrafts() {
  return getContext<SvelteMap<string, number> | undefined>(context);
}
export type MeterStyle = Pick<
  LiveMeterProfileData,
  "tableCustomization" | "headerCustomization" | "appearance"
>;
const previewKey = Symbol("meter appearance preview");
type PreviewStyle = () => MeterStyle | undefined;

export function setMeterPreviewStyle(readStyle: PreviewStyle) {
  setContext(previewKey, readStyle);
}

function previewStyle() {
  return getContext<PreviewStyle | undefined>(previewKey);
}

export function meterAppearance() {
  const preview = previewStyle();
  return () => preview?.()?.appearance ?? SETTINGS.live.appearance.state;
}

/** Read the selected preset in its preview, otherwise use the window's settings and slider drafts. */
function draftView<K extends "tableCustomization" | "headerCustomization">(
  section: K,
) {
  const drafts = meterDrafts();
  const preview = previewStyle();
  return new Proxy({} as MeterStyle[K], {
    get(_, key) {
      const style = preview?.();
      if (style) return Reflect.get(style[section], key);
      if (typeof key === "string" && drafts?.has(key)) return drafts.get(key);
      return Reflect.get(SETTINGS.live[section].state, key);
    },
  });
}
export const meterTableStyle = () => draftView("tableCustomization");
export const meterHeaderStyle = () => draftView("headerCustomization");
