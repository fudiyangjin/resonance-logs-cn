import { describe, expect, it } from "vitest";
import { APP_LOCALES } from "$lib/i18n/locales";
import {
  decodeBindingSource,
  encodeBindingSource,
  groupBySource,
  needsCloneReference,
  presetSourceForLocale,
  resolveBindingGenerationSource,
  resolveSavedGenerationSource,
  switchPhraseSource,
  type BindingSourceContext,
  type SavedSourceContext,
} from "./generation-source";

const base: SavedSourceContext = {
  selectedSource: "preset",
  selectedProfileId: null,
  selectedHttpProviderId: null,
  modelReady: true,
  locale: "zh-CN",
};

it("requests an extra reference only for a clone missing the selected model's embedding", () => {
  const legacy = {
    modelSha256: "small",
    refAudioRetained: false,
    preset: null,
  };
  const clone = { ...legacy, cachedModelSha256: ["small", "large"] };
  expect(needsCloneReference(clone, "small")).toBe(false);
  expect(needsCloneReference(clone, "large")).toBe(false);
  expect(needsCloneReference(clone, "other")).toBe(true);
  expect(
    needsCloneReference({ ...clone, cachedModelSha256: [] }, "small"),
  ).toBe(true);
  expect(needsCloneReference(legacy, "small")).toBe(false);
  expect(
    needsCloneReference({ ...clone, cachedModelSha256: null }, "other"),
  ).toBe(true);
  expect(needsCloneReference(clone, null)).toBe(false);
  expect(
    needsCloneReference({ ...clone, refAudioRetained: true }, "other"),
  ).toBe(false);
  expect(
    needsCloneReference(
      { ...clone, preset: { locale: "zh-CN", revision: 1 } },
      "other",
    ),
  ).toBe(false);
});

describe("presetSourceForLocale", () => {
  it("maps every supported UI locale to a preset source carrying that locale", () => {
    for (const locale of APP_LOCALES) {
      expect(presetSourceForLocale(locale)).toEqual({
        mode: "preset",
        locale,
      });
    }
  });
});

describe("resolveSavedGenerationSource", () => {
  it("resolves each saved source once its prerequisite is met", () => {
    expect(resolveSavedGenerationSource(base)).toEqual({
      mode: "preset",
      locale: "zh-CN",
    });
    expect(
      resolveSavedGenerationSource({
        ...base,
        selectedSource: "clone",
        selectedProfileId: "profile_1",
      }),
    ).toEqual({ mode: "cloneExisting", profileId: "profile_1" });
    expect(
      resolveSavedGenerationSource({
        ...base,
        selectedSource: "http",
        selectedHttpProviderId: "http_1",
      }),
    ).toEqual({ mode: "http", providerId: "http_1" });
  });

  it("is null while nothing is picked", () => {
    for (const selectedSource of ["clone", "http"] as const) {
      expect(
        resolveSavedGenerationSource({ ...base, selectedSource }),
      ).toBeNull();
    }
  });

  it("generates a clone draft until its profile is selected", () => {
    const cloneDraft = {
      name: "Tina",
      referenceWavPath: "C:/ref.wav",
      keepReference: true,
    };
    expect(
      resolveSavedGenerationSource({
        ...base,
        selectedSource: "clone",
        cloneDraft,
      }),
    ).toEqual({
      mode: "cloneNew",
      name: "Tina",
      referenceWavPath: "C:/ref.wav",
      keepReference: true,
    });
    expect(
      resolveSavedGenerationSource({
        ...base,
        selectedSource: "clone",
        selectedProfileId: "profile_1",
        cloneDraft,
      }),
    ).toEqual({ mode: "cloneExisting", profileId: "profile_1" });
    expect(resolveSavedGenerationSource({ ...base, cloneDraft })).toEqual({
      mode: "preset",
      locale: "zh-CN",
    });
  });

  it("only local sources require the installed model", () => {
    const noModel = { ...base, modelReady: false };
    expect(resolveSavedGenerationSource(noModel)).toBeNull();
    expect(
      resolveSavedGenerationSource({
        ...noModel,
        selectedSource: "http",
        selectedHttpProviderId: "http_1",
      }),
    ).toEqual({ mode: "http", providerId: "http_1" });
  });
});

