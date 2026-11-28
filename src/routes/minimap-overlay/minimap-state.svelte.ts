import { t } from "$lib/i18n/index.svelte";
import {
  SETTINGS,
  createDefaultMinimapConfig,
  type MinimapPanelRect,
} from "$lib/settings-store";
import { scaleSize, type HudLayoutTarget } from "../hud-overlay/layout-target";

type MinimapPanelKey = "mapPanel" | "infoPanel";

const PANEL_LABELS = {
  mapPanel: "minimap.panels.map",
  infoPanel: "minimap.panels.info",
} as const;

function patchPanel(
  key: MinimapPanelKey,
  patch: Partial<MinimapPanelRect>,
): void {
  const state = SETTINGS.minimap.state;
  state[key] = { ...state[key], ...patch };
}

/** Map and info panels; their layout is global, not per profile. */
export function minimapPanelTarget(key: MinimapPanelKey): HudLayoutTarget {
  const panel = () => SETTINGS.minimap.state[key];
  return {
    id: `minimap:${key}`,
    layer: "minimap",
    get label() {
      return t(PANEL_LABELS[key]);
    },
    get position() {
      return { x: panel().x, y: panel().y };
    },
    get size() {
      return scaleSize(panel().scale);
    },
    move: (position) => patchPanel(key, position),
    resize: (scale) => patchPanel(key, { scale }),
    reset: () => {
      const defaults = createDefaultMinimapConfig()[key];
      patchPanel(key, { x: defaults.x, y: defaults.y, scale: defaults.scale });
    },
  };
}

export function resetMinimapPositions() {
  const defaults = createDefaultMinimapConfig();
  for (const key of ["mapPanel", "infoPanel"] as const) {
    patchPanel(key, { x: defaults[key].x, y: defaults[key].y });
  }
}

export function resetMinimapSizes() {
  const defaults = createDefaultMinimapConfig();
  for (const key of ["mapPanel", "infoPanel"] as const) {
    patchPanel(key, { width: defaults[key].width, scale: defaults[key].scale });
  }
}
