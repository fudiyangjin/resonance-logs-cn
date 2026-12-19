import { describe, expect, it } from "vitest";
import type {
  FineTunedVoiceMeta,
  VoiceAssetMeta,
  VoiceCatalog,
  VoiceProfileMeta,
} from "$lib/bindings";
import {
  assetVoice,
  createVoiceLookup,
  entryVoiceState,
  expectedVoice,
  sameVoice,
  selectableVoices,
  selectedVoice,
  selectionFor,
  voiceMismatch,
  type VoiceIdentity,
} from "./voice-identity";

function profile(id: string, preset?: "zh-CN" | "ja-JP"): VoiceProfileMeta {
  return {
    id,
    name: `name-${id}`,
    createdAtMs: 0,
    modelVersion: "m",
    embeddingDim: 1024,
    modelSha256: "sha",
    refAudioSha256: "ref",
    refAudioRetained: false,
    preset: preset ? { locale: preset, revision: 0 } : null,
  };
}

function asset(
  id: string,
  phraseId: string,
  source: VoiceAssetMeta["source"],
): VoiceAssetMeta {
  return {
    id,
    phraseId,
    source,
    modelVersion: "m",
    paramsFingerprint: "f",
    createdAtMs: 0,
    durationSec: 1,
    sampleRate: 24000,
    stale: false,
  };
}

const fineTuned = {
  displayName: "Tina FT",
  modelSha256: "ft-sha",
  speakerName: "tina",
} as FineTunedVoiceMeta;

const catalog = {
  schemaVersion: 3,
  profiles: [profile("p_user"), profile("p_zh", "zh-CN")],
  phrases: [
    {
      id: "a",
      name: "a",
      text: "a",
      language: "zhCn",
      activeAssetId: "x1",
      updatedAtMs: 0,
    },
    {
      id: "b",
      name: "b",
      text: "b",
      language: "zhCn",
      activeAssetId: "x2",
      updatedAtMs: 0,
    },
    {
      id: "c",
      name: "c",
      text: "c",
      language: "zhCn",
      activeAssetId: null,
      updatedAtMs: 0,
    },
  ],
  assets: [
    asset("x1", "a", { kind: "cloneProfile", profileId: "p_zh" }),
    asset("x2", "b", { kind: "cloneProfile", profileId: "p_user" }),
  ],
  installedModelVersion: "m",
  installedModelSha256: "sha",
  fineTunedVoice: fineTuned,
  httpProviders: [
    { id: "h1", name: "Fish", request: { method: "post", url: "https://x" } },
  ],
} as unknown as VoiceCatalog;

const profiles = new Map(catalog.profiles.map((p) => [p.id, p]));
const zhPreset: VoiceIdentity = { kind: "preset", locale: "zh-CN" };

describe("assetVoice", () => {
  it("names the voice each kind of clip came from", () => {
    expect(
      assetVoice(
        asset("1", "a", { kind: "cloneProfile", profileId: "p_zh" }),
        profiles,
      ),
    ).toEqual(zhPreset);
    expect(
      assetVoice(
        asset("1", "a", { kind: "cloneProfile", profileId: "p_user" }),
        profiles,
      ),
    ).toEqual({ kind: "clone", profileId: "p_user" });
    // A deleted profile is still a clone voice (labelled as removed).
    expect(
      assetVoice(
        asset("1", "a", { kind: "cloneProfile", profileId: "gone" }),
        profiles,
      ),
    ).toEqual({ kind: "clone", profileId: "gone" });
    expect(
      assetVoice(
        asset("1", "a", {
          kind: "fineTuned",
          modelSha256: "ft-sha",
          speakerName: "tina",
          speakerTokenId: 3,
        }),
        profiles,
      ),
    ).toEqual({ kind: "fineTuned", modelSha256: "ft-sha" });
    expect(
      assetVoice(
        asset("1", "a", {
          kind: "http",
          providerId: "h1",
          configFingerprint: "c",
        }),
        profiles,
      ),
    ).toEqual({ kind: "http", providerId: "h1" });
    expect(
      assetVoice(
        asset("1", "a", {
          kind: "bundledPrompt",
          key: "k",
          locale: "zh-CN",
          revision: 0,
        }),
        profiles,
      ),
    ).toEqual({ kind: "bundled" });
    expect(
      assetVoice(
        asset("1", "a", {
          kind: "imported",
          sha256: "s",
          originalFileName: "f.wav",
        }),
        profiles,
      ),
    ).toEqual({ kind: "imported" });
  });
});

