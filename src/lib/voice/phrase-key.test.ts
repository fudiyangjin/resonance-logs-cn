import { describe, expect, it } from "vitest";
import {
  bindingPhrases,
  contentHash,
  expandTierPlaceholder,
  hasTierPlaceholder,
  managedPhraseName,
  managedSlotOf,
  parseManagedPhraseName,
  normalizeBinding,
  TIER_LEVELS,
  tierPlan,
  voiceLanguageForLocale,
} from "./phrase-key";

describe("contentHash", () => {
  it("matches the backend golden vectors (phrase_name.rs)", () => {
    expect(contentHash("", "zhCn")).toBe("0f03554a");
    expect(contentHash("镰车还有5秒消失", "zhCn")).toBe("76ddfb4a");
    expect(contentHash("镰车还有3秒消失", "zhCn")).toBe("bbf8b0a8");
    expect(contentHash("Ready check", "enUs")).toBe("1295c939");
    expect(contentHash("準備完了", "jaJp")).toBe("849889d1");
  });
});

describe("managedPhraseName", () => {
  it("keeps the fixed `auto:{key}` names prompts.rs::managed_name seeds", () => {
    expect(
      managedPhraseName({ source: "auto", ruleKey: "voice:alert:matchReady" }),
    ).toBe("auto:voice:alert:matchReady");
  });

  it("appends the variant, then the content hash", () => {
    expect(
      managedPhraseName({
        source: "custom",
        ruleKey: "voice:buff:101:gained",
        variant: { kind: "tier", tier: 3 },
        hash: "76ddfb4a",
      }),
    ).toBe("custom:voice:buff:101:gained:tier3~76ddfb4a");
    expect(
      managedPhraseName({
        source: "custom",
        ruleKey: "voice:buff:101:gained",
        variant: { kind: "previewTier", tier: 5 },
        hash: "0f03554a",
      }),
    ).toBe("custom:voice:buff:101:gained:previewTier5~0f03554a");
  });

  it("round-trips through parseManagedPhraseName, legacy names included", () => {
    const cases = [
      { source: "auto", ruleKey: "voice:dbm:8801:onCast" },
      { source: "auto", ruleKey: "voice:dbm:8801:onCast", hash: "0f03554a" },
      {
        source: "custom",
        ruleKey: "voice:minimapCue:s3-raid:bomb",
        hash: "1295c939",
      },
      {
        source: "custom",
        ruleKey: "voice:monsterBuff:anySource:55:lost",
        variant: { kind: "tier", tier: 0 },
        hash: "bbf8b0a8",
      },
      {
        source: "custom",
        ruleKey: "voice:buff:1:gained",
        variant: { kind: "previewTier", tier: 5 },
      },
    ] as const;
    for (const name of cases) {
      expect(parseManagedPhraseName(managedPhraseName(name))).toEqual(name);
    }
  });

  it("rejects hand-made names", () => {
    expect(parseManagedPhraseName("机制来了")).toBeNull();
    expect(parseManagedPhraseName("voice:buff:101:gained")).toBeNull();
    expect(parseManagedPhraseName("auto:something-else")).toBeNull();
  });
});

describe("managedSlotOf", () => {
  it("keeps the source and variant of content-addressed names only", () => {
    expect(managedSlotOf("custom:voice:skill:1420:readyIn~76ddfb4a")).toBe(
      "custom:voice:skill:1420:readyIn",
    );
    expect(managedSlotOf("auto:voice:buff:101:gained:tier3~0f03554a")).toBe(
      "auto:voice:buff:101:gained:tier3",
    );
    expect(managedSlotOf("auto:voice:skill:1420:ready")).toBeNull();
    expect(managedSlotOf("auto:voice:alert:matchReady")).toBeNull();
    expect(managedSlotOf("机制来了")).toBeNull();
  });
});

