/**
 * @file Frontend-driven voice announcements for minimap scene mechanics.
 *
 * Judgment for *when* a mechanic should announce lives entirely in each
 * scene's `resolveVoiceCues` (entity presence, skill-cast matching, etc. -
 * whatever that scene's mechanic logic already tracks). This module only
 * deduplicates repeated instances and sends the cue id. The main window
 * supplies current bindings in the runtime snapshot, so the HUD never
 * reinterprets a language selection or looks up an old phrase.
 * Driven from pulled minimap frames in `minimap-events.svelte.ts`.
 */
import { commands } from "$lib/bindings";
import type { MinimapVoiceCueFire } from "./scene-types";
import { MinimapVoiceCueDeduper } from "./minimap-voice-dedupe";

const cueDeduper = new MinimapVoiceCueDeduper();

/** Clears all dedup state. Call on scene change (a `cueId` from a
 * previous scene should never suppress the same id re-registered by a new
 * one) and when the minimap snapshot is lost. */
export function resetMinimapVoiceCues(): void {
  cueDeduper.reset();
}

export function shouldFireMinimapVoiceCue(
  cueId: string,
  instanceKey: string,
): boolean {
  return cueDeduper.shouldFire(cueId, instanceKey);
}

/**
 * Fires (enqueues playback for) every cue instance that hasn't already been
 * seen. Safe to call every pulled minimap frame with a scene's
 * `resolveVoiceCues` output.
 */
export function handleMinimapVoiceCues(fires: MinimapVoiceCueFire[]): void {
  for (const fire of cueDeduper.filterFrame(fires)) {
    void commands.voiceEnqueueMinimapCue(fire.cueId);
  }
}

// A deadline can fire between frames. Keep the current frame's active cues intact.
export function playTimedVoiceCue(cue: MinimapVoiceCueFire): void {
  if (cueDeduper.shouldFire(cue.cueId, cue.instanceKey))
    void commands.voiceEnqueueMinimapCue(cue.cueId);
}