describe("selectedVoice / selectionFor", () => {
  const context = { locale: "ja-JP" as const, hasCloneDraft: false, fineTuned };
  const selection = {
    selectedSource: "preset" as const,
    selectedProfileId: "p_user",
    selectedHttpProviderId: "h1",
  };

  it("reads the existing voice settings", () => {
    expect(selectedVoice(selection, context)).toEqual({
      kind: "preset",
      locale: "ja-JP",
    });
    expect(
      selectedVoice({ ...selection, selectedSource: "clone" }, context),
    ).toEqual({
      kind: "clone",
      profileId: "p_user",
    });
    expect(
      selectedVoice({ ...selection, selectedSource: "http" }, context),
    ).toEqual({
      kind: "http",
      providerId: "h1",
    });
    expect(
      selectedVoice({ ...selection, selectedSource: "fineTuned" }, context),
    ).toEqual({ kind: "fineTuned", modelSha256: "ft-sha" });
  });

  it("speaks a clone draft, and falls back to the preset when the voice is gone", () => {
    const clone = {
      ...selection,
      selectedSource: "clone" as const,
      selectedProfileId: null,
    };
    expect(selectedVoice(clone, { ...context, hasCloneDraft: true })).toEqual({
      kind: "cloneDraft",
    });
    expect(selectedVoice(clone, context)).toEqual({
      kind: "preset",
      locale: "ja-JP",
    });
    expect(
      selectedVoice(
        { ...selection, selectedSource: "http", selectedHttpProviderId: null },
        context,
      ),
    ).toEqual({ kind: "preset", locale: "ja-JP" });
    expect(
      selectedVoice(
        { ...selection, selectedSource: "fineTuned" },
        { ...context, fineTuned: null },
      ),
    ).toEqual({ kind: "preset", locale: "ja-JP" });
  });

  it("writes only the existing fields, and round-trips every voice", () => {
    for (const voice of [
      zhPreset,
      { kind: "clone", profileId: "p_user" },
      { kind: "http", providerId: "h1" },
      { kind: "fineTuned", modelSha256: "ft-sha" },
    ] as VoiceIdentity[]) {
      const written = { ...selection, ...selectionFor(voice) };
      const read = selectedVoice(written, { ...context, locale: "zh-CN" });
      expect(sameVoice(read, voice)).toBe(true);
    }
    expect(selectionFor({ kind: "cloneDraft" })).toEqual({
      selectedSource: "clone",
      selectedProfileId: null,
    });
  });
});

describe("expectedVoice / voiceMismatch", () => {
  it("chooses a matching preset only when following the automatic local voice", () => {
    const japanese = { kind: "preset", locale: "ja-JP" };
    expect(expectedVoice({ source: "auto" }, zhPreset, "jaJp")).toEqual(
      japanese,
    );
    expect(
      expectedVoice(
        { source: "custom", text: "合図", language: "jaJp" },
        zhPreset,
      ),
    ).toEqual(japanese);
    expect(
      expectedVoice(
        {
          source: "auto",
          generationSource: { mode: "preset", locale: "zh-CN" },
        },
        zhPreset,
        "jaJp",
      ),
    ).toEqual(zhPreset);
    const voices: VoiceIdentity[] = [
      { kind: "clone", profileId: "p" },
      { kind: "cloneDraft" },
      { kind: "fineTuned", modelSha256: "m" },
      { kind: "http", providerId: "h" },
    ];
    for (const voice of voices)
      expect(expectedVoice({ source: "auto" }, voice, "jaJp")).toEqual(voice);
  });

  it("uses a binding's pinned voice, else the default", () => {
    const defaultVoice: VoiceIdentity = { kind: "clone", profileId: "p_user" };
    expect(expectedVoice({ source: "auto" }, defaultVoice)).toBe(defaultVoice);
    expect(
      expectedVoice(
        {
          source: "custom",
          text: "t",
          generationSource: { mode: "preset", locale: "ja-JP" },
        },
        defaultVoice,
      ),
    ).toEqual({ kind: "preset", locale: "ja-JP" });
    expect(
      expectedVoice(
        {
          source: "auto",
          generationSource: { mode: "http", providerId: "h1" },
        },
        defaultVoice,
      ),
    ).toEqual({ kind: "http", providerId: "h1" });
    expect(
      expectedVoice({ source: "phrase", phraseId: "a" }, defaultVoice),
    ).toBeNull();
  });

  it("never flags recordings or audio without an expected voice", () => {
    expect(voiceMismatch(zhPreset, { kind: "clone", profileId: "p" })).toBe(
      true,
    );
    expect(voiceMismatch(zhPreset, zhPreset)).toBe(false);
    expect(voiceMismatch({ kind: "bundled" }, zhPreset)).toBe(false);
    expect(voiceMismatch({ kind: "imported" }, zhPreset)).toBe(false);
    expect(voiceMismatch(zhPreset, null)).toBe(false);
  });
});