describe("bindingPhrases", () => {
  const base = {
    ruleKey: "voice:buff:101:lost",
    autoText: "狂暴已失效",
    language: "zhCn" as const,
    supportsTier: true,
  };

  it("names auto and custom text by content, picked phrases by nothing", () => {
    expect(bindingPhrases({ ...base, phrase: { source: "auto" } })).toEqual([
      {
        name: `auto:voice:buff:101:lost~${contentHash("狂暴已失效", "zhCn")}`,
        text: "狂暴已失效",
        language: "zhCn",
      },
    ]);
    expect(
      bindingPhrases({ ...base, phrase: { source: "custom", text: " 没了 " } }),
    ).toEqual([
      {
        name: `custom:voice:buff:101:lost~${contentHash("没了", "zhCn")}`,
        text: "没了",
        language: "zhCn",
      },
    ]);
    expect(
      bindingPhrases({
        ...base,
        phrase: { source: "phrase", phraseId: "p-1" },
      }),
    ).toEqual([]);
    expect(
      bindingPhrases({ ...base, phrase: { source: "custom", text: "  " } }),
    ).toEqual([]);
  });

  it("expands tier text to the fallback and tiers 0-5 without a synthetic preview", () => {
    const phrase = { source: "custom", text: "${阶数}狂暴没了" } as const;
    const phrases = bindingPhrases({ ...base, phrase });
    expect(phrases.map((entry) => [entry.variant ?? null, entry.text])).toEqual(
      [
        [null, "狂暴没了"],
        ...TIER_LEVELS.map((tier) => [
          { kind: "tier", tier },
          `${tier}阶狂暴没了`,
        ]),
      ],
    );
    expect(phrases[1]!.name).toBe(
      `custom:voice:buff:101:lost:tier0~${contentHash("0阶狂暴没了", "zhCn")}`,
    );
    // The compiled rule: tiers 0-5 plus the placeholder-stripped fallback.
    expect(bindingPhrases({ ...base, phrase })).toHaveLength(7);
    // Events without a tier speak the placeholder text as written.
    expect(
      bindingPhrases({ ...base, phrase, supportsTier: false }).map(
        (entry) => entry.text,
      ),
    ).toEqual(["${阶数}狂暴没了"]);
  });

  it("keeps fixed names for bundled prompts", () => {
    expect(
      bindingPhrases({
        ruleKey: "voice:alert:matchReady",
        phrase: { source: "auto" },
        autoText: "Match ready",
        language: "enUs",
        supportsTier: false,
        fixedName: true,
      }).map((entry) => entry.name),
    ).toEqual(["auto:voice:alert:matchReady"]);
  });

  it("gives different texts different names and equal texts the same", () => {
    const name = (text: string) =>
      bindingPhrases({ ...base, phrase: { source: "custom", text } })[0]!.name;
    expect(name("甲")).not.toBe(name("乙"));
    expect(name("甲")).toBe(name(" 甲 "));
  });
});

