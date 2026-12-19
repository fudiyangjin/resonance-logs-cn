import { setMonsterBuffEntry } from "$lib/monster-buff-panels";
import { buffPanelFixture } from "$lib/monster-buff-panels.fixture";
import { describe, expect, it } from "vitest";
import { getCounterRules } from "$lib/skill-mappings";
import type {
  VoiceEventConfig,
  VoiceExpiringEventConfig,
} from "$lib/settings-store";
import {
  collectBindings,
  createPlaybackHistory,
  compileMinimapCues,
  compileVoiceRules,
  leadTiming,
  phraseRequests,
  type PhraseIndex,
  type ResolvedPhrase,
  type VoiceBinding,
} from "./compile";
import { canPlayAsset, indexCatalog, phraseById } from "./phrase-index";
import { bptimerSpeech } from "./bptimer-speech";
import { listVoiceBindingOverview } from "./overview";
import {
  contentHash,
  managedPhraseName,
  parseManagedPhraseName,
  type ManagedPhraseName,
} from "./phrase-key";
import type { SkillProfileVoiceSlice, VoiceBindingView } from "./subject-types";

function auto(priority?: number): VoiceEventConfig {
  return { enabled: true, phrase: { source: "auto" }, priority };
}

function custom(text: string): VoiceEventConfig {
  return { enabled: true, phrase: { source: "custom", text } };
}

function expiring(secondsBefore: number): VoiceExpiringEventConfig {
  return { ...auto(), secondsBefore };
}

/** The content-addressed name of `text` (Chinese) for a binding slot. */
function nameOf(
  source: ManagedPhraseName["source"],
  ruleKey: string,
  text: string,
  variant?: ManagedPhraseName["variant"],
): string {
  return managedPhraseName({
    source,
    ruleKey,
    ...(variant ? { variant } : {}),
    hash: contentHash(text, "zhCn"),
  });
}

/** `voice:buff:101:lost:tier2` for any name of that binding slot. */
function slotKey(name: string): string {
  const parsed = parseManagedPhraseName(name)!;
  const variant = parsed.variant
    ? `:${parsed.variant.kind}${parsed.variant.tier}`
    : "";
  return `${parsed.ruleKey}${variant}`;
}

/**
 * A catalog index in which the phrase each binding asks for exists as
 * `ids[slot]` (slots without an id are missing from the catalog).
 */
function indexOf(
  bindings: readonly VoiceBinding[],
  ids: Record<string, string>,
): PhraseIndex {
  const index: Record<string, ResolvedPhrase> = {};
  for (const request of phraseRequests(bindings)) {
    const phraseId = ids[slotKey(request.name)];
    if (!phraseId) continue;
    index[request.name] = {
      phraseId,
      text: request.text,
      language: request.language,
      hasAudio: true,
    };
  }
  return index;
}

function view(overrides: Partial<VoiceBindingView> = {}): VoiceBindingView {
  return {
    skillProfile: null,
    monster: {
      monsterBuffPanels: [],
      selfAppliedMonitorAll: false,
      dbmAliases: {},
      entityDurationEntries: [],
      monsterSkillEntries: [],
      rosterSkillEntries: [],
    },
    mechanicVoiceConfigs: {},
    alertConfigs: {},
    minimapCues: [],
    buffAliases: { "101": "狂暴", "55": "破甲" },
    buffComposites: [],
    defaultLanguage: "zhCn",
    locale: "zh-CN",
    t: (key) => key,
    ...overrides,
  };
}

/** A skill profile whose page shows every buff it voices, as the write
 * path keeps it. */
function voicedProfile(
  profile: Partial<SkillProfileVoiceSlice> & { selectedClass: string },
): SkillProfileVoiceSlice {
  return {
    monitoredBuffIds: Object.keys(profile.buffVoiceConfigs ?? {}).map(Number),
    buffPriorityIds: [],
    buffGroups: [],
    ...profile,
  };
}

