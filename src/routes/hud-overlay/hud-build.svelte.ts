import { emitTo } from "@tauri-apps/api/event";
import { commands, type PlayerBuildSnapshot } from "$lib/bindings";
import {
  HUD_BUILD_REQUEST_EVENT,
  LIVE_BUILD_STATE_EVENT,
  listenBuildEvent,
  type HistoryBuildTarget,
  type LiveBuildState,
} from "$lib/hud-overlay";

function report(payload: LiveBuildState) {
  void emitTo("live", LIVE_BUILD_STATE_EVENT, payload).catch(console.error);
}

class HudBuild {
  target = $state.raw<HistoryBuildTarget | null>(null);
  snapshot = $state.raw<PlayerBuildSnapshot | null>(null);
  #available = false;
  #listening = false;

  connect() {
    const stop = listenBuildEvent(
      HUD_BUILD_REQUEST_EVENT,
      (payload) => {
        if (payload === "status" || !this.#available) {
          report({ available: this.#available });
        } else {
          void this.#select(payload);
        }
      },
      () => {
        this.#listening = true;
        report({ available: this.#available });
      },
    );
    return () => {
      stop();
      this.setAvailable(false);
      this.#listening = false;
    };
  }

  setAvailable(available: boolean) {
    if (this.#available === available) return;
    this.#available = available;
    if (!available) void this.#select(null);
    if (this.#listening) report({ available });
  }

  async #select(target: HistoryBuildTarget | null) {
    this.target = target;
    this.snapshot = null;
    if (!target) return;

    // Each Tauri message is a fresh object, including a second selection of A
    // after A → B → A. A late response can only update its own selection.
    try {
      const result = await commands.getEncounterPlayerBuild(
        target.encounterId,
        target.uid,
      );
      if (this.target !== target) return;
      if (result.status === "ok" && result.data) {
        this.snapshot = result.data.snapshot;
        return;
      }
    } catch (error) {
      if (this.target !== target) return;
      console.error("[hud-overlay] failed to load a build", error);
    }
    this.target = null;
    report({ failed: target });
  }
}

export const hudBuild = new HudBuild();
