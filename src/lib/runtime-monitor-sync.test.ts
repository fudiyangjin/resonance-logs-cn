import { describe, expect, it } from "vitest";
import { teammateCdClassSkills } from "./runtime-monitor-sync";

describe("teammateCdClassSkills", () => {
  it("gives each class the duty skills it can learn, then its class skills", () => {
    // 3313 support, 3021 encyclopedia (every class), 3611 attack.
    const classes = teammateCdClassSkills([3313, 3021, 3611], {
      wind_knight: [1420],
    });
    const byClass = new Map(
      classes.map((entry) => [entry.classId, entry.skillIds]),
    );
    expect(byClass.get(4)).toEqual([3021, 3611, 1420]); // wind knight, attack
    expect(byClass.get(5)).toEqual([3313, 3021]); // verdant oracle, support
    expect(byClass.get(12)).toEqual([3021]); // shield knight, survival
    expect(classes.map((entry) => entry.classId)).toEqual(
      [...byClass.keys()].sort((a, b) => a - b),
    );
  });

  it("leaves out classes with nothing to show", () => {
    expect(teammateCdClassSkills([], { wind_knight: [1420] })).toEqual([
      { classId: 4, skillIds: [1420] },
    ]);
  });
});
