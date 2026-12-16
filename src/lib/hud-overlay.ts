import type { HudDomainVisibility } from "$lib/hud-domain";

export {
  HUD_DOMAINS,
  isHudDomain,
  shouldShowHudWindow,
  type HudDomain,
  type HudDomainVisibility,
} from "$lib/hud-domain";

export const HUD_OVERLAY_LABEL = "hud-overlay";
export const HUD_STATE_SYNC_EVENT = "hud-overlay-state-sync";
export const HUD_DISPLAY_CHANGED_EVENT = "hud-display-changed";
export const HUD_READY_EVENT = "hud-overlay-ready";
export const HUD_EDIT_REQUEST_EVENT = "hud-overlay-edit-request";
/** Tray "reset windows": move the HUD to the primary monitor. Sent by Rust. */
export const HUD_RESET_MONITOR_EVENT = "hud-overlay-reset-monitor";

export type HudStateSyncEvent = {
  visibility: HudDomainVisibility;
  /** Explicit shortcut intent. Ordinary layer changes leave minimized windows alone. */
  minimized?: boolean;
  /** Only sent on startup and explicit edit toggles. */
  editing?: boolean;
};

export type HudEditRequestEvent = {
  editing: boolean;
};
