import { listen, type UnlistenFn } from "@tauri-apps/api/event";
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
/** True while the teammate inspection shortcut is held. */
export const HUD_INSPECT_TEAMMATE_EVENT = "hud-inspect-teammate";
export const HUD_BUILD_REQUEST_EVENT = "hud-build-request";
export const LIVE_BUILD_STATE_EVENT = "live-build-state";
/** Tray "reset windows": move the HUD to the primary monitor. Sent by Rust. */
export const HUD_RESET_MONITOR_EVENT = "hud-overlay-reset-monitor";

/** Live sends just the selection. The snapshot stays in the HUD WebView. */
export type HistoryBuildTarget = {
  encounterId: number;
  uid: number;
  hideName: boolean;
};
export type HudBuildRequest = "status" | HistoryBuildTarget | null;
export type LiveBuildState =
  | { available: boolean }
  | { failed: HistoryBuildTarget };

type BuildEvents = {
  [HUD_BUILD_REQUEST_EVENT]: HudBuildRequest;
  [LIVE_BUILD_STATE_EVENT]: LiveBuildState;
};

/** Either window may start first. Announce readiness only after subscribing. */
export function listenBuildEvent<K extends keyof BuildEvents>(
  event: K,
  receive: (payload: BuildEvents[K]) => void,
  ready: () => void,
) {
  let closed = false;
  let unlisten: UnlistenFn | undefined;
  void listen<BuildEvents[K]>(event, ({ payload }) => {
    if (!closed) receive(payload);
  })
    .then((stop) => {
      if (closed) {
        stop();
        return;
      }
      unlisten = stop;
      ready();
    })
    .catch(console.error);
  return () => {
    closed = true;
    unlisten?.();
  };
}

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