describe("groupBySource", () => {
  it("sends one request per voice, each phrase once, whatever the field order", () => {
    const zh = { mode: "preset" as const, locale: "zh-CN" as const };
    // Settings read back from disk are key-sorted.
    const zhSorted = JSON.parse(
      '{"locale":"zh-CN","mode":"preset"}',
    ) as typeof zh;
    const http = { mode: "http" as const, providerId: "http_1" };
    expect(
      groupBySource([
        { source: zh, phraseIds: ["a", "b"] },
        { source: http, phraseIds: ["c"] },
        { source: zhSorted, phraseIds: ["b", "d"] },
        { source: http, phraseIds: [] },
        {
          source: { mode: "cloneExisting", profileId: "unused" },
          phraseIds: [],
        },
      ]),
    ).toEqual([
      { source: zh, phraseIds: ["a", "b", "d"] },
      { source: http, phraseIds: ["c"] },
    ]);
  });
});

describe("binding source select values", () => {
  it("keeps language and voice independent of text mode, except for recordings and references", () => {
    const line = {
      source: "auto",
      language: "jaJp",
      generationSource: { mode: "preset", locale: "zh-CN" },
    } as const;
    const custom = switchPhraseSource(line, "custom", "first");
    expect(custom).toEqual({ ...line, source: "custom", text: "" });
    expect(switchPhraseSource(custom, "auto", "first")).toEqual(line);
    expect(switchPhraseSource(custom, "auto", "first", true)).toEqual({
      source: "auto",
      language: "jaJp",
    });
    const reference = switchPhraseSource(custom, "phrase", "first");
    expect(reference).toEqual({ source: "phrase", phraseId: "first" });
    expect(switchPhraseSource(reference, "auto", "first")).toEqual({
      source: "auto",
    });
  });

  it("round-trips every source and rejects malformed values", () => {
    for (const source of [
      undefined,
      ...APP_LOCALES.map((locale) => ({ mode: "preset" as const, locale })),
      { mode: "http" as const, providerId: "http_1" },
    ]) {
      expect(decodeBindingSource(encodeBindingSource(source))).toEqual(source);
    }
    expect(decodeBindingSource("preset:fr-FR")).toBeUndefined();
    expect(decodeBindingSource("http:")).toBeUndefined();
  });
});

describe("resolveBindingGenerationSource", () => {
  const saved = { mode: "http" as const, providerId: "saved" };
  const context: BindingSourceContext = {
    saved,
    modelReady: true,
    httpProviderIds: ["http_1"],
  };
  const preset = { mode: "preset" as const, locale: "ja-JP" as const };
  const http = { mode: "http" as const, providerId: "http_1" };

  it("uses the pinned voice of auto and custom text", () => {
    expect(
      resolveBindingGenerationSource(
        { source: "auto", generationSource: preset },
        context,
      ),
    ).toEqual(preset);
    expect(
      resolveBindingGenerationSource(
        { source: "custom", text: "Ready", generationSource: http },
        context,
      ),
    ).toEqual(http);
  });

  it("falls back to the saved source without a pin and for library phrases", () => {
    expect(resolveBindingGenerationSource({ source: "auto" }, context)).toBe(
      saved,
    );
    expect(
      resolveBindingGenerationSource(
        { source: "phrase", phraseId: "phrase_1" },
        context,
      ),
    ).toBe(saved);
  });

  it("is null while the pinned voice cannot generate", () => {
    expect(
      resolveBindingGenerationSource(
        { source: "auto", generationSource: preset },
        { ...context, modelReady: false },
      ),
    ).toBeNull();
    expect(
      resolveBindingGenerationSource(
        { source: "auto", generationSource: http },
        { ...context, httpProviderIds: [] },
      ),
    ).toBeNull();
  });
});
