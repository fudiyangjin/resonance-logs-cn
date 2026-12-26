import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { EncounterTimelineEvent } from "$lib/components/encounter-timeline/timeline-data";
import fantasySkillsEnUS from "$lib/config/en-US/fantasy_skills.json";
import fantasySkillsJaJP from "$lib/config/ja-JP/fantasy_skills.json";
import {
  FANTASY_SKILL_IDS,
  hasFantasyName,
  isFantasySkillId,
  loadoutCastDisplays,
  recentFantasyCastsByEntity,
  resolveFantasyDisplayName,
  resolveFantasyIcon,
} from "./fantasy-icons";
import { RESONANCE_SKILLS, hasSkillTranslation } from "./skill-mappings";

const firstSkill = RESONANCE_SKILLS[0];
const secondSkill = RESONANCE_SKILLS[1];
const thirdSkill = RESONANCE_SKILLS[2];

function event(
  partial: Partial<EncounterTimelineEvent> &
    Pick<EncounterTimelineEvent, "sequence" | "skillId" | "casterUuid">,
): EncounterTimelineEvent {
  return {
    tsOffsetMs: partial.tsOffsetMs ?? partial.sequence * 1_000,
    kind: partial.kind ?? "fantasy",
    remodelLevel: partial.remodelLevel ?? null,
    ...partial,
  };
}

describe("fantasy catalog", () => {
  it("ships the same ids to the backend", () => {
    const backend = JSON.parse(
      readFileSync(
        resolve("src-tauri/meter-data/FantasySkillTable.json"),
        "utf8",
      ),
    ) as { skillId: number }[];
    expect(backend.map((row) => row.skillId)).toEqual(FANTASY_SKILL_IDS);
  });

  it("tells fantasies from other skills", () => {
    expect(isFantasySkillId(3921)).toBe(true);
    expect(isFantasySkillId(3021)).toBe(false);
  });

  it("names the same fantasies in every language", () => {
    for (const rows of [fantasySkillsEnUS, fantasySkillsJaJP]) {
      expect(rows.map((row) => row.id)).toEqual(FANTASY_SKILL_IDS);
    }
  });

  it("has an icon for every fantasy", () => {
    expect(
      FANTASY_SKILL_IDS.filter((id) => resolveFantasyIcon(id).isPlaceholder),
    ).toEqual([]);
  });

  it("ships S5 fantasy names, localized skills and the actual icon files", () => {
    const ids = [...Array.from({ length: 14 }, (_, i) => 3701 + i), 3894, 3896];
    for (const id of ids) {
      expect(isFantasySkillId(id)).toBe(true);
      for (const locale of ["zh-CN", "en-US", "ja-JP"] as const) {
        expect(hasFantasyName(id, locale)).toBe(true);
      }
    }
    for (const id of [3893, 3895, 3897]) {
      expect(isFantasySkillId(id)).toBe(false);
    }
    for (const id of [...ids, 3893, 3895, 3897]) {
      for (const locale of ["en-US", "ja-JP"] as const) {
        expect(hasSkillTranslation("", id, locale)).toBe(true);
      }
      const icon = resolveFantasyIcon(id);
      expect(icon.isPlaceholder).toBe(false);
      expect(existsSync(resolve("static", icon.iconPath.slice(1)))).toBe(true);
    }
    expect(resolveFantasyDisplayName(3701, "zh-CN")).toBe("薇尔达");
    expect(resolveFantasyDisplayName(3701, "en-US")).toBe("Wirda");
    expect(resolveFantasyDisplayName(3701, "ja-JP")).toBe("ヴィルダ");
  });

  it("names a fantasy, not its skill", () => {
    // 3921 is the skill 奥义！时间法令 of the fantasy 蒂娜.
    expect(resolveFantasyDisplayName(3921, "zh-CN")).toBe("蒂娜");
    expect(resolveFantasyDisplayName(3921, "en-US")).toBe("Tina");
    // 3925 summons nothing; it is named all the same.
    expect(resolveFantasyDisplayName(3925, "zh-CN")).toBe("巨魔");
    expect(resolveFantasyDisplayName(1601, "zh-CN")).toBe("#1601");
  });
});

