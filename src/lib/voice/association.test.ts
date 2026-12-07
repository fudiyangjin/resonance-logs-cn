import { buffPanelFixture } from "$lib/monster-buff-panels.fixture";
import { describe, expect, it } from "vitest";
import type {
  EntityDurationEntry,
  UserCounterRule,
  VoiceEventConfig,
  VoiceExpiringEventConfig,
} from "$lib/settings-store";
import { getBuffIdsByCategory } from "$lib/config/buff-name-table";
import { createDefaultBuffGroup } from "$lib/settings-store";
import { getCounterRules } from "$lib/skill-mappings";
import {
  counterSlotSupportsExpiry,
  counterSlotSupportsThreshold,
} from "$lib/voice-binding-counter";
import { pruneSkillBuffAlerts } from "$lib/buff-alert-association";
import {
  entityVoiceConfigFor,
  pruneAlertVoiceConfigs,
  pruneMechanicVoiceConfigs,
  pruneMonsterVoice,
  pruneSkillProfileVoice,
  skillBuffVoiceKeeper,
} from "./association";
import type {
  MonsterVoiceSlice,
  SkillProfileVoiceSlice,
} from "./subject-types";

const on: VoiceEventConfig = { enabled: true, phrase: { source: "auto" } };
const off: VoiceEventConfig = { enabled: false, phrase: { source: "auto" } };
const soon: VoiceExpiringEventConfig = { ...on, secondsBefore: 5 };
/** One slot with a target and no cooldown: only `threshold` applies. */
const userRuleDefinition: Pick<UserCounterRule, "sources" | "effectSlots"> = {
  sources: [{ skillCast: { skillBaseIds: [1714], increment: 25 } }],
  effectSlots: [
    {
      slotId: 1,
      threshold: 610,
      resetBuffId: 3050401,
      onBuffAdd: "freeze",
      onBuffChange: "noOp",
      onBuffRemove: "resetAndStartCount",
    },
  ],
};

function skillProfile(
  overrides: Partial<SkillProfileVoiceSlice> = {},
): SkillProfileVoiceSlice {
  return {
    selectedClass: "",
    monitoredBuffIds: [],
    buffPriorityIds: [],
    buffGroups: [],
    ...overrides,
  };
}

function monster(
  overrides: Partial<MonsterVoiceSlice> = {},
): MonsterVoiceSlice {
  return {
    monsterBuffPanels: [],
    selfAppliedMonitorAll: false,
    dbmAliases: {},
    entityDurationEntries: [],
    monsterSkillEntries: [],
    rosterSkillEntries: [],
    ...overrides,
  };
}

function entry(
  monsterId: number,
  overrides: Partial<EntityDurationEntry> = {},
): EntityDurationEntry {
  return {
    id: `e-${monsterId}`,
    monsterId,
    label: "",
    scope: "self",
    ...overrides,
  };
}

