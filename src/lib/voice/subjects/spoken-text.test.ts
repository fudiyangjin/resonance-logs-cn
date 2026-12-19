import { describe, expect, it } from "vitest";
import type { VoiceLanguage } from "$lib/bindings";
import { translateForLocale } from "$lib/i18n/index.svelte";
import { adapterFor } from "../registry";
import type {
  VoiceBindingSubject,
  VoiceBindingEventKind,
  VoiceBindingView,
} from "../subject-types";
import { formatTier, spokenSeconds, spokenStacks } from "../voice-language";
import { usesNameFallback } from "./name-fallback";

function view(): VoiceBindingView {
  return {
    skillProfile: {
      selectedClass: "wind_knight",
      monitoredBuffIds: [],
      buffPriorityIds: [],
      buffGroups: [],
    },
    monster: {
      monsterBuffPanels: [],
      selfAppliedMonitorAll: false,
      dbmAliases: { "30003101": "虚蚀印记" },
      entityDurationEntries: [
        {
          id: "e",
          monsterId: 179901,
          label: "T2",
          durationMs: 35_000,
          scope: "self",
        },
      ],
      monsterSkillEntries: [],
      rosterSkillEntries: [],
    },
    mechanicVoiceConfigs: {},
    alertConfigs: {},
    minimapCues: [
      {
        id: "s4-sky-end-raid.ritualLight",
        labelKey: "minimap.s4SkyEndRaid.ritualLight",
        autoTextKey: "voice.cue.s4SkyEndRaid.ritualLight",
      },
    ],
    buffAliases: {},
    buffComposites: [],
    defaultLanguage: "zhCn",
    locale: "zh-CN",
    t: (key) => translateForLocale("zh-CN", key),
  };
}

function render(
  state: VoiceBindingView,
  subject: VoiceBindingSubject,
  event: VoiceBindingEventKind,
  language: VoiceLanguage,
) {
  const spec = adapterFor(subject)
    .events(state, subject)
    .find((e) => e.eventKind === event);
  return spec!.autoText(2, undefined, language);
}

describe("automatic lines with a Chinese UI", () => {
  it("uses the target game tables and templates for buffs, casts and cooldowns", () => {
    const state = view();
    const buff = { kind: "buff", buffId: 2202740 } as const;
    expect(render(state, buff, "gained", "jaJp")).toBe("救護が発動");
    expect(render(state, buff, "expiring", "enUs")).toBe(
      "Rescue expires in two seconds",
    );
    expect(
      render(
        state,
        { kind: "monsterBuff", sourceScope: "anySource", buffId: 2202740 },
        "lost",
        "jaJp",
      ),
    ).toBe("対象の救護が終了");
    expect(
      render(state, { kind: "monsterSkill", skillId: 1405 }, "onCast", "jaJp"),
    ).toBe("烈風撃");
    expect(
      render(state, { kind: "rosterSkill", skillId: 1405 }, "readyIn", "enUs"),
    ).toBe("Gale Thrust ready in two seconds");
    expect(
      render(state, { kind: "skill", skillId: 1420 }, "ready", "enUs"),
    ).toBe("Windborne Grace ready");
    expect(
      render(state, { kind: "teammateFantasy", skillId: 3921 }, "cast", "jaJp"),
    ).toBe("味方がティナを発動");
    expect(adapterFor(buff).label(state, buff)).toBe("救护");
  });

  it("localizes preset counters, stored default DBM names, alerts, entities and minimap instructions", () => {
    const state = view();
    expect(
      render(
        state,
        { kind: "counterSlot", ruleId: 1, slotId: 1 },
        "threshold",
        "jaJp",
      ),
    ).toBe("超越発動回数が目標に到達");
    expect(
      render(state, { kind: "dbm", baseSkillId: 30003101 }, "expiring", "enUs"),
    ).toBe("Void Sigil in two seconds");
    expect(
      render(
        state,
        { kind: "gameAlert", alertKind: "matchReady" },
        "onCast",
        "jaJp",
      ),
    ).toBe("マッチしました");
    expect(
      render(
        state,
        { kind: "entity", monsterId: 179901, scope: "self" },
        "expiring",
        "enUs",
      ),
    ).toBe("T2 disappears in two seconds");
    expect(
      render(
        state,
        { kind: "minimapCue", cueId: "s4-sky-end-raid.ritualLight" },
        "onCast",
        "jaJp",
      ),
    ).toBe("あなたは光の玉です");
  });

  it("keeps aliases intact, including digits and fragments resembling old templates", () => {
    const state = view();
    state.buffAliases = { "2202740": "T2还有1秒失效" };
    state.monster.dbmAliases = { "30003101": "Burst 3" };
    state.monster.fantasyAliases = { "3921": "X1" };
    const buff = { kind: "buff", buffId: 2202740 } as const;
    expect(render(state, buff, "expiring", "zhCn")).toBe(
      "T2还有1秒失效还有两秒失效",
    );
    expect(render(state, buff, "stacks", "jaJp")).toBe(
      "T2还有1秒失效、二スタック",
    );
    expect(
      render(state, { kind: "dbm", baseSkillId: 30003101 }, "onCast", "jaJp"),
    ).toBe("Burst 3");
    expect(
      render(state, { kind: "teammateFantasy", skillId: 3921 }, "cast", "enUs"),
    ).toBe("Teammate cast X1");
  });
});