describe("loadoutCastDisplays", () => {
  it("shows the equipped fantasies with their stages, in the given order", () => {
    const displays = loadoutCastDisplays({
      entityUuid: "p1",
      fantasies: [
        { skillId: 3903, remodelLevel: 5 },
        { skillId: 3925, remodelLevel: 0 },
      ],
    });
    expect(displays.map((cast) => [cast.id, cast.remodelLevel])).toEqual([
      ["3903", 5],
      ["3925", 0],
    ]);
    expect(displays.every((cast) => cast.name.length > 0)).toBe(true);
  });

  it("shows nothing for an unknown loadout", () => {
    expect(loadoutCastDisplays(undefined)).toEqual([]);
  });
});

describe("recentFantasyCastsByEntity", () => {
  it("keeps the latest cast of the same skill", () => {
    if (!firstSkill) throw new Error("expected resonance skills");
    const result = recentFantasyCastsByEntity([
      event({
        sequence: 1,
        casterUuid: "p1",
        skillId: firstSkill.skillId,
        tsOffsetMs: 1_000,
        remodelLevel: 2,
      }),
      event({
        sequence: 2,
        casterUuid: "p1",
        skillId: firstSkill.skillId,
        tsOffsetMs: 8_000,
        remodelLevel: 5,
      }),
    ]);

    const [cast] = result.get("p1") ?? [];
    expect(cast?.id).toBe(String(firstSkill.skillId));
    expect(cast?.iconPath).toBe(firstSkill.imagePath);
    expect(cast?.remodelLevel).toBe(5);
    expect(cast?.name).toBeTruthy();
  });

  it("keeps the two newest distinct skills", () => {
    if (!firstSkill || !secondSkill || !thirdSkill) {
      throw new Error("expected resonance skills");
    }
    const result = recentFantasyCastsByEntity([
      event({
        sequence: 1,
        casterUuid: "p1",
        skillId: firstSkill.skillId,
        tsOffsetMs: 1_000,
      }),
      event({
        sequence: 2,
        casterUuid: "p1",
        skillId: secondSkill.skillId,
        tsOffsetMs: 2_000,
      }),
      event({
        sequence: 3,
        casterUuid: "p1",
        skillId: thirdSkill.skillId,
        tsOffsetMs: 3_000,
      }),
    ]);

    expect(result.get("p1")?.map((cast) => cast.id)).toEqual([
      String(thirdSkill.skillId),
      String(secondSkill.skillId),
    ]);
  });

  it("ignores non-fantasy markers", () => {
    if (!firstSkill) throw new Error("expected resonance skills");
    const result = recentFantasyCastsByEntity([
      event({
        sequence: 1,
        casterUuid: "p1",
        skillId: firstSkill.skillId,
        kind: "key_skill",
      }),
      event({
        sequence: 2,
        casterUuid: "p1",
        skillId: firstSkill.skillId,
        kind: "boss_skill",
      }),
    ]);
    expect(result.size).toBe(0);
  });

  it("drops placeholder icons", () => {
    const result = recentFantasyCastsByEntity([
      event({
        sequence: 1,
        casterUuid: "p1",
        skillId: 999_999_999,
      }),
    ]);
    expect(result.size).toBe(0);
  });

  it("isolates casters", () => {
    if (!firstSkill || !secondSkill)
      throw new Error("expected resonance skills");
    const result = recentFantasyCastsByEntity([
      event({
        sequence: 1,
        casterUuid: "p1",
        skillId: firstSkill.skillId,
      }),
      event({
        sequence: 2,
        casterUuid: "p2",
        skillId: secondSkill.skillId,
      }),
    ]);
    expect(result.get("p1")?.map((cast) => cast.id)).toEqual([
      String(firstSkill.skillId),
    ]);
    expect(result.get("p2")?.map((cast) => cast.id)).toEqual([
      String(secondSkill.skillId),
    ]);
  });
});