describe("tier placeholder", () => {
  it("detects both placeholder spellings", () => {
    expect(hasTierPlaceholder("${阶数}阶来了")).toBe(true);
    expect(hasTierPlaceholder("tier ${remodelLevel}")).toBe(true);
    expect(hasTierPlaceholder("plain")).toBe(false);
  });

  it("expands to `{n}阶` or strips the placeholder", () => {
    expect(expandTierPlaceholder("${阶数} 幻兽", 3)).toBe("3阶 幻兽");
    expect(expandTierPlaceholder("${阶数} 幻兽", null)).toBe("幻兽");
    expect(expandTierPlaceholder("a  ${remodelLevel}  b", null)).toBe("a b");
  });

  it("covers tiers 0-5", () => {
    expect(TIER_LEVELS).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe("voiceLanguageForLocale", () => {
  it("maps app locales to TTS languages", () => {
    expect(voiceLanguageForLocale("zh-CN")).toBe("zhCn");
    expect(voiceLanguageForLocale("en-US")).toBe("enUs");
    expect(voiceLanguageForLocale("ja-JP")).toBe("jaJp");
  });
});

describe("custom generation sources", () => {
  it("keeps audio separate across sources and round-trips managed names", () => {
    const make = (generationSource?: { mode: "http"; providerId: string }) =>
      bindingPhrases({
        ruleKey: "voice:buff:101:gained",
        phrase: {
          source: "custom",
          text: "Ready",
          ...(generationSource ? { generationSource } : {}),
        },
        autoText: "",
        language: "enUs",
        supportsTier: false,
      })[0]!;
    const original = make();
    const first = make({ mode: "http", providerId: "one" });
    const second = make({ mode: "http", providerId: "two" });
    expect(new Set([original.name, first.name, second.name]).size).toBe(3);
    expect(make({ mode: "http", providerId: "one" })).toEqual(first);
    expect(managedPhraseName(parseManagedPhraseName(first.name)!)).toBe(
      first.name,
    );
    expect(managedSlotOf(first.name)).not.toBe(managedSlotOf(second.name));
  });
});

it("uses the HTTP language for all variants and keeps other sources unchanged", () => {
  const input = {
    ruleKey: "voice:buff:101:gained",
    autoText: "",
    language: "zhCn" as const,
    supportsTier: true,
  };
  const phrase = {
    source: "custom" as const,
    text: "Ready ${remodelLevel}",
    httpLanguage: "enUs" as const,
    generationSource: { mode: "http" as const, providerId: "service" },
  };
  const english = bindingPhrases({ ...input, phrase });
  const japanese = bindingPhrases({
    ...input,
    phrase: { ...phrase, httpLanguage: "jaJp" },
  });
  expect(english.length).toBe(7);
  expect(english.every((p) => p.language === "enUs")).toBe(true);
  expect(japanese.every((p) => p.language === "jaJp")).toBe(true);
  expect(english[0]!.name).not.toBe(japanese[0]!.name);
  const preset = bindingPhrases({
    ...input,
    phrase: {
      ...phrase,
      generationSource: { mode: "preset", locale: "en-US" },
    },
  });
  expect(preset.every((p) => p.language === "zhCn")).toBe(true);
});

describe("pinned generation voices", () => {
  const base = {
    ruleKey: "voice:buff:2110050:gained",
    autoText: "增益获得",
    language: "zhCn" as const,
    supportsTier: false,
  };

  it("names a preset slot the same whatever order its keys come back in", () => {
    // Golden: a phrase minted in the app, before settings reloaded from disk
    // with sorted keys.
    const name = "custom:voice:buff:2110050:gained:sourcea2c183b4~2e1e42ae";
    const minted = bindingPhrases({
      ...base,
      phrase: {
        source: "custom",
        text: "123",
        generationSource: { mode: "preset", locale: "ja-JP" },
      },
    });
    const reloaded = bindingPhrases({
      ...base,
      phrase: JSON.parse(
        '{"generationSource":{"locale":"ja-JP","mode":"preset"},"source":"custom","text":"123"}',
      ),
    });
    expect(minted[0]!.name).toBe(name);
    expect(reloaded[0]!.name).toBe(name);
  });

  it("keeps HTTP slot names as they were first minted", () => {
    const source = { mode: "http" as const, providerId: "http_1" };
    const [phrase] = bindingPhrases({
      ...base,
      phrase: { source: "custom", text: "Ready", generationSource: source },
    });
    const slot = contentHash(JSON.stringify(source), "zhCn");
    expect(phrase!.name).toBe(
      `custom:voice:buff:2110050:gained:source${slot}~${contentHash("Ready", "zhCn")}`,
    );
  });

  it("gives auto text a slot of its own per voice, in the subject's language", () => {
    const plain = bindingPhrases({ ...base, phrase: { source: "auto" } })[0]!;
    const pinned = bindingPhrases({
      ...base,
      phrase: {
        source: "auto",
        generationSource: { mode: "http", providerId: "http_1" },
      },
    })[0]!;
    expect(plain.name).toBe(
      `auto:voice:buff:2110050:gained~${contentHash("增益获得", "zhCn")}`,
    );
    expect(pinned.name).not.toBe(plain.name);
    expect(pinned.text).toBe(plain.text);
    expect(pinned.language).toBe("zhCn");
    expect(managedSlotOf(pinned.name)).not.toBe(managedSlotOf(plain.name));
    expect(managedPhraseName(parseManagedPhraseName(pinned.name)!)).toBe(
      pinned.name,
    );
  });
});

describe("tierPlan", () => {
  const base = {
    ruleKey: "voice:buff:2110034:gained",
    autoText: "蒂娜已生效",
    language: "zhCn" as const,
    supportsTier: true,
  };
  const custom = (text: string) => ({ source: "custom", text }) as const;

  it("speaks one row's phrase across its tiers, the base phrase elsewhere", () => {
    const plan = tierPlan({
      ...base,
      phrase: custom("蒂娜来了"),
      tierRanges: [{ fromTier: 5, toTier: 5, phrase: custom("满阶蒂娜") }],
    });
    expect(plan.base.map((phrase) => phrase.text)).toEqual(["蒂娜来了"]);
    expect(plan.rows).toHaveLength(1);
    const [high] = plan.rows[0]!.phrases;
    expect(high).toMatchObject({
      text: "满阶蒂娜",
      variant: { kind: "tier", tier: 5 },
      name: `custom:voice:buff:2110034:gained:tier5~${contentHash("满阶蒂娜", "zhCn")}`,
    });
    expect(plan.targets).toEqual({ 5: { name: high!.name } });
  });

  it("generates plain row text once for the whole row", () => {
    const plan = tierPlan({
      ...base,
      phrase: { source: "auto" },
      tierRanges: [{ fromTier: 0, toTier: 4, phrase: custom("蒂娜") }],
    });
    const [phrase] = plan.rows[0]!.phrases;
    expect(plan.rows[0]!.phrases).toHaveLength(1);
    expect(phrase!.variant).toEqual({ kind: "tier", tier: 0 });
    expect(Object.keys(plan.targets)).toEqual(["0", "1", "2", "3", "4"]);
    expect(Object.values(plan.targets)).toEqual(
      Array.from({ length: 5 }, () => ({ name: phrase!.name })),
    );
  });

  it("expands the placeholder per tier, in rows and only where the base phrase still speaks", () => {
    const plan = tierPlan({
      ...base,
      phrase: custom("${阶数}蒂娜"),
      tierRanges: [{ fromTier: 4, toTier: 5, phrase: custom("高阶${阶数}") }],
    });
    expect(plan.base.map((phrase) => phrase.text)).toEqual([
      "蒂娜",
      "0阶蒂娜",
      "1阶蒂娜",
      "2阶蒂娜",
      "3阶蒂娜",
    ]);
    // The preview uses the highest tier the base phrase still speaks for.
    expect(plan.base.at(-1)!.variant).toEqual({ kind: "tier", tier: 3 });
    expect(plan.rows[0]!.phrases.map((phrase) => phrase.text)).toEqual([
      "高阶4阶",
      "高阶5阶",
    ]);
    expect(Object.keys(plan.targets)).toEqual(["0", "1", "2", "3", "4", "5"]);
  });

  it("points rows at library phrases, whatever the base phrase is", () => {
    const plan = tierPlan({
      ...base,
      phrase: { source: "phrase", phraseId: "base" },
      tierRanges: [
        {
          fromTier: 0,
          toTier: 1,
          phrase: { source: "phrase", phraseId: "low" },
        },
        { fromTier: 5, toTier: 5, phrase: custom("满阶") },
      ],
    });
    expect(plan.base).toEqual([]);
    expect(plan.targets[0]).toEqual({ phraseId: "low" });
    expect(plan.targets[1]).toEqual({ phraseId: "low" });
    expect(plan.targets[2]).toBeUndefined();
    expect(
      bindingPhrases({
        ...base,
        phrase: { source: "phrase", phraseId: "base" },
        tierRanges: plan.rows.map((row) => row.range),
      }).map((phrase) => phrase.text),
    ).toEqual(["满阶"]);
  });

  it("speaks the event's auto text once for an auto row", () => {
    const plan = tierPlan({
      ...base,
      phrase: custom("蒂娜来了"),
      tierRanges: [{ fromTier: 4, toTier: 5, phrase: { source: "auto" } }],
    });
    expect(plan.rows[0]!.phrases).toEqual([
      {
        name: `auto:voice:buff:2110034:gained:tier4~${contentHash("蒂娜已生效", "zhCn")}`,
        text: "蒂娜已生效",
        language: "zhCn",
        variant: { kind: "tier", tier: 4 },
      },
    ]);
    expect(Object.keys(plan.targets)).toEqual(["4", "5"]);
  });

  it("ignores rows on an event without a tier", () => {
    const plan = tierPlan({
      ...base,
      supportsTier: false,
      phrase: { source: "auto" },
      tierRanges: [{ fromTier: 5, toTier: 5, phrase: custom("满阶") }],
    });
    expect(plan.rows).toEqual([]);
    expect(plan.targets).toEqual({});
  });
});

it("migrates language independently from the voice and respects explicit overrides", () => {
  const old = {
    source: "custom" as const,
    text: "Ready",
    httpLanguage: "jaJp" as const,
  };
  expect(normalizeBinding(old)).toEqual({
    source: "custom",
    text: "Ready",
    language: "jaJp",
  });
  expect(normalizeBinding({ ...old, language: "enUs" })).toEqual({
    source: "custom",
    text: "Ready",
    language: "enUs",
  });
  const preset = { mode: "preset" as const, locale: "en-US" as const };
  expect(normalizeBinding({ ...old, generationSource: preset })).toEqual({
    source: "custom",
    text: "Ready",
    generationSource: preset,
  });
});

it("renders the base and each tier in its own language", () => {
  const plan = tierPlan({
    ruleKey: "voice:buff:101:gained",
    language: "zhCn",
    autoText: "救護",
    autoTextForLanguage: (language) => (language === "jaJp" ? "救護" : "中文"),
    phrase: { source: "auto", language: "jaJp" },
    supportsTier: true,
    tierRanges: [
      { fromTier: 1, toTier: 1, phrase: { source: "auto" } },
      {
        fromTier: 2,
        toTier: 2,
        phrase: { source: "custom", text: "${阶数}", language: "jaJp" },
      },
      {
        fromTier: 3,
        toTier: 3,
        phrase: {
          source: "custom",
          text: "Ready ${remodelLevel}",
          language: "enUs",
        },
      },
    ],
  });
  expect(plan.base[0]).toMatchObject({ text: "救護", language: "jaJp" });
  expect(plan.rows.map((row) => row.phrases[0]?.text)).toEqual([
    "中文",
    "2階",
    "Ready Tier 3",
  ]);
});
