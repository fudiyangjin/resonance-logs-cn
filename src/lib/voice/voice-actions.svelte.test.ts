import { expect, it, vi } from "vitest";
import type { VoiceGenerateRequestDto } from "$lib/bindings";
import { mergeVoicePhrase, VOICE } from "$lib/stores/voice-store.svelte";
import { previewCandidate } from "./preview.svelte";
import { generateTargets } from "./voice-actions.svelte";

const mocks = vi.hoisted(() => ({
  run: vi.fn(async (request: VoiceGenerateRequestDto) => ({
    completed: request.phraseIds.length,
    failed: 0,
  })),
}));
vi.mock("$lib/settings-store", async (load) => ({
  ...(await load<typeof import("$lib/settings-store")>()),
  SETTINGS: {
    voice: {
      state: {
        defaultLanguage: "zhCn",
        selectedSource: "preset",
      },
    },
  },
}));
vi.mock("$lib/stores/voice-store.svelte", async (load) => {
  const store = await load<typeof import("$lib/stores/voice-store.svelte")>();
  Object.assign(store.VOICE, {
    status: {
      model: { kind: "ready" },
      fineTunedVoice: { kind: "notConfigured" },
      catalog: {
        httpProviders: [],
        phrases: [
          { id: "library", name: "Library", language: "jaJp" },
          {
            id: "alert",
            name: "auto:voice:alert:matchReady",
            language: "jaJp",
          },
        ],
      },
    },
  });
  return { ...store, runVoiceGeneration: mocks.run };
});
vi.mock("./sync.svelte", () => ({
  upsertManagedPhrase: async (name: string) => name,
  currentPhraseIndex: () => ({
    tier1: { phraseId: "p1", text: "1階", language: "jaJp", hasAudio: true },
    tier2: { phraseId: "p2", text: "2階", language: "jaJp", hasAudio: true },
    tier3: { phraseId: "p3", text: "3階", language: "zhCn", hasAudio: true },
    tier4: { phraseId: "p4", text: "旧名称", language: "jaJp", hasAudio: true },
    tier5: { phraseId: "p5", text: "5階", language: "jaJp", hasAudio: false },
  }),
}));

it("previews the highest available tier matching text and language", () => {
  const phrases = [1, 2, 3, 4, 5].map((tier) => ({
    name: `tier${tier}`,
    text: `${tier}階`,
    language: "jaJp" as const,
  }));
  expect(previewCandidate(phrases)?.phraseId).toBe("p2");
  expect(previewCandidate(phrases.slice(2))).toBeUndefined();
});

it("keeps the last confirmed alert ahead of old same-name recordings until refresh", () => {
  const phrase = {
    id: "new",
    name: "auto:voice:alert:readyCheck",
    text: "確認",
    language: "jaJp" as const,
    updatedAtMs: 1,
    activeAssetId: null,
  };
  mergeVoicePhrase(phrase);
  mergeVoicePhrase({ ...phrase, id: "old", language: "zhCn", text: "确认" });
  mergeVoicePhrase(phrase);
  expect(
    VOICE.status?.catalog.phrases
      .filter((item) => item.name === phrase.name)
      .map((item) => item.id),
  ).toEqual(["old", "new"]);
});

it("groups base, tier, countdown and library phrases by resolved preset, respecting pins", async () => {
  const result = await generateTargets([
    {
      binding: { source: "auto" },
      phrases: [{ name: "zh", text: "开始", language: "zhCn" }],
    },
    {
      binding: { source: "auto", language: "jaJp" },
      phrases: [{ name: "ja", text: "開始", language: "jaJp" }],
    },
    {
      binding: { source: "custom", text: "いち" },
      phrases: [{ name: "digit", text: "いち", language: "jaJp" }],
    },
    { binding: { source: "phrase", phraseId: "library" }, phrases: [] },
    { binding: { source: "phrase", phraseId: "alert" }, phrases: [] },
    {
      binding: {
        source: "custom",
        text: "One",
        generationSource: { mode: "preset", locale: "ja-JP" },
      },
      phrases: [{ name: "pinned", text: "One", language: "enUs" }],
    },
  ]);
  expect(result).toEqual({ completed: 5, failed: 0, skipped: 0, error: null });
  expect(
    mocks.run.mock.calls.map(([{ source, phraseIds }]) => ({
      source,
      phraseIds,
    })),
  ).toEqual([
    { source: { mode: "preset", locale: "zh-CN" }, phraseIds: ["zh"] },
    {
      source: { mode: "preset", locale: "ja-JP" },
      phraseIds: ["ja", "digit", "library", "pinned"],
    },
  ]);
});
