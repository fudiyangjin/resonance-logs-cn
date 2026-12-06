import { createDeadlineScheduler } from "$lib/hud-scheduler.svelte.js";
import { playTimedVoiceCue } from "./minimap-voice.svelte.js";
import type { MinimapTimedCue } from "./scene-types";

let pending: MinimapTimedCue | undefined;
let activeKey = $state<string | undefined>();

const scheduler = createDeadlineScheduler(update, {
  now: () => Date.now(),
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id),
});

function update() {
  const now = Date.now();
  if (!pending || now >= pending.endsAtMs) {
    activeKey = undefined;
    scheduler.cancel();
  } else if (now < pending.startsAtMs) {
    activeKey = undefined;
    scheduler.schedule(pending.startsAtMs);
  } else {
    if (activeKey !== pending.instanceKey) {
      activeKey = pending.instanceKey;
      playTimedVoiceCue(pending);
    }
    scheduler.schedule(pending.endsAtMs);
  }
}

export function setMinimapTimedCue(next?: MinimapTimedCue) {
  pending = next;
  update();
}

export function activeMinimapAlertKey() {
  return activeKey;
}
