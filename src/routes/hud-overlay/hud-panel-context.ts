/**
 * @file What a `HudPanel` hands down to its content.
 *
 * While a panel sized in pixels (`scaleMode="none"`, icon sizes) is being
 * resized in the layout editor, its content is drawn at the size the drag
 * would commit instead of being scaled as a whole, so the preview is exactly
 * the result: the icons change, the name and time text keep their size.
 */
import { getContext, setContext } from "svelte";

export type HudPanelContext = {
  /** The pixel size the running resize would commit; null otherwise. */
  readonly previewSize: number | null;
};

const KEY = Symbol("hud-panel");

/** `context` should expose `previewSize` as a getter so it stays reactive. */
export function setHudPanelContext(context: HudPanelContext): void {
  setContext(KEY, context);
}

/**
 * The icon size to draw with: the enclosing panel's resize preview, else
 * `getBase()`. Call during component initialisation.
 */
export function panelIconSize(getBase: () => number): {
  readonly value: number;
} {
  const panel = getContext<HudPanelContext | undefined>(KEY);
  return {
    get value() {
      return panel?.previewSize ?? getBase();
    },
  };
}
