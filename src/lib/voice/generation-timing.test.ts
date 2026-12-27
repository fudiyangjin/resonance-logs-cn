import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { VoiceGenerationProgressPayload } from "$lib/api";
import {
  ensureVoiceListeners,
  runVoiceGeneration,
} from "$lib/stores/voice-store.svelte";

const mock = vi.hoisted(() => ({
  now: 0,
  emit: vi.fn<(payload: VoiceGenerationProgressPayload) => void>(),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("$lib/api", () => ({
  onVoiceGenerationProgress(
    handler: (event: { payload: VoiceGenerationProgressPayload }) => void,
  ) {
    mock.emit.mockImplementation((payload) => handler({ payload }));
  },
}));
vi.mock("$lib/settings-store", () => ({
  SETTINGS: { voice: { state: { selectedSource: "preset" } } },
}));
vi.mock("$lib/bindings", () => ({
  commands: {
    async voiceGenerate() {
      for (const status of ["start", "error", "ok", "ok"]) {
        mock.now += 10;
        mock.emit({ kind: "item", id: "private-id", status, error: null });
      }
      return { status: "ok", data: { completed: 2, failed: 1 } };
    },
    async voiceGetStatus() {
      mock.now += 15;
      return {
        status: "ok",
        data: {
          operation: { kind: "idle" },
          catalog: { profiles: [], httpProviders: [] },
        },
      };
    },
  },
}));

beforeAll(ensureVoiceListeners);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

it.each([true, false])(
  "measures only the first successful local item and the post-refresh duration in DEV=%s",
  async (dev) => {
    vi.stubEnv("DEV", dev);
    const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
    vi.spyOn(performance, "now").mockImplementation(() => mock.now);
    const summary = await runVoiceGeneration({
      source: {
        mode: "cloneNew",
        name: "private-name",
        referenceWavPath: "private.wav",
      },
      phraseIds: ["private-phrase"],
    });
    expect(summary?.completed).toBe(2);
    await runVoiceGeneration({
      source: { mode: "http", providerId: "external" },
      phraseIds: ["private-phrase"],
    });
    expect(debug.mock.calls).toEqual(
      dev
        ? [
            ["[voice] first_item_ms", 30],
            ["[voice] after_catalog_refresh_ms", 55],
          ]
        : [],
    );
  },
);
