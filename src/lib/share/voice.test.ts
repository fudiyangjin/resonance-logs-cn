import { describe, expect, it } from "vitest";
import type { VoicePhraseBinding } from "$lib/settings-store";
import type { ShareAsset } from "./types";
import {
  collectClipIds,
  exportBinding,
  importBinding,
  mapPhraseBindings,
  type CatalogPhrase,
} from "./voice";

const phrases = new Map<string, CatalogPhrase>([
  [
    "tts",
    {
      id: "tts",
      name: "躲",
      text: "快躲",
      language: "zhCn",
      customAudio: false,
      durationMs: 800,
    },
  ],
  [
    "sfx",
    {
      id: "sfx",
      name: "叮",
      text: "",
      language: "zhCn",
      customAudio: true,
      durationMs: 400,
    },
  ],
  [
    "rec",
    {
      id: "rec",
      name: "录音",
      text: "注意",
      language: "jaJp",
      customAudio: true,
      durationMs: 1200,
    },
  ],
]);

const asset = (id: string, text: string): ShareAsset => ({
  id,
  type: "audio/wav",
  sha256: "0".repeat(64),
  bytes: 10,
  durationMs: 400,
  fileName: "a.wav",
  name: id,
  text,
  language: "zhCn",
  data: "",
});

describe("export", () => {
  it("keeps auto and custom text, dropping http voice pins", () => {
    expect(exportBinding({ source: "auto" }, phrases, true)).toEqual({
      source: "auto",
    });
    expect(
      exportBinding(
        {
          source: "custom",
          text: "x",
          generationSource: { mode: "http", providerId: "p1" },
        },
        phrases,
        true,
      ),
    ).toEqual({ source: "custom", text: "x" });
    const preset: VoicePhraseBinding = {
      source: "custom",
      text: "x",
      generationSource: { mode: "preset", locale: "ja-JP" },
    };
    expect(exportBinding(preset, phrases, true)).toEqual(preset);
  });

  it("keeps explicit and legacy languages when removing HTTP service IDs", () => {
    const pin = { mode: "http" as const, providerId: "local" };
    expect(
      exportBinding(
        { source: "auto", language: "enUs", generationSource: pin },
        phrases,
        false,
      ),
    ).toEqual({ source: "auto", language: "enUs" });
    expect(
      exportBinding(
        {
          source: "custom",
          text: "注意",
          httpLanguage: "jaJp",
          generationSource: pin,
        },
        phrases,
        false,
      ),
    ).toEqual({ source: "custom", text: "注意", language: "jaJp" });
  });

  it("turns generated library phrases into text", () => {
    expect(
      exportBinding({ source: "phrase", phraseId: "tts" }, phrases, true),
    ).toEqual({
      source: "custom",
      text: "快躲",
      language: "zhCn",
    });
  });

  it("carries custom audio as a clip, or text when audio is left out", () => {
    expect(
      exportBinding({ source: "phrase", phraseId: "sfx" }, phrases, true),
    ).toEqual({
      source: "phrase",
      phraseId: "clip:sfx",
    });
    expect(
      exportBinding({ source: "phrase", phraseId: "rec" }, phrases, false),
    ).toEqual({
      source: "custom",
      text: "注意",
      language: "jaJp",
    });
    // No text to speak: the subject's auto text.
    expect(
      exportBinding({ source: "phrase", phraseId: "sfx" }, phrases, false),
    ).toEqual({
      source: "auto",
    });
  });

  it("drops a binding to a phrase this machine lacks", () => {
    expect(
      exportBinding({ source: "phrase", phraseId: "gone" }, phrases, true),
    ).toEqual({
      source: "auto",
    });
  });
});

describe("import", () => {
  const assets = new Map([
    ["sfx", asset("sfx", "")],
    ["rec", asset("rec", "注意")],
  ]);
  const none = new Set<string>();

  it("points clips at the imported local phrase", () => {
    expect(
      importBinding(
        { source: "phrase", phraseId: "clip:sfx" },
        assets,
        new Map([["sfx", "local1"]]),
        none,
      ),
    ).toEqual({ source: "phrase", phraseId: "local1" });
  });

  it("speaks a clip's text with the player's own voice", () => {
    expect(
      importBinding(
        { source: "phrase", phraseId: "clip:rec" },
        assets,
        null,
        none,
      ),
    ).toEqual({
      source: "custom",
      text: "注意",
      language: "zhCn",
    });
    // No text: the phrase name.
    expect(
      importBinding(
        { source: "phrase", phraseId: "clip:sfx" },
        assets,
        null,
        none,
      ),
    ).toEqual({
      source: "custom",
      text: "sfx",
      language: "zhCn",
    });
  });

  it("keeps a phrase this machine has, else reads the name", () => {
    const phrase = { source: "phrase", phraseId: "abc" } as const;
    // An old loadout file restored on the machine that wrote it.
    expect(importBinding(phrase, assets, null, new Set(["abc"]))).toEqual(
      phrase,
    );
    // The same file on another machine.
    expect(importBinding(phrase, assets, null, none)).toEqual({
      source: "auto",
    });
  });

  it("never keeps an http pin", () => {
    expect(
      importBinding(
        { source: "auto", generationSource: { mode: "http", providerId: "p" } },
        assets,
        null,
        none,
      ),
    ).toEqual({ source: "auto" });
  });

  it("finds clip references anywhere in item data", () => {
    const data = mapPhraseBindings(
      { x: [{ y: { phrase: { source: "phrase", phraseId: "sfx" } } }] },
      (binding) => exportBinding(binding, phrases, true),
    );
    expect(collectClipIds(data)).toEqual(["sfx"]);
  });
});