describe("pruneSkillProfileVoice", () => {
  it("keeps skill bindings: they form their own list", () => {
    // No cooldown HUD selection at all: voicing a skill does not need one.
    const profile = skillProfile({
      skillVoiceConfigs: { "1420": { cast: on }, "1421": { ready: off } },
    });
    expect(pruneSkillProfileVoice(profile, [])).toBe(profile);
  });

  it("keeps local buff bindings while any display area shows the buff", () => {
    const food = getBuffIdsByCategory("food")[0]!;
    const profile = skillProfile({
      monitoredBuffIds: [1],
      monitoredBuffCategories: ["food"],
      buffPriorityIds: [2],
      buffGroups: [{ ...createDefaultBuffGroup("A", 1), buffIds: [3] }],
      buffVoiceConfigs: {
        "1": { gained: on },
        "2": { lost: on },
        "3": { gained: off },
        [String(food)]: { gained: on },
      },
    });
    expect(pruneSkillProfileVoice(profile, [])).toBe(profile);
  });

  it("drops local buff bindings once the buff leaves every display area", () => {
    const pruned = pruneSkillProfileVoice(
      skillProfile({
        monitoredBuffIds: [1],
        buffVoiceConfigs: { "1": { gained: on }, "9": { gained: on } },
      }),
      [],
    );
    expect(Object.keys(pruned.buffVoiceConfigs ?? {})).toEqual(["1"]);
    expect(pruneSkillProfileVoice(pruned, [])).toBe(pruned);
  });

  describe("composite members", () => {
    const composites = [{ id: -5, memberIds: [11, 12] }];
    const memberVoice = {
      "11": { expiring: soon },
      "12": { gained: on },
    };

    it("keeps a member's binding while the profile shows its composite", () => {
      const profile = skillProfile({
        monitoredBuffIds: [-5],
        buffVoiceConfigs: memberVoice,
      });
      expect(pruneSkillProfileVoice(profile, composites)).toBe(profile);
      const shows = skillBuffVoiceKeeper(profile, composites);
      expect([11, 12, 13].map(shows)).toEqual([true, true, false]);
    });

    it("drops a member's binding once its composite is not shown or it leaves the composite", () => {
      const notShown = skillProfile({ buffVoiceConfigs: memberVoice });
      expect(
        pruneSkillProfileVoice(notShown, composites).buffVoiceConfigs,
      ).toEqual({});
      const shown = skillProfile({
        monitoredBuffIds: [-5],
        buffVoiceConfigs: memberVoice,
      });
      expect(
        Object.keys(
          pruneSkillProfileVoice(shown, [{ id: -5, memberIds: [12] }])
            .buffVoiceConfigs ?? {},
        ),
      ).toEqual(["12"]);
    });

    it("keeps no alert rule for a member shown only through its composite", () => {
      const rule = { thresholdSeconds: 3, highlightColor: "#f00", flash: true };
      const pruned = pruneSkillBuffAlerts({
        ...skillProfile({ monitoredBuffIds: [-5, 12] }),
        buffAlerts: { "-5": rule, "11": rule, "12": rule },
      });
      expect(Object.keys(pruned.buffAlerts ?? {}).sort()).toEqual(["-5", "12"]);
    });
  });

  it("keeps a stack ring buff's binding but no alert rule", () => {
    const rule = { thresholdSeconds: 3, highlightColor: "#f00", flash: true };
    const profile = skillProfile({
      selectedClass: "stormblade",
      buffVoiceConfigs: {
        "2200601": { gained: on },
        "2200602": { gained: on },
      },
    });
    expect(pruneSkillProfileVoice(profile, [])).toBe(profile);
    expect(
      [2200601, 2200602, 1].map(skillBuffVoiceKeeper(profile, [])),
    ).toEqual([true, true, false]);
    const pruned = pruneSkillBuffAlerts({
      ...profile,
      buffAlerts: { "2200601": rule, "2200602": rule },
    });
    expect(pruned.buffAlerts).toEqual({});
  });

  it("returns the profile itself when nothing is dissociated, and is idempotent", () => {
    const skillVoiceConfigs = { "1420": { cast: on } };
    const profile = skillProfile({ skillVoiceConfigs });
    expect(pruneSkillProfileVoice(profile, [])).toBe(profile);
    const pruned = pruneSkillProfileVoice(
      skillProfile({
        skillVoiceConfigs,
        presetCounterVoiceConfigs: { "999999": { "1": { threshold: on } } },
      }),
      [],
    );
    expect(pruned.presetCounterVoiceConfigs).toEqual({});
    expect(pruned.skillVoiceConfigs).toBe(skillVoiceConfigs);
    expect(pruneSkillProfileVoice(pruned, [])).toBe(pruned);
  });

  it("keeps preset counter bindings only for resolvable slots and applicable events", () => {
    const preset = getCounterRules().find((rule) =>
      rule.effectSlots.some(
        (slot) =>
          counterSlotSupportsThreshold(slot) &&
          !counterSlotSupportsExpiry(slot),
      ),
    )!;
    const slot = preset.effectSlots.find(
      (candidate) =>
        counterSlotSupportsThreshold(candidate) &&
        !counterSlotSupportsExpiry(candidate),
    )!;
    const presetCounterVoiceConfigs = {
      [String(preset.ruleId)]: {
        [String(slot.slotId)]: { threshold: on, expiring: soon },
        "99": { threshold: on },
      },
      "999999": { "1": { threshold: on } },
    };
    const profile = skillProfile({ presetCounterVoiceConfigs });
    expect(
      pruneSkillProfileVoice(profile, []).presetCounterVoiceConfigs,
    ).toEqual({
      [String(preset.ruleId)]: { [String(slot.slotId)]: { threshold: on } },
    });

    // A user rule with the preset's id replaces it: the preset binding goes.
    const overridden = skillProfile({
      presetCounterVoiceConfigs,
      userCounterRules: [
        {
          ruleId: preset.ruleId,
          name: "mine",
          ...userRuleDefinition,
        },
      ],
    });
    expect(
      pruneSkillProfileVoice(overridden, []).presetCounterVoiceConfigs,
    ).toEqual({});
  });

  it("prunes user counter rule voice but keeps the rule", () => {
    const rule = {
      ruleId: 10001,
      name: "mine",
      ...userRuleDefinition,
      voice: {
        "1": { threshold: on, expiring: soon },
        "2": { threshold: on },
      },
    };
    const pruned = pruneSkillProfileVoice(
      skillProfile({ userCounterRules: [rule] }),
      [],
    );
    expect(pruned.userCounterRules).toEqual([
      { ...rule, voice: { "1": { threshold: on } } },
    ]);
  });
});

