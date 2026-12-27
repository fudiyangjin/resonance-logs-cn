import { afterEach, expect, it, vi } from "vitest";
import type { VoiceGenerateRequestDto } from "$lib/bindings";
import { SETTINGS } from "$lib/settings-store";
import { t } from "$lib/i18n/index.svelte";
import { mergeVoicePhrase, VOICE } from "$lib/stores/voice-store.svelte";
import { previewCandidate } from "./preview.svelte";
import { generateTargets } from "./voice-actions.svelte";

const mocks = vi.hoisted(() => ({
  message: vi.fn<() => Promise<string>>(),
  open: vi.fn<() => Promise<string | null>>(),
  run: vi.fn(async (request: VoiceGenerateRequestDto) => ({
    completed: request.phraseIds.length,
    failed: 0,
  })),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  message: mocks.message,
  open: mocks.open,
}));
vi.mock("$lib/settings-store", async (load) => ({
  ...(await load<typeof import("$lib/settings-store")>()),
  SETTINGS: {
    voice: {
      state: {
        defaultLanguage: "zhCn",
        selectedSource: "preset",
        selectedProfileId: null,
        generationBackend: "cpu",
      },
    },
  },
}));
vi.mock("$lib/stores/voice-store.svelte", async (load) => {
  const store = await load<typeof import("$lib/stores/voice-store.svelte")>();
  Object.assign(store.VOICE, {
    status: {
      model: { kind: "ready" },
      selectedModel: "base17b",
      catalog: {
        installedModelSha256: "large",
        profiles: [
          {
            id: "clone",
            name: "A",
            modelSha256: "small",
            cachedModelSha256: [],
            refAudioRetained: false,
            preset: null,
          },
        ],
        httpProviders: [],
        phrases: [
          {
            id: "library",
            name: "Library",
            language: "jaJp",
            activeAssetId: "old",
          },
          {
            id: "alert",
            name: "auto:voice:alert:matchReady",
            language: "jaJp",
          },
        ],
        assets: [
          {
            id: "old",
            phraseId: "library",
            source: { kind: "legacySynthesized" },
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

afterEach(() => {
  vi.clearAllMocks();
  Object.assign(SETTINGS.voice.state, {
    generationBackend: "cpu",
    selectedSource: "preset",
    selectedProfileId: null,
    selectedHttpProviderId: null,
  });
  if (VOICE.status) VOICE.status.catalog.installedModelSha256 = "large";
});

const cloneTargets = ["a", "b"].map((name) => ({
  binding: { source: "auto" as const },
  phrases: [{ name, text: name, language: "enUs" as const }],
}));

it("pins the selected model and backend before materializing the first phrase", async () => {
  const pending = generateTargets(cloneTargets);
  SETTINGS.voice.state.generationBackend = "vulkan";
  VOICE.status!.catalog.installedModelSha256 = "small";
  await pending;
  expect(mocks.run).toHaveBeenCalledWith(
    expect.objectContaining({
      backendPreference: "cpu",
      expectedModelSha256: "large",
    }),
  );
});

it.each([true, false])(
  "prompts once for a clone across the batch, keepReference=%s",
  async (keepReference) => {
    SETTINGS.voice.state.selectedSource = "clone";
    SETTINGS.voice.state.selectedProfileId = "clone";
    mocks.message.mockResolvedValueOnce(
      t(keepReference ? "voice.cloneRefresh.keep" : "voice.cloneRefresh.once"),
    );
    mocks.open.mockResolvedValueOnce("speaker.wav");
    const result = await generateTargets(cloneTargets);
    expect(result.completed).toBe(2);
    expect(mocks.message).toHaveBeenCalledOnce();
    expect(mocks.open).toHaveBeenCalledOnce();
    expect(mocks.run).toHaveBeenCalledExactlyOnceWith({
      source: {
        mode: "cloneRefresh",
        profileId: "clone",
        referenceWavPath: "speaker.wav",
        keepReference,
      },
      phraseIds: ["a", "b"],
      expectedModelSha256: "large",
      backendPreference: "cpu",
    });
  },
);

it("skips only the affected voice when its reference is cancelled", async () => {
  SETTINGS.voice.state.selectedSource = "clone";
  SETTINGS.voice.state.selectedProfileId = "clone";
  mocks.message.mockResolvedValueOnce("Cancel");
  const result = await generateTargets([
    ...cloneTargets,
    {
      binding: {
        source: "auto",
        generationSource: { mode: "preset", locale: "en-US" },
      },
      phrases: [{ name: "pinned", text: "Ready", language: "enUs" }],
    },
  ]);
  expect(result).toEqual({ completed: 1, failed: 0, skipped: 2, error: null });
  expect(mocks.open).not.toHaveBeenCalled();
  expect(mocks.run).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ phraseIds: ["pinned"] }),
  );
});

it("skips the whole clone group on file picker cancellation", async () => {
  SETTINGS.voice.state.selectedSource = "clone";
  SETTINGS.voice.state.selectedProfileId = "clone";
  mocks.message.mockResolvedValueOnce(t("voice.cloneRefresh.once"));
  mocks.open.mockResolvedValueOnce(null);
  expect(await generateTargets(cloneTargets)).toEqual({
    completed: 0,
    failed: 0,
    skipped: 2,
    error: null,
  });
  expect(mocks.message).toHaveBeenCalledOnce();
  expect(mocks.open).toHaveBeenCalledOnce();
  expect(mocks.run).not.toHaveBeenCalled();
});

it("blocks local generation without a verified fingerprint and still runs HTTP", async () => {
  VOICE.status!.catalog.installedModelSha256 = null;
  SETTINGS.voice.state.selectedSource = "http";
  SETTINGS.voice.state.selectedHttpProviderId = "external";
  const result = await generateTargets([
    ...cloneTargets,
    {
      binding: {
        source: "auto",
        generationSource: { mode: "preset", locale: "en-US" },
      },
      phrases: [{ name: "pinned", text: "Ready", language: "enUs" }],
    },
  ]);
  expect(result).toEqual({
    completed: 2,
    failed: 0,
    skipped: 1,
    error: t("voice.model.missingIdentity"),
  });
  expect(mocks.run).toHaveBeenCalledExactlyOnceWith({
    source: { mode: "http", providerId: "external" },
    phraseIds: ["a", "b"],
    backendPreference: "cpu",
  });
});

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

it("regenerates legacy library audio with base, tier and countdown phrases, respecting pins", async () => {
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
