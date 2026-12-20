import { emitTo } from "@tauri-apps/api/event";
import {
  HUD_BUILD_REQUEST_EVENT,
  HUD_OVERLAY_LABEL,
  LIVE_BUILD_STATE_EVENT,
  listenBuildEvent,
  type HistoryBuildTarget,
  type HudBuildRequest,
} from "$lib/hud-overlay";

function request(payload: HudBuildRequest) {
  return emitTo(HUD_OVERLAY_LABEL, HUD_BUILD_REQUEST_EVENT, payload);
}

class LiveBuild {
  available = $state(false);
  selected = $state.raw<HistoryBuildTarget | null>(null);

  connect(onFailure: () => void) {
    const stop = listenBuildEvent(
      LIVE_BUILD_STATE_EVENT,
      (payload) => {
        if ("available" in payload) {
          this.available = payload.available;
          if (!this.available) this.selected = null;
        } else if (this.#matches(payload.failed)) {
          this.selected = null;
          onFailure();
        }
      },
      () => void request("status").catch(console.error),
    );
    return () => {
      stop();
      this.close();
      this.available = false;
    };
  }

  #matches(target: HistoryBuildTarget) {
    return (
      this.selected?.encounterId === target.encounterId &&
      this.selected.uid === target.uid
    );
  }

  toggle(target: HistoryBuildTarget) {
    if (!this.available) return;
    if (this.#matches(target)) return this.close();
    this.selected = target;
    void request(target).catch((error) => {
      if (this.selected === target) this.selected = null;
      console.error("[live] failed to select a build", error);
    });
  }

  close() {
    if (!this.selected) return;
    this.selected = null;
    void request(null).catch(console.error);
  }
}

export const liveBuild = new LiveBuild();