describe("collectBindings + phraseRequests", () => {
  it("keeps the Chinese UI while the preview, cloud, local recording and countdown agree on Japanese", () => {
    const mixed = view({
      skillProfile: voicedProfile({
        selectedClass: "wind_knight",
        buffVoiceConfigs: {
          "2202740": {
            expiring: {
              ...expiring(5),
              countdown: true,
              phrase: { source: "auto", language: "jaJp" },
            },
          },
        },
      }),
    });
    const bindings = collectBindings(mixed);
    const [request] = phraseRequests(bindings);
    expect(request).toMatchObject({
      language: "jaJp",
      text: "救護、あと五秒で終了",
    });
    expect(bptimerSpeech(request!)).toMatchObject({
      language: "ja",
      spokenText: null,
    });
    const entry = listVoiceBindingOverview(mixed, {})[0]!;
    expect(entry.subjectLabel).toBe("救护");
    expect(entry.parts[0]?.language).toBe("jaJp");
    const pending = {
      [request!.name]: { ...request!, phraseId: "jp", hasAudio: false },
    };
    expect(compileVoiceRules(bindings, pending)).toEqual([]);
    const ready = indexOf(bindings, { "voice:buff:2202740:expiring": "jp" });
    expect(compileVoiceRules(bindings, ready)).toMatchObject([
      { language: "jaJp", phraseId: "jp", countdownFrom: 5 },
    ]);
  });

  it("lists only enabled events, with auto text and triggers", () => {
    const bindings = collectBindings(
      view({
        skillProfile: voicedProfile({
          selectedClass: "wind_knight",
          buffVoiceConfigs: {
            "101": {
              gained: auto(),
              expiring: {
                enabled: false,
                phrase: { source: "auto" },
                secondsBefore: 5,
              },
              lost: custom("${阶数}狂暴没了"),
            },
          },
        }),
      }),
    );
    expect(bindings.map((b) => b.ruleKey)).toEqual([
      "voice:buff:101:gained",
      "voice:buff:101:lost",
    ]);
    expect(bindings[0]).toMatchObject({
      autoText: "狂暴已生效",
      language: "zhCn",
      plan: { targets: {} },
      trigger: {
        subject: { kind: "buff", buffId: 101 },
        event: { kind: "started" },
      },
    });
    expect(Object.keys(bindings[1]!.plan.targets)).toEqual([
      "0",
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);

    expect(phraseRequests(bindings)).toEqual([
      {
        name: nameOf("auto", "voice:buff:101:gained", "狂暴已生效"),
        text: "狂暴已生效",
        language: "zhCn",
      },
      {
        name: nameOf("custom", "voice:buff:101:lost", "狂暴没了"),
        text: "狂暴没了",
        language: "zhCn",
      },
      ...[0, 1, 2, 3, 4, 5].map((tier) => ({
        name: nameOf("custom", "voice:buff:101:lost", `${tier}阶狂暴没了`, {
          kind: "tier",
          tier,
        }),
        text: `${tier}阶狂暴没了`,
        language: "zhCn" as const,
      })),
    ]);
  });

  it("skips phrase references and empty custom text", () => {
    const bindings = collectBindings(
      view({
        monster: {
          monsterBuffPanels: buffPanelFixture([55], []),
          selfAppliedMonitorAll: false,
          dbmAliases: {},
          entityDurationEntries: [],
          monsterSkillEntries: [],
          rosterSkillEntries: [],
          monsterBuffVoiceConfigs: {
            "55": {
              gained: {
                enabled: true,
                phrase: { source: "phrase", phraseId: "p-1" },
              },
              lost: custom("   "),
            },
          },
        },
      }),
    );
    expect(bindings).toHaveLength(2);
    expect(phraseRequests(bindings)).toEqual([]);
  });

  it("compiles a local buff's stack event next to its gain", () => {
    const bindings = collectBindings(
      view({
        skillProfile: voicedProfile({
          selectedClass: "",
          buffVoiceConfigs: {
            "55": {
              stacks: { ...auto(), minStacks: 5, repeat: "everyLayer" },
            },
            "101": {
              gained: auto(),
              stacks: { ...auto(), minStacks: 3, repeat: "once" },
            },
          },
        }),
      }),
    );

    expect(
      bindings.map(({ ruleKey, trigger, autoText }) => [
        ruleKey,
        trigger?.event,
        autoText,
      ]),
    ).toEqual([
      [
        "voice:buff:55:stacks",
        { kind: "buffStacksReached", minStacks: 5, repeat: "everyLayer" },
        "破甲叠层",
      ],
      ["voice:buff:101:gained", { kind: "started" }, "狂暴已生效"],
      [
        "voice:buff:101:stacks",
        { kind: "buffStacksReached", minStacks: 3, repeat: "once" },
        "狂暴已叠到三层",
      ],
    ]);
  });

  it("brings an imported stack minimum into range", () => {
    const stacksEvent = (minStacks: number) =>
      collectBindings(
        view({
          skillProfile: voicedProfile({
            selectedClass: "",
            buffVoiceConfigs: {
              "101": { stacks: { ...auto(), minStacks, repeat: "once" } },
            },
          }),
        }),
      )[0]?.trigger?.event;

    expect(stacksEvent(0)).toMatchObject({ minStacks: 1 });
    expect(stacksEvent(2.6)).toMatchObject({ minStacks: 3 });
    expect(stacksEvent(100_000)).toMatchObject({ minStacks: 999 });
  });

  it("includes switched-off events only on request", () => {
    const disabled = view({
      skillProfile: voicedProfile({
        selectedClass: "",
        buffVoiceConfigs: {
          "101": { gained: { enabled: false, phrase: { source: "auto" } } },
        },
      }),
    });
    expect(collectBindings(disabled)).toEqual([]);
    expect(
      collectBindings(disabled, { includeDisabled: true }).map(
        (b) => b.ruleKey,
      ),
    ).toEqual(["voice:buff:101:gained"]);
  });
});

describe("compileVoiceRules", () => {
  const fullView = view({
    locale: "en-US",
    skillProfile: voicedProfile({
      selectedClass: "wind_knight",
      buffVoiceConfigs: {
        "101": {
          gained: auto(200),
          expiring: expiring(3.4),
          lost: custom("${阶数}狂暴没了"),
        },
      },
      skillVoiceConfigs: {
        "990001": {
          cast: auto(),
          ready: { enabled: false, phrase: { source: "auto" } },
          readyIn: expiring(2),
        },
      },
    }),
    monster: {
      monsterBuffPanels: buffPanelFixture([55], []),
      selfAppliedMonitorAll: false,
      dbmAliases: { "8801": "大招" },
      entityDurationEntries: [
        {
          id: "e1",
          monsterId: 179901,
          label: "镰车",
          durationMs: 35_000,
          scope: "self",
        },
      ],
      monsterSkillEntries: [],
      rosterSkillEntries: [],
      monsterBuffVoiceConfigs: { "55": { gained: custom("x") } },
      dbmVoiceConfigs: { "8801": { onCast: auto(), expiring: expiring(5) } },
      entityVoiceConfigs: {
        "179901": {
          appeared: auto(),
          expiring: expiring(5),
          gone: auto(),
        },
      },
    },
    alertConfigs: { matchReady: auto() },
    minimapCues: [
      {
        id: "s3-raid:bomb",
        labelKey: "voice.alerts.title",
        autoTextKey: "voice.cue.s4SkyEndRaid.ritualLight",
      },
    ],
    mechanicVoiceConfigs: { "s3-raid:bomb": auto() },
  });
  const fullBindings = collectBindings(fullView);
  const index = indexOf(fullBindings, {
    "voice:buff:101:gained": "P-gained",
    "voice:buff:101:expiring": "P-exp",
    "voice:buff:101:lost": "P-lost",
    "voice:buff:101:lost:tier2": "P-lost-2",
    "voice:monsterBuff:anySource:55:gained": "P-mb",
    "voice:dbm:8801:onCast": "P-dbm",
    "voice:dbm:8801:expiring": "P-dbm-exp",
    "voice:alert:matchReady": "P-alert",
    "voice:minimapCue:s3-raid:bomb": "P-cue",
    "voice:skill:990001:cast": "P-sk-cast",
    "voice:skill:990001:readyIn": "P-sk-in",
    "voice:entity:179901:appeared": "P-en-up",
    "voice:entity:179901:expiring": "P-en-exp",
    "voice:entity:179901:gone": "P-en-gone",
  });

  it("compiles one unchanged voice rule after a monitored buff moves between panels with discovery enabled", () => {
    const monster = fullView.monster;
    const first = monster.monsterBuffPanels[0]!;
    const panels = [first, { ...first, id: "team", entries: [] }];
    const rules = (monsterBuffPanels: typeof panels) =>
      compileVoiceRules(
        collectBindings({
          ...fullView,
          monster: {
            ...monster,
            monsterBuffPanels,
            selfAppliedMonitorAll: true,
          },
        }),
        index,
      ).filter((rule) => rule.id.startsWith("voice:monsterBuff:"));
    const before = rules(panels);
    expect(before).toHaveLength(1);
    expect(rules(setMonsterBuffEntry(panels, 55, "team", "global"))).toEqual(
      before,
    );
  });

  it("names phrases by their spoken text; bundled alert prompts keep fixed names", () => {
    const names = phraseRequests(fullBindings).map((request) => request.name);
    expect(names).toContain(
      nameOf("auto", "voice:entity:179901:expiring", "镰车还有五秒消失"),
    );
    expect(names).toContain(
      nameOf("auto", "voice:buff:101:expiring", "狂暴还有三秒失效"),
    );
    expect(names).toContain("auto:voice:alert:matchReady");
  });

  it("compiles skill bindings whatever the cooldown HUD monitors", () => {
    const profile = fullView.skillProfile!;
    // A stored profile carries its HUD selection; voice must not read it.
    const skillRules = (monitoredSkillIds: number[]) => {
      const withHud = {
        ...fullView,
        skillProfile: { ...profile, monitoredSkillIds },
      };
      return compileVoiceRules(collectBindings(withHud), index).filter(
        (r) => r.trigger.subject.kind === "skill",
      );
    };
    expect(skillRules([]).map((r) => r.id)).toEqual([
      "voice:skill:990001:cast",
      "voice:skill:990001:readyIn",
    ]);
    expect(skillRules([990001])).toEqual(skillRules([]));
    expect(
      listVoiceBindingOverview(fullView, index)
        .filter((r) => r.navigateTo === "skill")
        .map((r) => r.id),
    ).toEqual(["voice:skill:990001:cast", "voice:skill:990001:readyIn"]);
  });

  it("produces the expected rule literals", () => {
    const rules = compileVoiceRules(fullBindings, index);
    expect(rules).toEqual([
      {
        id: "voice:buff:101:gained",
        enabled: true,
        trigger: {
          subject: { kind: "buff", buffId: 101 },
          event: { kind: "started" },
        },
        phraseId: "P-gained",
        priority: 200,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:buff:101:expiring",
        enabled: true,
        trigger: {
          subject: { kind: "buff", buffId: 101 },
          event: { kind: "expiringIn", secondsBefore: 3 },
        },
        phraseId: "P-exp",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:buff:101:lost",
        enabled: true,
        trigger: {
          subject: { kind: "buff", buffId: 101 },
          event: { kind: "ended" },
        },
        phraseId: "P-lost",
        phraseIdByTier: { 0: "", 1: "", 2: "P-lost-2", 3: "", 4: "", 5: "" },
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:skill:990001:cast",
        enabled: true,
        trigger: {
          subject: { kind: "skill", skillId: 990001 },
          event: { kind: "started" },
        },
        phraseId: "P-sk-cast",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:skill:990001:readyIn",
        enabled: true,
        trigger: {
          subject: { kind: "skill", skillId: 990001 },
          event: { kind: "expiringIn", secondsBefore: 2 },
        },
        phraseId: "P-sk-in",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:monsterBuff:anySource:55:gained",
        enabled: true,
        trigger: {
          subject: {
            kind: "monsterBuff",
            buffId: 55,
            sourceScope: "anySource",
          },
          event: { kind: "started" },
        },
        phraseId: "P-mb",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:dbm:8801:onCast",
        enabled: true,
        trigger: {
          subject: { kind: "bossDbm", baseSkillId: 8801 },
          event: { kind: "started" },
        },
        phraseId: "P-dbm",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:dbm:8801:expiring",
        enabled: true,
        trigger: {
          subject: { kind: "bossDbm", baseSkillId: 8801 },
          event: { kind: "expiringIn", secondsBefore: 5 },
        },
        phraseId: "P-dbm-exp",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:entity:179901:appeared",
        enabled: true,
        trigger: {
          subject: { kind: "entity", monsterId: 179901, scope: "self" },
          event: { kind: "started" },
        },
        phraseId: "P-en-up",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:entity:179901:expiring",
        enabled: true,
        trigger: {
          subject: { kind: "entity", monsterId: 179901, scope: "self" },
          event: { kind: "expiringIn", secondsBefore: 5 },
        },
        phraseId: "P-en-exp",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:entity:179901:gone",
        enabled: true,
        trigger: {
          subject: { kind: "entity", monsterId: 179901, scope: "self" },
          event: { kind: "ended" },
        },
        phraseId: "P-en-gone",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
      {
        id: "voice:alert:matchReady",
        enabled: true,
        trigger: {
          subject: { kind: "alert", alert: "matchmakingPopped" },
          event: { kind: "started" },
        },
        phraseId: "P-alert",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
    ]);
  });

  it("keeps only previously selected same-language audio during an edit and ignores a late completion", () => {
    const make = (text: string, language: "zhCn" | "jaJp" = "zhCn") =>
      collectBindings(
        view({
          defaultLanguage: language,
          skillProfile: voicedProfile({
            selectedClass: "wind_knight",
            buffVoiceConfigs: { "101": { gained: custom(text) } },
          }),
        }),
      );
    const slot = "voice:buff:101:gained";
    const old = make("旧");
    const changed = make("新");
    const japanese = make("新", "jaJp");
    const known = {
      ...indexOf(old, { [slot]: "old" }),
      ...indexOf(make("任意"), { [slot]: "unrelated" }),
    };
    const history = createPlaybackHistory();
    const play = (b: VoiceBinding[], i: PhraseIndex = known) =>
      compileVoiceRules(b, i, history(b, i)).map((r) => r.phraseId);
    expect(play(changed)).toEqual([]);
    expect(play(old)).toEqual(["old"]);
    expect(play(changed)).toEqual(["old"]);
    expect(play(japanese)).toEqual([]);
    const late = { ...known, ...indexOf(changed, { [slot]: "zh" }) };
    expect(play(japanese, late)).toEqual([]);
    const ready = { ...late, ...indexOf(japanese, { [slot]: "ja" }) };
    expect(play(japanese, ready)).toEqual(["ja"]);
    expect(play(changed, ready)).toEqual(["zh"]);
    expect(
      play(
        fullBindings.filter((b) => b.ruleKey === slot),
        ready,
      ),
    ).toEqual([]);
  });

  it("resolves library references by ID even when two phrases have the same display name", () => {
    const item = {
      name: "recording",
      text: "注意",
      updatedAtMs: 0,
      activeAssetId: null,
    };
    const index = indexCatalog({
      assets: [],
      phrases: [
        { ...item, id: "jp", language: "jaJp" },
        { ...item, id: "cn", language: "zhCn" },
      ],
    });
    expect(phraseById(index, "jp")?.language).toBe("jaJp");
    expect(phraseById(index, "cn")?.language).toBe("zhCn");
  });

  it("checks the recorded language and keeps imported recordings relabelable", () => {
    const phrase = {
      id: "p",
      language: "jaJp" as const,
      activeAssetId: "a",
      name: "test",
      text: "名",
      updatedAtMs: 0,
    };
    const asset = {
      id: "a",
      phraseId: "p",
      source: { kind: "imported" as const, originalFileName: "", sha256: "" },
      modelVersion: "",
      paramsFingerprint: "",
      createdAtMs: 0,
      durationSec: 1,
      sampleRate: 24000,
      stale: false,
    };
    expect(canPlayAsset(phrase, asset)).toBe(true);
    expect(canPlayAsset(phrase, { ...asset, synthesisLanguage: "zhCn" })).toBe(
      false,
    );
    expect(canPlayAsset(phrase, undefined)).toBe(false);
  });

  it("publishes only the current language to the HUD", () => {
    expect(compileMinimapCues(fullBindings, index)).toEqual({
      "s3-raid:bomb": { phraseId: "P-cue", language: "zhCn", priority: 0 },
    });
    expect(
      compileMinimapCues(
        collectBindings({ ...fullView, defaultLanguage: "jaJp" }),
        index,
      ),
    ).toEqual({});
  });

  it("includes preset counter slots when configured", () => {
    const preset = getCounterRules().find((rule) =>
      rule.effectSlots.some((slot) => slot.threshold !== null),
    )!;
    const slot = preset.effectSlots.find((s) => s.threshold !== null)!;
    const key = `voice:counter:${preset.ruleId}:${slot.slotId}:threshold`;
    const bindings = collectBindings(
      view({
        skillProfile: voicedProfile({
          selectedClass: "wind_knight",
          presetCounterVoiceConfigs: {
            [String(preset.ruleId)]: {
              [String(slot.slotId)]: { threshold: auto() },
            },
          },
        }),
      }),
    );
    const rules = compileVoiceRules(
      bindings,
      indexOf(bindings, { [key]: "P-c" }),
    );
    expect(rules).toEqual([
      {
        id: key,
        enabled: true,
        trigger: {
          subject: {
            kind: "counter",
            ruleId: preset.ruleId,
            slotId: slot.slotId,
          },
          event: { kind: "threshold" },
        },
        phraseId: "P-c",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
    ]);
  });

  it("overview lists frontend cues too, with resolved ids and tier variants", () => {
    const entries = listVoiceBindingOverview(fullView, index);
    expect(entries.map((e) => e.id)).toContain("voice:minimapCue:s3-raid:bomb");
    const cue = entries.find((e) => e.id === "voice:minimapCue:s3-raid:bomb")!;
    expect(cue).toMatchObject({
      subjectLabel: "voice.alerts.title",
      phraseId: "P-cue",
      navigateTo: "minimap",
      eventLabelKey: "voice.binding.event.onCast",
    });
    const lost = entries.find((e) => e.id === "voice:buff:101:lost")!;
    expect(lost.parts).toHaveLength(1);
    expect(lost.parts[0]!.phraseIds).toContain("P-lost-2");
    expect(lost.parts[0]!.phrases).toHaveLength(7);
    const mb = entries.find(
      (e) => e.id === "voice:monsterBuff:anySource:55:gained",
    )!;
    expect(mb.monsterBuffSourceScope).toBe("anySource");
    const alert = entries.find((e) => e.id === "voice:alert:matchReady")!;
    expect(alert).toMatchObject({ bundledFallback: true, language: "zhCn" });
  });
});

describe("monster skill bindings", () => {
  const monsterSkillView = (entries: { skillId: number; label: string }[]) =>
    view({
      monster: {
        monsterBuffPanels: [],
        selfAppliedMonitorAll: false,
        dbmAliases: {},
        entityDurationEntries: [],
        monsterSkillEntries: entries.map((entry) => ({
          ...entry,
          displayMs: 5_000,
        })),
        monsterSkillVoiceConfigs: { "101403": { onCast: auto() } },
        rosterSkillEntries: [],
      },
    });

  it("compiles an on-cast binding to a backend started rule named by its label", () => {
    const bindings = collectBindings(
      monsterSkillView([{ skillId: 101403, label: "下砸" }]),
    );
    expect(bindings.map((binding) => binding.ruleKey)).toEqual([
      "voice:monsterSkill:101403:onCast",
    ]);
    const index = indexOf(bindings, {
      "voice:monsterSkill:101403:onCast": "P-ms",
    });
    expect(compileVoiceRules(bindings, index)).toEqual([
      {
        id: "voice:monsterSkill:101403:onCast",
        enabled: true,
        trigger: {
          subject: { kind: "monsterSkill", skillId: 101403 },
          event: { kind: "started" },
        },
        phraseId: "P-ms",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
    ]);
    expect(phraseRequests(bindings).map((request) => request.text)).toEqual([
      "下砸",
    ]);
  });

  it("drops the binding once its watch entry is gone", () => {
    expect(collectBindings(monsterSkillView([]))).toEqual([]);
  });

  it.each([
    { delay: 5, counts: true, window: null },
    { delay: 6, counts: true, window: null },
    { delay: 6, counts: false, window: 0 },
    { delay: 4.5, counts: true, window: 500 },
  ])(
    "handles a $delay s delay with countdown=$counts",
    ({ delay, counts, window }) => {
      const settings = monsterSkillView([{ skillId: 101403, label: "Cast" }]);
      settings.monster.monsterSkillVoiceConfigs = {
        "101403": {
          onCast: { ...auto(), castDelaySeconds: delay, castCountdown: counts },
        },
      };
      const bindings = collectBindings(settings);
      const rules = compileVoiceRules(
        bindings,
        indexOf(bindings, { "voice:monsterSkill:101403:onCast": "P-ms" }),
      );
      if (window === null) {
        expect(rules).toEqual([]);
      } else {
        expect(rules.map((rule) => rule.trigger.event)).toEqual([
          {
            kind: "monsterSkillCast",
            delayMs: delay * 1000,
            countdownWindowMs: window,
          },
        ]);
        expect(rules[0]?.countdownFrom ?? 0).toBe(0);
      }
    },
  );

  it("schedules digits for the full remaining window independently of audio length", () => {
    const settings = monsterSkillView([{ skillId: 101403, label: "Cast" }]);
    settings.monster.monsterSkillVoiceConfigs = {
      "101403": {
        onCast: { ...auto(), castDelaySeconds: 1.5, castCountdown: true },
      },
    };
    const bindings = collectBindings(settings);
    const index = {
      [bindings[0]!.phrases[0]!.name]: {
        phraseId: "P-ms",
        text: "Cast",
        language: "zhCn" as const,
        hasAudio: true,
        durationMs: 750,
      },
    };
    expect(compileVoiceRules(bindings, index)).toMatchObject([
      {
        trigger: {
          event: {
            kind: "monsterSkillCast",
            delayMs: 1_500,
            countdownWindowMs: 3_500,
          },
        },
        countdownFrom: 3,
      },
    ]);
  });
});

describe("roster skill bindings", () => {
  const rosterSkillView = (entries: { skillId: number; label: string }[]) =>
    view({
      monster: {
        monsterBuffPanels: [],
        selfAppliedMonitorAll: false,
        dbmAliases: {},
        entityDurationEntries: [],
        monsterSkillEntries: [],
        rosterSkillEntries: entries,
        rosterSkillVoiceConfigs: { "101403": { onCast: auto() } },
      },
    });

  it("compiles an on-cast binding to a roster started rule named by its label", () => {
    const bindings = collectBindings(
      rosterSkillView([{ skillId: 101403, label: "下砸" }]),
    );
    expect(bindings.map((binding) => binding.ruleKey)).toEqual([
      "voice:rosterSkill:101403:onCast",
    ]);
    const index = indexOf(bindings, {
      "voice:rosterSkill:101403:onCast": "P-rs",
    });
    expect(compileVoiceRules(bindings, index)).toEqual([
      {
        id: "voice:rosterSkill:101403:onCast",
        enabled: true,
        trigger: {
          subject: { kind: "rosterSkill", skillId: 101403 },
          event: { kind: "started" },
        },
        phraseId: "P-rs",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
    ]);
    expect(phraseRequests(bindings).map((request) => request.text)).toEqual([
      "下砸",
    ]);
  });

  it("compiles a ready-in binding to a roster expiring rule that can count down", () => {
    const counting = view({
      monster: {
        monsterBuffPanels: [],
        selfAppliedMonitorAll: false,
        dbmAliases: {},
        entityDurationEntries: [],
        monsterSkillEntries: [],
        rosterSkillEntries: [{ skillId: 101403, label: "下砸" }],
        rosterSkillVoiceConfigs: {
          "101403": { readyIn: { ...expiring(3), countdown: true } },
        },
      },
    });
    const bindings = collectBindings(counting);
    expect(bindings.map((binding) => binding.ruleKey)).toEqual([
      "voice:rosterSkill:101403:readyIn",
    ]);
    expect(phraseRequests(bindings).map((request) => request.text)).toEqual([
      "下砸还有三秒就绪",
    ]);
    const index = indexOf(bindings, {
      "voice:rosterSkill:101403:readyIn": "P-ready",
    });
    expect(compileVoiceRules(bindings, index)).toEqual([
      {
        id: "voice:rosterSkill:101403:readyIn",
        enabled: true,
        trigger: {
          subject: { kind: "rosterSkill", skillId: 101403 },
          event: { kind: "expiringIn", secondsBefore: 3 },
        },
        phraseId: "P-ready",
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
        // The phrase has no known length, so the count starts at the top.
        countdownFrom: 3,
      },
    ]);
  });

  it("is not voiced by the monster-skill panel's entry of the same skill", () => {
    const shared = view({
      monster: {
        monsterBuffPanels: [],
        selfAppliedMonitorAll: false,
        dbmAliases: {},
        entityDurationEntries: [],
        monsterSkillEntries: [{ skillId: 101403, label: "", displayMs: 5_000 }],
        rosterSkillEntries: [],
        rosterSkillVoiceConfigs: { "101403": { onCast: auto() } },
      },
    });
    expect(collectBindings(shared)).toEqual([]);
  });
});

describe("leadTiming", () => {
  const timing = (
    switches: Partial<VoiceExpiringEventConfig>,
    durationMs: number,
    secondsBefore = 5,
  ) =>
    leadTiming(
      { ...expiring(secondsBefore), ...switches },
      secondsBefore,
      durationMs,
    );

  it("starts exactly on the mark and counts nothing by default", () => {
    expect(timing({}, 3_000)).toEqual({ leadAdvanceMs: 0, countdownFrom: 0 });
    // Events without a lead time have no timing at all.
    expect(leadTiming(auto(), 5, 3_000)).toEqual({
      leadAdvanceMs: 0,
      countdownFrom: 0,
    });
  });

  it("starts earlier by the audio's length to finish on the mark", () => {
    expect(timing({ finishBefore: true }, 3_000)).toEqual({
      leadAdvanceMs: 3_000,
      countdownFrom: 0,
    });
  });

  it("counts from the top once the phrase finished ahead of the mark", () => {
    expect(timing({ finishBefore: true, countdown: true }, 3_000)).toEqual({
      leadAdvanceMs: 3_200,
      countdownFrom: 5,
    });
    expect(
      timing({ finishBefore: true, countdown: true }, 3_000, 30),
    ).toMatchObject({ countdownFrom: 10 });
  });

  it("counts only the seconds left after a phrase that starts on the mark", () => {
    expect(timing({ countdown: true }, 3_000)).toEqual({
      leadAdvanceMs: 0,
      countdownFrom: 2,
    });
    expect(timing({ countdown: true }, 3_400)).toMatchObject({
      countdownFrom: 1,
    });
    // A phrase as long as the lead leaves nothing to count.
    expect(timing({ countdown: true }, 6_000)).toMatchObject({
      countdownFrom: 0,
    });
  });

  it("treats audio of unknown length as none", () => {
    expect(timing({ finishBefore: true, countdown: true }, 0)).toEqual({
      leadAdvanceMs: 0,
      countdownFrom: 5,
    });
  });
});

describe("per-tier rows", () => {
  const emptyMonster = {
    monsterBuffPanels: [],
    selfAppliedMonitorAll: false,
    dbmAliases: {},
    entityDurationEntries: [],
    monsterSkillEntries: [],
    rosterSkillEntries: [],
  };

  it("compiles tiers 0-4 to the base phrase's audio and tier 5 to its row", () => {
    const bindings = collectBindings(
      view({
        skillProfile: voicedProfile({
          selectedClass: "",
          buffVoiceConfigs: {
            "101": {
              gained: {
                ...custom("蒂娜来了"),
                tierRanges: [
                  {
                    fromTier: 0,
                    toTier: 4,
                    phrase: { source: "phrase", phraseId: "P-recorded" },
                  },
                  {
                    fromTier: 5,
                    toTier: 5,
                    phrase: { source: "custom", text: "满阶蒂娜" },
                  },
                ],
              },
            },
          },
        }),
      }),
    );
    const index = indexOf(bindings, {
      "voice:buff:101:gained": "P-base",
      "voice:buff:101:gained:tier5": "P-high",
    });
    const [rule] = compileVoiceRules(bindings, {
      ...index,
      library: {
        phraseId: "P-recorded",
        language: "jaJp",
        text: "音声",
        hasAudio: true,
      },
    });
    expect(rule).toMatchObject({
      languageByTier: { 0: "jaJp", 1: "jaJp", 2: "jaJp", 3: "jaJp", 4: "jaJp" },
      phraseId: "P-base",
      phraseIdByTier: {
        0: "P-recorded",
        1: "P-recorded",
        2: "P-recorded",
        3: "P-recorded",
        4: "P-recorded",
        5: "P-high",
      },
    });
    expect(phraseRequests(bindings).map((request) => request.text)).toEqual([
      "蒂娜来了",
      "满阶蒂娜",
    ]);
  });

  it("silences a configured tier until its audio exists", () => {
    const bindings = collectBindings(
      view({
        skillProfile: voicedProfile({
          selectedClass: "",
          buffVoiceConfigs: {
            "101": {
              lost: {
                ...auto(),
                tierRanges: [
                  {
                    fromTier: 5,
                    toTier: 5,
                    phrase: { source: "custom", text: "满阶没了" },
                  },
                ],
              },
            },
          },
        }),
      }),
    );
    const [rule] = compileVoiceRules(
      bindings,
      indexOf(bindings, { "voice:buff:101:lost": "P-base" }),
    );
    expect(rule!.phraseId).toBe("P-base");
    expect(rule!.phraseIdByTier).toEqual({ 5: "" });
  });

  it("compiles a teammate fantasy cast to a started rule with tier phrases", () => {
    const bindings = collectBindings(
      view({
        monster: {
          ...emptyMonster,
          fantasyAliases: { "3921": "时间" },
          teammateFantasyVoiceConfigs: {
            "3921": {
              cast: {
                ...auto(),
                tierRanges: [
                  {
                    fromTier: 5,
                    toTier: 5,
                    phrase: { source: "custom", text: "满阶时间" },
                  },
                ],
              },
            },
          },
        },
      }),
    );
    expect(bindings.map((binding) => binding.ruleKey)).toEqual([
      "voice:teammateFantasy:3921:cast",
    ]);
    expect(bindings[0]!.autoText).toBe("队友时间已释放");
    const index = indexOf(bindings, {
      "voice:teammateFantasy:3921:cast": "P-cast",
      "voice:teammateFantasy:3921:cast:tier5": "P-cast-5",
    });
    expect(compileVoiceRules(bindings, index)).toEqual([
      {
        id: "voice:teammateFantasy:3921:cast",
        enabled: true,
        trigger: {
          subject: { kind: "teammateFantasy", skillId: 3921 },
          event: { kind: "started" },
        },
        phraseId: "P-cast",
        phraseIdByTier: { 5: "P-cast-5" },
        priority: 0,
        language: "zhCn",
        cooldownMs: 2000,
      },
    ]);
  });
});
