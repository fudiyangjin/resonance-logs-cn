import { describe, expect, it } from "vitest";
import {
  createDefaultBuffGroup,
  createDefaultLiveMeterProfileData,
  createDefaultMonsterMonitorProfile,
  createDefaultOverlayTextStyle,
  createDefaultSkillMonitorProfile,
  createReferenceLiveMeterProfileData,
  omitProfileId,
  resolveVoicePriority,
} from "./settings-store";
import { parseLoadoutExport } from "./loadout-import";
import { normalizeRosterPanelStyle } from "./skill-monitor-normalize";

function validExport(): Record<string, unknown> {
  return {
    kind: "resonance-logs-loadout",
    version: 2,
    name: "Test",
    skillProfile: omitProfileId(createDefaultSkillMonitorProfile("Test")),
    monsterProfile: omitProfileId(createDefaultMonsterMonitorProfile("Test")),
  };
}

describe("parseLoadoutExport", () => {
  it("accepts and normalizes a valid version 2 export", () => {
    const result = parseLoadoutExport(validExport());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.version).toBe(2);
    expect(result.output.skillProfile.selectedClass).toBe("wind_knight");
  });

  it("rejects duplicate panel IDs and ambiguous buff ownership", () => {
    const data = validExport();
    const profile = createDefaultMonsterMonitorProfile();
    data["monsterProfile"] = profile;
    const panel = profile.monsterBuffPanels[0]!;
    profile.monsterBuffPanels.push({ ...panel });
    expect(parseLoadoutExport(data).success).toBe(false);
    profile.monsterBuffPanels[1]!.id = "another";
    panel.entries.push({ buffId: 12, scope: "self" });
    expect(parseLoadoutExport(data).success).toBe(false);
  });

  it("rejects missing and future versions", () => {
    const missing = validExport();
    delete missing["version"];
    expect(parseLoadoutExport(missing).success).toBe(false);

    const future = { ...validExport(), version: 3 };
    expect(parseLoadoutExport(future).success).toBe(false);
  });

  it("rejects missing required profile fields", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    delete skill["monitoredSkillIds"];
    expect(parseLoadoutExport(data).success).toBe(false);
  });

  it("rejects invalid nested values and non-finite ids", () => {
    const nested = validExport();
    const monster = nested["monsterProfile"] as Record<string, unknown>;
    monster["overlayPositions"] = { monsterBuffPanel: { x: "bad", y: 0 } };
    expect(parseLoadoutExport(nested).success).toBe(false);

    const ids = validExport();
    const skill = ids["skillProfile"] as Record<string, unknown>;
    skill["monitoredSkillIds"] = [Number.NaN];
    expect(parseLoadoutExport(ids).success).toBe(false);

    const infinite = validExport();
    const infiniteMonster = infinite["monsterProfile"] as Record<
      string,
      unknown
    >;
    infiniteMonster["hateListMaxDisplay"] = Number.POSITIVE_INFINITY;
    expect(parseLoadoutExport(infinite).success).toBe(false);
  });

  it("strips unknown fields and fills optional defaults", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    delete skill["buffVoiceConfigs"];
    skill["untrusted"] = "discard me";
    const overlayPositions = skill["overlayPositions"] as Record<
      string,
      unknown
    >;
    overlayPositions["untrusted"] = { x: 1, y: 2 };

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.skillProfile.buffVoiceConfigs).toEqual({});
    expect("untrusted" in result.output.skillProfile).toBe(false);
    expect("untrusted" in result.output.skillProfile.overlayPositions).toBe(
      false,
    );
  });

  it("rejects invalid enums and dynamic record keys", () => {
    const invalidEnum = validExport();
    const enumSkill = invalidEnum["skillProfile"] as Record<string, unknown>;
    enumSkill["buffDisplayMode"] = "automatic";
    expect(parseLoadoutExport(invalidEnum).success).toBe(false);

    const invalidRecord = validExport();
    const recordSkill = invalidRecord["skillProfile"] as Record<
      string,
      unknown
    >;
    const overlaySizes = recordSkill["overlaySizes"] as Record<string, unknown>;
    overlaySizes["iconBuffSizes"] = { invalid: 1 };
    expect(parseLoadoutExport(invalidRecord).success).toBe(false);
  });

  it("rejects invalid custom-panel and monitor-all group entries", () => {
    const customPanel = validExport();
    const skill = customPanel["skillProfile"] as Record<string, unknown>;
    skill["customPanelGroups"] = [
      {
        id: "panel",
        name: "Panel",
        kind: "manual",
        entries: [
          {
            id: "entry",
            sourceType: "buff",
            sourceId: "not-a-number",
            label: "Broken",
            format: "timer",
          },
        ],
        position: { x: 0, y: 0 },
        scale: 1,
        style: {
          gap: 1,
          columnGap: 1,
          fontSize: 12,
          nameColor: "#fff",
          valueColor: "#fff",
          progressColor: "#fff",
          progressOpacity: 1,
          textShadowEnabled: true,
          backgroundEnabled: false,
          backgroundOpacity: 0,
        },
      },
    ];
    expect(parseLoadoutExport(customPanel).success).toBe(false);

    const monitorAll = validExport();
    const monitorSkill = monitorAll["skillProfile"] as Record<string, unknown>;
    monitorSkill["individualMonitorAllGroup"] = { monitorAll: true };
    expect(parseLoadoutExport(monitorAll).success).toBe(false);
  });

  it("rejects malformed nested voice bindings and record values", () => {
    const voice = validExport();
    const skill = voice["skillProfile"] as Record<string, unknown>;
    skill["buffVoiceConfigs"] = {
      "101": { gained: { enabled: true, phrase: { source: "custom" } } },
    };
    expect(parseLoadoutExport(voice).success).toBe(false);

    const aliases = validExport();
    const monster = aliases["monsterProfile"] as Record<string, unknown>;
    monster["fantasyAliases"] = { "3925": 123 };
    expect(parseLoadoutExport(aliases).success).toBe(false);
  });

  it("converts a fantasy whitelist exported before schema nine", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    delete monster["fantasyWhitelistSkillIds"];
    delete monster["fantasyAliases"];
    monster["fantasyWhitelistMonsterIds"] = [3000069, 3000025];
    monster["fantasyMonsterAliases"] = { "3000025": "盾" };

    const result = parseLoadoutExport(data);
    if (!result.success) throw new Error(result.issues.join("\n"));
    const profile = result.output.monsterProfile;
    expect(profile.fantasyWhitelistSkillIds).toEqual([3942, 3971]);
    expect(profile.fantasyAliases).toEqual({ "3942": "盾" });
    expect(profile).not.toHaveProperty("fantasyWhitelistMonsterIds");
    expect(profile).not.toHaveProperty("fantasyMonsterAliases");
  });

  it("preserves supported optional nested fields", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["inlineBuffEntries"] = [
      {
        id: "counter",
        sourceType: "counter",
        sourceId: 101,
        counterSlotId: 2,
        hideWhenZero: true,
        label: "Counter",
        format: "timer",
      },
    ];
    skill["userCounterRules"] = [
      {
        ruleId: 101,
        name: "Rule",
        sources: [{ skillCast: { skillBaseIds: [1714], increment: 25 } }],
        effectSlots: [
          {
            slotId: 2,
            threshold: 610,
            resetBuffId: 3050401,
            onBuffAdd: "freeze",
            onBuffChange: "noOp",
            onBuffRemove: "resetAndStartCount",
          },
        ],
        voice: {
          "2": {
            threshold: { enabled: true, phrase: { source: "auto" } },
          },
        },
      },
    ];

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.skillProfile.inlineBuffEntries?.[0]).toMatchObject({
      counterSlotId: 2,
      hideWhenZero: true,
    });
    expect(
      result.output.skillProfile.userCounterRules?.[0]?.voice?.["2"]?.threshold
        ?.enabled,
    ).toBe(true);
    expect(parseLoadoutExport(result.output).success).toBe(true);
  });

  it("drops template-picker counter rules and their panel entries", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["inlineBuffEntries"] = [
      {
        id: "legacy",
        sourceType: "counter",
        sourceId: 101,
        counterSlotId: 1,
        label: "Legacy",
        format: "timer",
      },
      {
        id: "preset",
        sourceType: "counter",
        sourceId: 4,
        counterSlotId: 1,
        label: "Preset",
        format: "timer",
      },
    ];
    skill["userCounterRules"] = [
      {
        ruleId: 101,
        name: "Legacy",
        sourceRefs: ["stormablade_x1"],
        slotRefs: ["stormablade_x1"],
      },
    ];

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.skillProfile.userCounterRules).toEqual([]);
    expect(
      result.output.skillProfile.inlineBuffEntries?.map((entry) => entry.id),
    ).toEqual(["preset"]);
  });

  it("rejects a counter rule with an unknown slot field", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["userCounterRules"] = [
      {
        ruleId: 101,
        name: "Typo",
        sources: [],
        effectSlots: [
          {
            slotId: 1,
            threshold: null,
            resetBuffId: 3050401,
            freezeDurationMS: 1000,
          },
        ],
      },
    ];
    expect(parseLoadoutExport(data).success).toBe(false);
  });

  it("reads explicit tier languages and upgrades the old HTTP language field", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["buffVoiceConfigs"] = {
      "101": {
        gained: {
          enabled: true,
          phrase: { source: "custom", text: "注意", httpLanguage: "jaJp" },
          tierRanges: [
            {
              fromTier: 1,
              toTier: 2,
              phrase: { source: "auto", language: "enUs" },
            },
          ],
        },
      },
    };
    const parsed = parseLoadoutExport(data);
    if (!parsed.success) throw new Error("voice import failed");
    const gained = parsed.output.skillProfile.buffVoiceConfigs?.["101"]?.gained;
    expect(gained?.phrase).toEqual({
      source: "custom",
      text: "注意",
      language: "jaJp",
    });
    expect(gained?.tierRanges?.[0]?.phrase).toEqual({
      source: "auto",
      language: "enUs",
    });
  });

  it("round-trips valid buff, counter, monster, and DBM voice bindings", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["buffVoiceConfigs"] = {
      "101": {
        gained: {
          enabled: true,
          phrase: { source: "custom", text: "Ready" },
          priority: 150,
        },
        expiring: {
          enabled: true,
          phrase: { source: "phrase", phraseId: "phrase-1" },
          priority: 200,
          secondsBefore: 2.5,
        },
      },
    };
    skill["presetCounterVoiceConfigs"] = {
      "201": {
        "1": {
          expiring: {
            enabled: true,
            phrase: { source: "auto" },
            priority: 50,
            secondsBefore: 3,
          },
        },
      },
    };
    const monster = data["monsterProfile"] as Record<string, unknown>;
    monster["dbmVoiceConfigs"] = {
      "301": {
        onCast: {
          enabled: true,
          phrase: { source: "phrase", phraseId: "phrase-2" },
          priority: 100,
        },
      },
    };
    monster["monsterBuffVoiceConfigs"] = {
      "401": {
        lost: {
          enabled: true,
          phrase: { source: "custom", text: "Gone" },
          priority: 150,
        },
      },
    };

    const parsed = parseLoadoutExport(data);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(
      parsed.output.skillProfile.buffVoiceConfigs?.["101"]?.gained?.priority,
    ).toBe(150);
    expect(
      parsed.output.monsterProfile.dbmVoiceConfigs?.["301"]?.onCast?.priority,
    ).toBe(100);
    const roundTrip = parseLoadoutExport(
      JSON.parse(JSON.stringify(parsed.output)),
    );
    expect(roundTrip).toEqual(parsed);
  });

  describe("entity voice binding keys", () => {
    const on = { enabled: true, phrase: { source: "auto" } };

    function withEntityVoice(
      entityVoiceConfigs: Record<string, unknown>,
    ): Record<string, unknown> {
      const data = validExport();
      const monster = data["monsterProfile"] as Record<string, unknown>;
      monster["entityDurationEntries"] = [
        { id: "e", monsterId: 179903, label: "", scope: "self" },
      ];
      monster["entityVoiceConfigs"] = entityVoiceConfigs;
      return data;
    }

    it("accepts the canonical monster-id key the app exports", () => {
      const parsed = parseLoadoutExport(
        withEntityVoice({ "179903": { appeared: on } }),
      );
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;
      expect(parsed.output.monsterProfile.entityVoiceConfigs).toEqual({
        "179903": { appeared: on },
      });
    });

    it.each(["179903:self", "179903:any"])(
      "accepts the pre-rekey key %s",
      (key) => {
        expect(
          parseLoadoutExport(withEntityVoice({ [key]: { appeared: on } }))
            .success,
        ).toBe(true);
      },
    );

    it.each(["abc", "179903:foo", "0", ":self"])(
      "rejects the malformed key %s with its field path",
      (key) => {
        const parsed = parseLoadoutExport(
          withEntityVoice({ [key]: { appeared: on } }),
        );
        expect(parsed.success).toBe(false);
        if (parsed.success) return;
        expect(
          parsed.issues.some((issue) =>
            issue.startsWith("monsterProfile.entityVoiceConfigs"),
          ),
        ).toBe(true);
      },
    );
  });

  it("keeps omitted voice priorities compatible and resolves them as lowest", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["buffVoiceConfigs"] = {
      "101": {
        gained: {
          enabled: true,
          phrase: { source: "auto" },
        },
      },
    };

    const parsed = parseLoadoutExport(data);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const priority =
      parsed.output.skillProfile.buffVoiceConfigs?.["101"]?.gained?.priority;
    expect(priority).toBeUndefined();
    expect(resolveVoicePriority(priority)).toBe(0);
    expect(resolveVoicePriority(-10)).toBe(0);
    expect(resolveVoicePriority(999)).toBe(255);
  });

  it("gives exports without a live profile the reference look", () => {
    // Older exports predate live profiles entirely; the missing profile is a
    // brand-new one, so it starts from the reference template.
    const result = parseLoadoutExport(validExport());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.liveProfile).toEqual({
      ...createReferenceLiveMeterProfileData(),
      name: "",
    });
  });

  it("backfills missing live profile sections with neutral defaults", () => {
    // A present-but-old live profile keeps its own look: sections it lacks
    // come from the neutral defaults, never from the reference template.
    const data = validExport();
    const { challengeWatch, appearance, history, columnLabels, ...legacy } =
      createDefaultLiveMeterProfileData();
    void challengeWatch;
    void appearance;
    void history;
    void columnLabels;
    data["liveProfile"] = { ...legacy, name: "" };
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const defaults = createDefaultLiveMeterProfileData();
    expect(result.output.liveProfile.challengeWatch).toEqual(
      defaults.challengeWatch,
    );
    expect(result.output.liveProfile.appearance).toEqual(defaults.appearance);
    expect(result.output.liveProfile.history).toEqual(defaults.history);
    expect(result.output.liveProfile.columnLabels).toEqual(
      defaults.columnLabels,
    );
    expect(result.output.liveProfile.general.showFantasyCastIcons).toBe(false);
  });

  it("preserves explicit live profile scoped settings", () => {
    const data = validExport();
    const profile = omitProfileId({
      ...createDefaultLiveMeterProfileData(),
      id: "unused",
      name: "Live",
    });
    profile.general.showFantasyCastIcons = true;
    profile.challengeWatch = {
      groups: [
        { id: "g1", name: "Mine", presetId: null, damageIds: [123, 456] },
      ],
    };
    profile.appearance = {
      ...profile.appearance,
      classColors: { Warrior: "#abcdef" },
      useClassSpecColors: true,
    };
    profile.history.general.timelineLaneH = 72;
    profile.history.dpsPlayers.critRate = true;
    profile.columnLabels.live.players.first = "Party";
    profile.columnLabels.history.skills.columns.dps = "每秒";
    data["liveProfile"] = {
      ...profile,
    };

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.liveProfile.challengeWatch).toEqual({
      groups: [
        { id: "g1", name: "Mine", presetId: null, damageIds: [123, 456] },
      ],
    });
    expect(result.output.liveProfile.appearance.classColors).toEqual({
      Warrior: "#abcdef",
    });
    expect(result.output.liveProfile.appearance.useClassSpecColors).toBe(true);
    expect(result.output.liveProfile.general.showFantasyCastIcons).toBe(true);
    expect(result.output.liveProfile.history.general.timelineLaneH).toBe(72);
    expect(result.output.liveProfile.history.dpsPlayers.critRate).toBe(true);
    expect(result.output.liveProfile.columnLabels.live.players.first).toBe(
      "Party",
    );
    expect(
      result.output.liveProfile.columnLabels.history.skills.columns.dps,
    ).toBe("每秒");
    expect(parseLoadoutExport(result.output).success).toBe(true);
  });

  it("defaults and sanitizes the excluded damage monsters", () => {
    const legacy = validExport();
    const legacyProfile = omitProfileId({
      ...createDefaultLiveMeterProfileData(),
      id: "unused",
      name: "Legacy",
    });
    delete (legacyProfile.general as Partial<typeof legacyProfile.general>)
      .excludedDamageMonsterIds;
    legacy["liveProfile"] = legacyProfile;
    const legacyResult = parseLoadoutExport(legacy);
    expect(legacyResult.success).toBe(true);
    if (!legacyResult.success) return;
    expect(
      legacyResult.output.liveProfile.general.excludedDamageMonsterIds,
    ).toEqual([]);

    const dirty = validExport();
    const dirtyProfile = omitProfileId({
      ...createDefaultLiveMeterProfileData(),
      id: "unused",
      name: "Dirty",
    });
    (dirtyProfile.general as unknown as Record<string, unknown>)[
      "excludedDamageMonsterIds"
    ] = [3_000_090, -1, "115", 3_000_090, 1.5, 115];
    dirty["liveProfile"] = dirtyProfile;
    const dirtyResult = parseLoadoutExport(dirty);
    expect(dirtyResult.success).toBe(true);
    if (!dirtyResult.success) return;
    expect(
      dirtyResult.output.liveProfile.general.excludedDamageMonsterIds,
    ).toEqual([3_000_090, 115]);
    expect(parseLoadoutExport(dirtyResult.output).success).toBe(true);
  });

  it("converts a legacy flat forbidden-damage list into challenge groups", () => {
    const data = validExport();
    const profile = omitProfileId({
      ...createDefaultLiveMeterProfileData(),
      id: "unused",
      name: "Live",
    });
    data["liveProfile"] = {
      ...profile,
      challengeWatch: { forbiddenDamageIds: [110098130103, 123, 123, -1] },
    };

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.liveProfile.challengeWatch).toEqual({
      groups: [
        {
          id: "preset:n17-fuyoupao",
          name: "",
          presetId: "n17-fuyoupao",
          damageIds: [110098130103],
        },
        { id: "legacy", name: "", presetId: null, damageIds: [123] },
      ],
    });
  });

  it("accepts a legacy export predating the overlay text-style toggles", () => {
    // Reproduces the shape of exports taken from installs that were never
    // fully migrated to the current schema: `overlaySizes.panelAttrTextStyle`
    // is entirely missing, and every panel style that already exists is
    // missing its `textShadowEnabled`/`backgroundEnabled`/`backgroundOpacity`
    // trio (added after those styles were introduced).
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;

    const overlaySizes = skill["overlaySizes"] as Record<string, unknown>;
    delete overlaySizes["panelAttrTextStyle"];

    const textBuffPanelStyle = skill["textBuffPanelStyle"] as Record<
      string,
      unknown
    >;
    delete textBuffPanelStyle["textShadowEnabled"];
    delete textBuffPanelStyle["backgroundEnabled"];
    delete textBuffPanelStyle["backgroundOpacity"];

    // `customPanelStyle` is optional/legacy and may be entirely absent on an
    // old export, but when present it can also predate these fields.
    skill["customPanelStyle"] = {
      gap: 6,
      columnGap: 12,
      fontSize: 14,
      nameColor: "#ffffff",
      valueColor: "#ffffff",
      progressColor: "#ffffff",
      progressOpacity: 0.4,
    };

    skill["customPanelGroups"] = [
      {
        id: "group",
        name: "Group",
        kind: "manual",
        entries: [],
        position: { x: 0, y: 0 },
        scale: 1,
        style: {
          gap: 6,
          columnGap: 12,
          fontSize: 14,
          nameColor: "#ffffff",
          valueColor: "#ffffff",
          progressColor: "#ffffff",
          progressOpacity: 0.4,
        },
      },
    ];

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const textStyleDefaults = createDefaultOverlayTextStyle();
    // A missing attribute-panel style is the default one, following the
    // page's default text style.
    expect(result.output.skillProfile.overlaySizes.panelAttrTextStyle).toEqual({
      ...textStyleDefaults,
      followBase: true,
    });
    expect(result.output.skillProfile.customPanelStyle).toMatchObject(
      textStyleDefaults,
    );
    expect(result.output.skillProfile.textBuffPanelStyle).toMatchObject(
      textStyleDefaults,
    );
    expect(
      result.output.skillProfile.customPanelGroups?.[0]?.style,
    ).toMatchObject(textStyleDefaults);
  });

  it("folds the group priorities of an export from before schema twelve", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["buffPriorityIds"] = [5];
    skill["buffGroups"] = [
      {
        ...createDefaultBuffGroup("A", 1),
        id: "a",
        buffIds: [1, 2],
        priorityBuffIds: [2, 5],
      },
    ];
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.skillProfile.buffPriorityIds).toEqual([5, 2]);
    expect(result.output.skillProfile.buffGroups[0]).not.toHaveProperty(
      "priorityBuffIds",
    );
  });

  it("maps legacy duration skills onto entity-duration entries", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["monitoredSkillDurationIds"] = [1719];
    const monster = data["monsterProfile"] as Record<string, unknown>;
    delete monster["entityDurationEntries"];
    delete monster["entityDurationPanelStyle"];

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect("monitoredSkillDurationIds" in result.output.skillProfile).toBe(
      false,
    );
    expect(result.output.monsterProfile.entityDurationEntries).toHaveLength(1);
    expect(result.output.monsterProfile.entityDurationEntries[0]).toMatchObject(
      { monsterId: 179903, durationMs: 35000, scope: "self" },
    );
    expect(result.output.monsterProfile.entityDurationPanelStyle).toBeTruthy();
  });

  it("normalizes imported entity-duration entries", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    monster["entityDurationEntries"] = [
      {
        monsterId: 5,
        label: " a ",
        scope: "any",
        durationMs: 1,
        merge: true,
        hidden: true,
      },
      { monsterId: 5, label: "dup" },
      { id: "x", monsterId: 6, label: "b" },
    ];
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const entries = result.output.monsterProfile.entityDurationEntries;
    expect(entries.map((entry) => entry.monsterId)).toEqual([5, 6]);
    expect(entries[0]).toMatchObject({
      label: "a",
      scope: "any",
      durationMs: 100,
      merge: true,
      hidden: true,
    });
    expect("durationMs" in entries[1]!).toBe(false);
    expect("merge" in entries[1]!).toBe(false);
    expect("hidden" in entries[1]!).toBe(false);
  });

  it("reads monster cast voice settings with and without countdown options", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    const legacy = { enabled: true, phrase: { source: "auto" } };
    const counted = { ...legacy, castDelaySeconds: 1.5, castCountdown: true };
    monster["monsterSkillVoiceConfigs"] = {
      "7": { onCast: legacy },
      "8": { onCast: counted },
    };
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const bindings = result.output.monsterProfile.monsterSkillVoiceConfigs;
    expect(bindings?.["7"]?.onCast).toMatchObject(legacy);
    expect(bindings?.["7"]?.onCast?.castCountdown).toBeUndefined();
    expect(bindings?.["8"]?.onCast).toMatchObject(counted);
  });

  it("keeps the countdown and hidden flags of imported monster-skill entries", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    monster["monsterSkillEntries"] = [
      {
        skillId: 7,
        label: "a",
        displayMs: 8000,
        countdown: true,
        hidden: true,
      },
      { skillId: 8, label: "b", displayMs: 3000 },
    ];
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const entries = result.output.monsterProfile.monsterSkillEntries;
    expect(entries[0]).toEqual({
      skillId: 7,
      label: "a",
      displayMs: 8000,
      countdown: true,
      hidden: true,
    });
    expect("countdown" in entries[1]!).toBe(false);
  });

  it("keeps the battle roster options, panels and styles of a monster profile", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    monster["roster"] = {
      normalRows: 8,
      tankMode: true,
    };
    monster["overlayVisibility"] = {
      ...(monster["overlayVisibility"] as Record<string, unknown>),
      showRosterPanel: true,
    };
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const profile = result.output.monsterProfile;
    expect(profile.roster).toEqual({
      normalRows: 8,
      hpSortDirection: "desc",
      tankMode: true,
      notAttackingMeFirst: false,
      showHpValue: false,
      showDistance: false,
    });
    expect(profile.overlayVisibility.showRosterPanel).toBe(true);
    expect(profile.rosterPanelStyle).toBeTruthy();
    // The block list is global, never part of a profile.
    expect("rosterBlockedMonsterIds" in profile).toBe(false);
  });

  it("keeps and normalizes the watched roster skills", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    monster["rosterSkillEntries"] = [
      { skillId: 1009804, label: " 颤爆 ", cooldownSeconds: 25 },
      { skillId: 1009804, label: "dup" },
      { skillId: 2001727 },
    ];
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.monsterProfile.rosterSkillEntries).toEqual([
      { skillId: 1009804, label: "颤爆", cooldownSeconds: 25 },
      { skillId: 2001727, label: "" },
    ]);
  });

  it("keeps both voice events of a watched roster skill", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    monster["rosterSkillEntries"] = [{ skillId: 1009804, label: "" }];
    const voice = {
      "1009804": {
        onCast: { enabled: true, phrase: { source: "auto" } },
        readyIn: {
          enabled: true,
          phrase: { source: "auto" },
          secondsBefore: 3,
          countdown: true,
        },
      },
    };
    monster["rosterSkillVoiceConfigs"] = voice;
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.monsterProfile.rosterSkillVoiceConfigs).toEqual(voice);
  });

  it("fills roster defaults missing from an older monster profile", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    delete monster["roster"];
    delete monster["rosterPanelStyle"];
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.monsterProfile.roster.normalRows).toBe(5);
    expect(result.output.monsterProfile.rosterPanelStyle.progressColor).toBe(
      "#ef4444",
    );
    expect(result.output.monsterProfile.rosterPanelStyle.rowWidth).toBe(240);
  });

  it("reads the roster width of an older export, or the default", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    const style = { ...(monster["rosterPanelStyle"] as object) } as Record<
      string,
      unknown
    >;
    delete style["width"];
    monster["rosterPanelStyle"] = style;
    delete style["rowWidth"];
    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(
      normalizeRosterPanelStyle(result.output.monsterProfile.rosterPanelStyle)
        .rowWidth,
    ).toBe(240);

    // Before the roster drew text rows, its HP column width was `width`.
    style["width"] = 168;
    const narrow = parseLoadoutExport(data);
    expect(narrow.success).toBe(true);
    if (!narrow.success) return;
    expect(
      normalizeRosterPanelStyle(narrow.output.monsterProfile.rosterPanelStyle)
        .rowWidth,
    ).toBe(168);
  });

  it("fills dead-teammate defaults missing from an older monster profile", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    const teammatePanelStyle = monster["teammatePanelStyle"] as Record<
      string,
      unknown
    >;
    delete teammatePanelStyle["layoutMode"];
    delete teammatePanelStyle["deadNameColor"];
    delete teammatePanelStyle["deadRowPlacement"];
    delete teammatePanelStyle["preciseTimer"];
    delete monster["teammateBuffColumnStyles"];

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.monsterProfile.teammatePanelStyle.layoutMode).toBe(
      "matrix",
    );
    expect(result.output.monsterProfile.teammatePanelStyle.deadNameColor).toBe(
      "#ef4444",
    );
    expect(
      result.output.monsterProfile.teammatePanelStyle.deadRowPlacement,
    ).toBe("last");
    expect(result.output.monsterProfile.teammatePanelStyle.preciseTimer).toBe(
      false,
    );
    expect(result.output.monsterProfile.teammateBuffColumnStyles).toEqual({});
  });

  it("preserves compact teammate layout through a profile round trip", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as ReturnType<
      typeof createDefaultMonsterMonitorProfile
    >;
    monster.teammatePanelStyle.layoutMode = "compact";
    const result = parseLoadoutExport(JSON.parse(JSON.stringify(data)));
    expect(
      result.success &&
        result.output.monsterProfile.teammatePanelStyle.layoutMode,
    ).toBe("compact");
  });

  it("defaults the teammate CD slot layout missing from an older export", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    const style = monster["teammateCdPanelStyle"] as Record<string, unknown>;
    delete style["displayMode"];
    delete style["slots"];

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const defaults = createDefaultMonsterMonitorProfile("Test");
    const imported = result.output.monsterProfile;
    expect(imported.teammateCdPanelStyle.displayMode).toBe("slots");
    expect(imported.teammateCdPanelStyle.slots).toEqual(
      defaults.teammateCdPanelStyle.slots,
    );
  });

  it("preserves the teammate detail scale through a profile round trip", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as ReturnType<
      typeof createDefaultMonsterMonitorProfile
    >;
    monster.teammateCdPanelStyle.slots.detailScalePercent = 125;
    const result = parseLoadoutExport(JSON.parse(JSON.stringify(data)));
    expect(
      result.success &&
        result.output.monsterProfile.teammateCdPanelStyle.slots
          .detailScalePercent,
    ).toBe(125);
  });

  it("drops the hand-placed slot grid of an older export, keeping its sides", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    const style = monster["teammateCdPanelStyle"] as Record<string, unknown>;
    style["slots"] = {
      iconSize: 30,
      iconGap: 3,
      previewKind: "twenty",
      five: { rowPitch: 44, side: "right" },
      twenty: {
        rowPitch: 36,
        columnOffset: 340,
        blockOffset: 200,
        leftSide: "left",
        rightSide: "left",
      },
    };
    const positions = monster["overlayPositions"] as Record<string, unknown>;
    positions["teammateCdSlotsFive"] = { x: 240, y: 320 };

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const imported = result.output.monsterProfile;
    expect(imported.teammateCdPanelStyle.slots).toEqual({
      detailScalePercent: 100,
      iconSize: 30,
      iconGap: 3,
      previewKind: "twenty",
      showSpec: true,
      five: { side: "right", firstIconGap: 0, nudge: { x: 0, y: 0 } },
      twenty: {
        leftSide: "left",
        rightSide: "left",
        leftFirstIconGap: 3,
        rightFirstIconGap: 0,
        nudge: { x: 0, y: 0 },
      },
    });
    expect(imported.overlayPositions).not.toHaveProperty("teammateCdSlotsFive");
  });

  it("moves duty skills picked per class into the list for every class", () => {
    const data = validExport();
    const monster = data["monsterProfile"] as Record<string, unknown>;
    monster["teammateCdSkills"] = {
      verdant_oracle: [3313, 5501],
      wind_knight: [3021, 3313, 1420],
    };
    delete monster["teammateCdDutySkills"];

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.output.monsterProfile.teammateCdDutySkills).toEqual([
      3313, 3021,
    ]);
  });

  it("includes the field path in validation issues", () => {
    const data = validExport();
    const skill = data["skillProfile"] as Record<string, unknown>;
    skill["buffDisplayMode"] = "automatic";

    const result = parseLoadoutExport(data);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(
      result.issues.some((issue) =>
        issue.startsWith("skillProfile.buffDisplayMode:"),
      ),
    ).toBe(true);
  });
});
