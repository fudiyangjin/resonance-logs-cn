import { t } from "$lib/i18n/index.svelte";
import { createDefaultMinimapConfig } from "$lib/settings-store";
import {
  clearPanel,
  patchPanel,
  readPanel,
  resetLayer,
} from "$lib/hud-layout/layouts.svelte";
import { scaleSize, type HudLayoutTarget } from "../hud-overlay/layout-target";

type MinimapPanelKey = "mapPanel" | "infoPanel";

const PANEL_LABELS = {
  mapPanel: "minimap.panels.map",
  infoPanel: "minimap.panels.info",
} as const;

const defaults = createDefaultMinimapConfig();

export function minimapLayoutTargets(): HudLayoutTarget[] {
  return [minimapPanelTarget("mapPanel"), minimapPanelTarget("infoPanel")];
}

/** Width precedes scaling. The canvas redraws at its scaled width. */
export function minimapPanelTarget(
  key: MinimapPanelKey,
): HudLayoutTarget & { readonly width: number } {
  const id = `minimap:${key}`;
  const fallback = defaults[key];
  return {
    id,
    layer: "minimap",
    get label() {
      return t(PANEL_LABELS[key]);
    },
    get position() {
      return readPanel(id).position ?? { x: fallback.x, y: fallback.y };
    },
    get width() {
      return readPanel(id).width ?? fallback.width;
    },
    get size() {
      return scaleSize(readPanel(id).scale ?? fallback.scale);
    },
    move: (position) => patchPanel(id, { position }),
    resize: (scale) => patchPanel(id, { scale }),
    reset: () => clearPanel(id),
  };
}

export function resetMinimapPositions() {
  resetLayer("minimap", "position");
}

export function resetMinimapSizes() {
  resetLayer("minimap", "size");
}
