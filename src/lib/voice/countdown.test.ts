import { describe, expect, it } from "vitest";
import type {
  CountdownVoiceSetting,
  VoiceExpiringEventConfig,
} from "$lib/settings-store";
import {
  countdownLanguages,
  type PhraseIndex,
  type VoiceBinding,
} from "./compile";
import {
  countdownDigitBinding,
  countdownPhraseIds,
  countdownPhraseRequests,
  countdownPhrases,
} from "./countdown";

const OWN: CountdownVoiceSetting = { source: "custom" };
const OWN_HTTP: CountdownVoiceSetting = {
  source: "custom",
  generationSource: { mode: "http", providerId: "fish" },
};

function binding(countdown: boolean): VoiceBinding {
  const config: VoiceExpiringEventConfig = {
    enabled: true,
    phrase: { source: "auto" },
    secondsBefore: 5,
    countdown,
  };
  return { config, phrase: config.phrase, language: "zhCn" } as VoiceBinding;
}

describe("countdownPhrases", () => {
  it("names the bundled digits like the backend seeds them", () => {
    const phrases = countdownPhrases(undefined, "enUs");
    expect(phrases).toHaveLength(10);
    expect(phrases[0]).toEqual({
      name: "auto:voice:countdown:1",
      text: "one",
      language: "enUs",
    });
    expect(phrases[9]?.name).toBe("auto:voice:countdown:10");
    expect(countdownPhrases({ source: "auto" }, "enUs")).toEqual(phrases);
  });

  it("keeps the user's digits apart from the bundled ones, per voice", () => {
    const own = countdownPhrases(OWN, "zhCn");
    expect(own.map((phrase) => phrase.name)).toEqual(
      Array.from({ length: 10 }, (_, i) => `custom:voice:countdown:${i + 1}`),
    );
    expect(own[2]).toMatchObject({ text: "三", language: "zhCn" });

    // A pinned voice gets a set of its own, so switching voices never
    // overwrites the digits generated with another one.
    const pinned = countdownPhrases(OWN_HTTP, "zhCn");
    expect(pinned[2]?.name).toMatch(
      /^custom:voice:countdown:3:source[0-9a-f]{8}$/,
    );
    expect(pinned[2]?.name).not.toBe(own[2]?.name);
  });
});

describe("countdownDigitBinding", () => {
  it("generates the user's digits with the voice they pinned", () => {
    expect(countdownDigitBinding(undefined)).toEqual({ source: "auto" });
    expect(countdownDigitBinding(OWN_HTTP, "三")).toEqual({
      source: "custom",
      text: "三",
      generationSource: { mode: "http", providerId: "fish" },
    });
  });
});

describe("countdownPhraseRequests", () => {
  it("leaves the bundled digits to the manifest and requests ten custom digits per language", () => {
    const picked = {
      ...binding(true),
      phrase: { source: "phrase" as const, phraseId: "p" },
    };
    const languages = countdownLanguages(
      [binding(false), binding(true), binding(true), picked],
      { library: { phraseId: "p", text: "注意", language: "jaJp" } },
    );
    expect(languages).toEqual(["zhCn", "jaJp"]);
    expect(countdownPhraseRequests(languages)).toEqual([]);
    const requests = countdownPhraseRequests(languages, OWN);
    expect(new Set(requests.map((r) => r.name)).size).toBe(20);
    expect(requests[10]).toMatchObject({ language: "jaJp", text: "いち" });
  });

  it("prepares custom digits for a monster cast alone", () => {
    const cast = {
      ...binding(false),
      config: {
        enabled: true,
        phrase: { source: "auto" as const },
        castCountdown: true,
      },
    };
    const names = countdownPhraseRequests(
      countdownLanguages([cast], {}),
      OWN,
    ).map(({ name }) => name);
    expect(names).toHaveLength(10);
    expect(names).toContain("custom:voice:countdown:7");
    expect(names).not.toContain("auto:voice:countdown:7");
  });
});

describe("countdownPhraseIds", () => {
  const index: PhraseIndex = {
    "auto:voice:countdown:1": { phraseId: "B1", text: "一", language: "zhCn" },
    "custom:voice:countdown:1": {
      hasAudio: true,
      phraseId: "C1",
      text: "一",
      language: "zhCn",
    },
    "custom:voice:countdown:3": {
      hasAudio: true,
      phraseId: "C3",
      text: "三",
      language: "zhCn",
    },
  };

  it("sends nothing for the bundled digits, which the backend finds by name", () => {
    expect(countdownPhraseIds(undefined, "zhCn", index)).toEqual([]);
    expect(countdownPhraseIds({ source: "auto" }, "zhCn", index)).toEqual([]);
  });

  it("honors an imported preset replacement only in the labeled language", () => {
    const customTake = {
      "auto:voice:countdown:1": {
        phraseId: "recorded",
        language: "jaJp" as const,
        imported: true,
        hasAudio: true,
        text: "いち",
      },
    };
    expect(countdownPhraseIds(undefined, "jaJp", customTake)[0]).toBe(
      "recorded",
    );
    expect(countdownPhraseIds(undefined, "zhCn", customTake)).toEqual([]);
  });

  it("lists the user's digits by position, leaving the missing ones empty", () => {
    expect(countdownPhraseIds(OWN, "zhCn", index)).toEqual([
      "C1",
      "",
      "C3",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
    // Another voice has no phrases yet: the bundled digits count.
    expect(countdownPhraseIds(OWN_HTTP, "zhCn", index)).toEqual([]);
  });
});
