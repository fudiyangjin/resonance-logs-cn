import { expect, it, vi } from "vitest";
import { commands } from "$lib/bindings";
import {
  handleMinimapVoiceCues,
  playTimedVoiceCue,
  resetMinimapVoiceCues,
} from "./minimap-voice.svelte";

vi.mock("$lib/bindings", () => ({
  commands: { voiceEnqueueMinimapCue: vi.fn() },
}));

it("only sends cue ids, keeping frame and timed deduplication independent of language", () => {
  const active = { cueId: "active", instanceKey: "a", onceWhileActive: true };
  const timed = { cueId: "timed", instanceKey: "t" };
  handleMinimapVoiceCues([active]);
  playTimedVoiceCue(timed);
  handleMinimapVoiceCues([{ ...active, instanceKey: "b" }, timed]);
  playTimedVoiceCue(timed);
  resetMinimapVoiceCues();
  handleMinimapVoiceCues([active]);
  expect(vi.mocked(commands.voiceEnqueueMinimapCue).mock.calls).toEqual([
    ["active"],
    ["timed"],
    ["active"],
  ]);
});
