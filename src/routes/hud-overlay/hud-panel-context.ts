/**
 * @file What a `HudPanel` hands down to its content.
 *
 * Pixel-sized panels draw their icons at the saved or previewed size.
 * Both grid geometry and individual cells use the same reactive getter.
 */
import { createContext } from "svelte";

export type HudPanelContext = {
  readonly iconSize: number;
};

export const [hudPanelContext, setHudPanelContext] =
  createContext<HudPanelContext>();