describe("entryVoiceState", () => {
  it("keeps the library language visible but hides audio synthesized in another language", () => {
    const edited = createVoiceLookup(
      {
        ...catalog,
        assets: catalog.assets.map((item) => ({
          ...item,
          synthesisLanguage: "jaJp",
        })),
      },
      { cloneDraft: null, translate: (key) => key },
    );
    expect(edited.phrase("a")?.language).toBe("zhCn");
    expect(edited.activeVoiceOf("a")).toBeNull();
  });

  const lookup = createVoiceLookup(catalog, {
    cloneDraft: null,
    translate: (key, params) => `${key}:${JSON.stringify(params ?? {})}`,
  });

  it("counts audio and names its voice", () => {
    expect(
      entryVoiceState({
        phraseIds: ["a"],
        expectedCount: 1,
        bundledFallback: false,
        expected: zhPreset,
        activeVoiceOf: lookup.activeVoiceOf,
      }),
    ).toEqual({ done: 1, total: 1, voice: zhPreset, mismatched: false });
  });

  it("reports mixed voices, missing phrases and a mismatch", () => {
    expect(
      entryVoiceState({
        phraseIds: ["a", "b", "c"],
        expectedCount: 7,
        bundledFallback: false,
        expected: zhPreset,
        activeVoiceOf: lookup.activeVoiceOf,
      }),
    ).toEqual({ done: 2, total: 7, voice: "mixed", mismatched: true });
  });

  it("waits for the matching alert recording before marking a bundled line ready", () => {
    const alert = (phraseIds: string[]) =>
      entryVoiceState({
        phraseIds,
        expectedCount: 1,
        bundledFallback: true,
        expected: zhPreset,
        activeVoiceOf: (id) => (id === "matching" ? { kind: "bundled" } : null),
      });
    expect(alert([]).done).toBe(0);
    expect(alert(["pending"]).done).toBe(0);
    expect(alert(["matching"])).toEqual({
      done: 1,
      total: 1,
      voice: { kind: "bundled" },
      mismatched: false,
    });
  });
});

describe("createVoiceLookup.label", () => {
  const lookup = createVoiceLookup(catalog, {
    cloneDraft: {
      name: "Draft",
      referenceWavPath: "r.wav",
      keepReference: false,
    },
    translate: (key, params) =>
      `${key}:${Object.values(params ?? {}).join(",")}`,
  });

  it("labels each voice, and voices that are gone as removed", () => {
    expect(lookup.label(zhPreset)).toBe("voice.voices.label.preset:简体中文");
    expect(lookup.label({ kind: "clone", profileId: "p_user" })).toBe(
      "voice.voices.label.clone:name-p_user",
    );
    expect(lookup.label({ kind: "cloneDraft" })).toBe(
      "voice.voices.label.clone:Draft",
    );
    expect(lookup.label({ kind: "fineTuned", modelSha256: "ft-sha" })).toBe(
      "voice.voices.label.fineTuned:Tina FT",
    );
    expect(lookup.label({ kind: "http", providerId: "h1" })).toBe(
      "voice.voices.label.http:Fish",
    );
    expect(lookup.label({ kind: "clone", profileId: "gone" })).toBe(
      "voice.voices.label.removed:",
    );
    expect(lookup.label({ kind: "fineTuned", modelSha256: "old" })).toBe(
      "voice.voices.label.removed:",
    );
  });
});

describe("selectableVoices", () => {
  it("lists the preset, own clones (not the preset's), a draft, fine-tuned and HTTP", () => {
    const options = selectableVoices({
      catalog,
      fineTuned: { kind: "missing", voice: fineTuned },
      cloneDraft: {
        name: "Draft",
        referenceWavPath: "r.wav",
        keepReference: false,
      },
      locale: "zh-CN",
    });
    expect(options.map((option) => option.key)).toEqual([
      "preset",
      "clone:p_user",
      "cloneDraft",
      "fineTuned",
      "http:h1",
    ]);
    expect(
      selectableVoices({
        catalog,
        fineTuned: { kind: "notConfigured" },
        cloneDraft: null,
        locale: "zh-CN",
      }).map((option) => option.key),
    ).toEqual(["preset", "clone:p_user", "http:h1"]);
  });
});
