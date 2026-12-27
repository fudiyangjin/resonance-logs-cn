import { render } from "svelte/server";
import { expect, it, vi } from "vitest";
import { t } from "$lib/i18n/index.svelte";
import { VOICE } from "$lib/stores/voice-store.svelte";
import { emptyProgress } from "$lib/voice/bptimer-queue";
import GenerationProgress from "./generation-progress.svelte";

vi.mock("$lib/stores/voice-store.svelte", () => ({
  VOICE: { generationPhase: "running" },
  cancelVoiceGeneration: vi.fn(),
  pauseCloudGeneration: vi.fn(),
}));

it("counts started clips once while local successes await commit", () => {
  VOICE.cloudProgress = emptyProgress();
  VOICE.generationItems = {
    first: { status: "start", error: null },
    second: { status: "error", error: "invalid audio" },
    third: { status: "start", error: null },
  };
  const progress = (done: number) =>
    t("voice.generate.progress", { started: 3, done, failed: 1 });
  expect(render(GenerationProgress).body).toContain(progress(0));
  VOICE.generationItems["first"] = { status: "ok", error: null };
  expect(render(GenerationProgress).body).toContain(progress(1));
});