describe("pruneMonsterVoice", () => {
  it("keeps target-buff bindings only while a monitor list holds the buff", () => {
    const configs = {
      "1": { gained: on },
      "2": { lost: on },
      "3": { gained: on },
    };
    const slice = monster({
      monsterBuffPanels: buffPanelFixture([1], [2]),
      monsterBuffVoiceConfigs: configs,
    });
    expect(pruneMonsterVoice(slice).monsterBuffVoiceConfigs).toEqual({
      "1": { gained: on },
      "2": { lost: on },
    });
    const all = monster({
      selfAppliedMonitorAll: true,
      monsterBuffVoiceConfigs: configs,
    });
    expect(pruneMonsterVoice(all)).toBe(all);
  });

  it("keeps DBM bindings only for listed DBM entries", () => {
    const slice = monster({
      dbmAliases: { "8801": "大招", "8802": "  " },
      dbmVoiceConfigs: {
        "8801": { onCast: on },
        "8802": { onCast: on },
        "8803": { expiring: soon },
      },
    });
    expect(pruneMonsterVoice(slice).dbmVoiceConfigs).toEqual({
      "8801": { onCast: on },
    });
  });

  it("re-keys entity bindings by monster id and drops events the entry lacks", () => {
    const slice = monster({
      entityDurationEntries: [
        entry(179901, { scope: "any" }),
        entry(179902, { durationMs: 5_000 }),
      ],
      entityVoiceConfigs: {
        "179901:self": { appeared: on, expiring: soon },
        "179902": { expiring: soon },
        "179903": { gone: on },
      },
    });
    expect(pruneMonsterVoice(slice).entityVoiceConfigs).toEqual({
      "179901": { appeared: on },
      "179902": { expiring: soon },
    });
    const pruned = pruneMonsterVoice(slice);
    expect(pruneMonsterVoice(pruned)).toBe(pruned);
  });

  it("keeps monster skill bindings only for listed watch entries", () => {
    const slice = monster({
      monsterSkillEntries: [{ skillId: 101403, label: "", displayMs: 5_000 }],
      monsterSkillVoiceConfigs: {
        "101403": { onCast: on },
        "101404": { onCast: on },
      },
    });
    const pruned = pruneMonsterVoice(slice);
    expect(pruned.monsterSkillVoiceConfigs).toEqual({
      "101403": { onCast: on },
    });
    expect(pruneMonsterVoice(pruned)).toBe(pruned);
  });

  it("keeps roster skill bindings only for the roster's own watch list", () => {
    const slice = monster({
      // The monster-skill panel's entry does not keep a roster binding.
      monsterSkillEntries: [{ skillId: 101404, label: "", displayMs: 5_000 }],
      rosterSkillEntries: [{ skillId: 101403, label: "" }],
      rosterSkillVoiceConfigs: {
        "101403": { onCast: on },
        "101404": { onCast: on },
      },
    });
    const pruned = pruneMonsterVoice(slice);
    expect(pruned.rosterSkillVoiceConfigs).toEqual({
      "101403": { onCast: on },
    });
    expect(pruneMonsterVoice(pruned)).toBe(pruned);
  });

  it("returns the slice itself when every binding still has its subject", () => {
    const slice = monster({
      monsterBuffPanels: buffPanelFixture([1]),
      dbmAliases: { "8801": "大招" },
      entityDurationEntries: [entry(179901)],
      monsterBuffVoiceConfigs: { "1": { gained: on } },
      dbmVoiceConfigs: { "8801": { onCast: on } },
      entityVoiceConfigs: { "179901": { appeared: on } },
    });
    expect(pruneMonsterVoice(slice)).toBe(slice);
    expect(pruneMonsterVoice(monster())).toEqual(monster());
  });

  it("tolerates persisted slices with missing lists", () => {
    const broken = {
      monsterBuffVoiceConfigs: { "1": { gained: on } },
    } as unknown as MonsterVoiceSlice;
    expect(pruneMonsterVoice(broken).monsterBuffVoiceConfigs).toEqual({});
  });
});

describe("entityVoiceConfigFor", () => {
  it("prefers the canonical key, then the entry's own scope, then any scope", () => {
    const self = { appeared: on };
    const any = { gone: on };
    const canonical = { expiring: soon };
    expect(
      entityVoiceConfigFor(
        { "7:any": any, "7:self": self, "7": canonical },
        entry(7),
      ),
    ).toBe(canonical);
    expect(
      entityVoiceConfigFor({ "7:any": any, "7:self": self }, entry(7)),
    ).toBe(self);
    expect(entityVoiceConfigFor({ "7:any": any }, entry(7))).toBe(any);
    expect(entityVoiceConfigFor({ "8": canonical }, entry(7))).toBeUndefined();
  });
});

describe("global bindings", () => {
  it("keeps minimap cue bindings of registered cues only", () => {
    const configs = { "s3-raid:bomb": on, "gone:cue": on };
    expect(
      pruneMechanicVoiceConfigs(configs, new Set(["s3-raid:bomb"])),
    ).toEqual({ "s3-raid:bomb": on });
    expect(
      pruneMechanicVoiceConfigs(configs, new Set(Object.keys(configs))),
    ).toBe(configs);
  });

  it("keeps alert bindings of existing alert kinds only", () => {
    expect(
      pruneAlertVoiceConfigs({
        matchReady: on,
        removedKind: on,
      } as unknown as Parameters<typeof pruneAlertVoiceConfigs>[0]),
    ).toEqual({ matchReady: on });
  });
});