describe("missing game names", () => {
  it("checks the requested table even when Japanese and Chinese names match", () => {
    const state = view();
    const translated: VoiceBindingSubject[] = [
      { kind: "buff", buffId: 2032011 }, // 料理 in both tables
      { kind: "monsterSkill", skillId: 1422 }, // 破追
      { kind: "dbm", baseSkillId: 10140901 }, // 雪崩
      { kind: "teammateFantasy", skillId: 3956 }, // 炎角
      { kind: "skill", skillId: 1420 },
      { kind: "counterSlot", ruleId: 1, slotId: 1 },
    ];
    for (const subject of translated) {
      expect(usesNameFallback(subject, state, "jaJp")).toBe(false);
    }
    expect(
      usesNameFallback({ kind: "skill", skillId: 2147483646 }, state, "enUs"),
    ).toBe(true);
  });

  it("does not warn about user labels or aliases", () => {
    const state = view();
    const subjects: VoiceBindingSubject[] = [
      { kind: "buff", buffId: 2147483646 },
      { kind: "monsterBuff", buffId: 2147483646, sourceScope: "anySource" },
      { kind: "dbm", baseSkillId: 2147483646 },
      { kind: "rosterSkill", skillId: 2147483646 },
      { kind: "monsterSkill", skillId: 2147483646 },
      { kind: "teammateFantasy", skillId: 2147483646 },
    ];
    for (const subject of subjects) {
      expect(usesNameFallback(subject, state, "jaJp")).toBe(true);
      expect(usesNameFallback(subject, state, "zhCn")).toBe(false);
    }
    state.buffAliases = { "2147483646": "T2" };
    state.monster.dbmAliases = { "2147483646": "Burst" };
    state.monster.rosterSkillEntries = [
      { skillId: 2147483646, label: "Burst" },
    ];
    state.monster.monsterSkillEntries = [
      { skillId: 2147483646, label: "Burst", displayMs: 5000 },
    ];
    state.monster.fantasyAliases = { "2147483646": "Tina" };
    for (const subject of subjects) {
      expect(usesNameFallback(subject, state, "jaJp")).toBe(false);
    }
  });
});

describe("spoken template arguments", () => {
  it("renders seconds, stacks and tiers in the chosen language", () => {
    expect(spokenSeconds(1, "enUs")).toBe("one second");
    expect(spokenSeconds(12, "zhCn")).toBe("十二秒");
    expect(spokenSeconds(10, "jaJp")).toBe("十秒");
    expect(spokenStacks(1, "enUs")).toBe("one stack");
    expect(spokenStacks(102, "zhCn")).toBe("一百零二层");
    expect(spokenStacks(102, "jaJp")).toBe("百二スタック");
    expect(spokenStacks(123, "enUs")).toBe("one hundred twenty-three stacks");
    expect(formatTier(5, "zhCn")).toBe("5阶");
    expect(formatTier(5, "jaJp")).toBe("5階");
    expect(formatTier(5, "enUs")).toBe("Tier 5");
  });
});
