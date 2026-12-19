import { describe, expect, it, vi } from "vitest";
import { render } from "svelte/server";
import BurstResults from "./burst-results.svelte";
import BurstCoverage from "./burst-coverage.svelte";
import { formatNumber, t } from "$lib/i18n/index.svelte";
import type {
  BuffOwner,
  BurstBuffCoverage,
  BurstRequest,
  BurstReview,
  BurstRound,
  BurstWindowData,
  EncounterEntityData,
  EncounterStatsData,
} from "$lib/bindings";
import { createDefaultBurstPick } from "$lib/history-view-prefs";
import {
  buffKeyId,
  buildBurstRequest,
  burstWindowEntity,
  burstWindowRows,
  changeRound,
  createLatestRunner,
  groupCoverage,
  roundLengthMs,
  roundNotice,
  roundSeconds,
  sourceKey,
  timeShare,
} from "./burst-review";

vi.mock("@tauri-store/svelte", () => ({
  RuneStore: class {
    state: unknown;
    constructor(name: string, initial: unknown) {
      this.state =
        name === "historyDpsSkillBreakdown" ? { dps: true } : initial;
    }
  },
}));
const request: BurstRequest = {
  source: null,
  roundIndex: 0,
  fantasyRoundMs: {},
  target: null,
};
const result: BurstReview = {
  sources: [],
  source: null,
  fantasyRoundMs: null,
  buffOwners: [],
  selected: 0,
  rounds: [],
  window: null,
  buffCoverage: [],
};
const stats: EncounterStatsData = {
  total: "100",
  effectiveTotal: "0",
  hits: "2",
  criticalHits: "1",
  criticalTotal: "100",
  luckyHits: "0",
  luckyTotal: "0",
  triggerHits: "2",
  blockedHits: "0",
  luckyBlockHits: "0",
  extrema: null,
};
const entity: EncounterEntityData = {
  entityId: "1",
  displayUid: 1,
  name: "Me",
  classId: 1,
  classSpec: 1,
  classSpecName: null,
  abilityScore: 100,
  seasonStrength: 0,
  monsterId: null,
  totals: {
    damage: "100",
    bossDamage: "100",
    healing: "0",
    effectiveHealing: "0",
    damageTaken: "0",
  },
  skills: [
    {
      skillId: "7",
      metric: "damage",
      property: null,
      damageMode: null,
      stats,
    },
  ],
  damageTargets: [
    {
      targetEntityId: "2",
      targetDisplayUid: 2,
      targetName: "Boss",
      targetMonsterId: 2,
      isBoss: true,
      stats,
      skills: [
        {
          skillId: "7",
          metric: "damage",
          property: null,
          damageMode: null,
          stats,
        },
      ],
    },
  ],
  healingTargets: [],
  takenSources: [],
  deaths: [],
};
const window: BurstWindowData = { entities: [entity], elapsedMs: 10000 };
const round: BurstRound = { startMs: 1000, endMs: 11000, incomplete: false };
function buffRow(
  owner: BuffOwner,
  id: number,
  roundMs: number,
): BurstBuffCoverage {
  return { key: { owner, id }, roundMs };
}
describe("historical burst review", () => {
  it("uses the original DPS rows and target-scoped entities for a burst window", () => {
    const rows = burstWindowRows(window, "1", null);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      entityUuid: "1",
      isLocalPlayer: true,
      totalDmg: 100,
      dps: 10,
      dmgPct: 100,
    });
    expect(burstWindowEntity(window, "1", null)?.dmgSkills[7]?.totalValue).toBe(
      "100",
    );
    expect(burstWindowEntity(window, "1", "2")?.damage.total).toBe("100");
    expect(burstWindowEntity(window, "1", "3")?.damage.total).toBe("0");
    expect(burstWindowEntity(window, "missing", null)).toBeNull();
  });
  it.each([
    [250, 400],
    [1, 100_000],
    [0, 0],
  ])(
    "uses the same DPS in the member row and skill view for %i ms",
    (elapsedMs, dps) => {
      const scoped = { ...window, elapsedMs };
      for (const target of [null, "2"]) {
        expect(burstWindowRows(scoped, "1", target)[0]?.dps).toBe(dps);
        const { body } = render(BurstResults, {
          props: {
            review: { ...result, window: scoped },
            players: [],
            local: "1",
            target,
            selectedMemberId: "1",
            onSelectMember: vi.fn(),
          },
        });
        expect(body).toContain(`title="${formatNumber(dps)}"`);
      }
    },
  );
  it("groups the round's buffs by owner, longest present first", () => {
    const groups = groupCoverage([
      buffRow({ spec: 30 }, 9, 100),
      buffRow("local", 1, 2000),
      buffRow({ spec: 12 }, 4, 8000),
      buffRow("local", 2, 9000),
      buffRow({ spec: 30 }, 5, 4000),
      buffRow("local", 3, 2000),
    ]);
    expect(
      groups.map((group) => [
        group.key,
        group.rows.map((row) => [row.key.id, row.roundMs]),
      ]),
    ).toEqual([
      [
        "local",
        [
          [2, 9000],
          [1, 2000],
          [3, 2000],
        ],
      ],
      ["spec:12", [[4, 8000]]],
      [
        "spec:30",
        [
          [5, 4000],
          [9, 100],
        ],
      ],
    ]);
    expect(groupCoverage([])).toEqual([]);
  });
  it("keeps the selected round when the source is unchanged and resets on another source", () => {
    const mine = { buff: { owner: "local" as const, id: 1 } };
    const theirs = { buff: { owner: { spec: 30 }, id: 1 } };
    expect(changeRound(mine, 3, { buff: { owner: "local", id: 1 } })).toBe(3);
    expect(changeRound(mine, 3, theirs)).toBe(0);
    expect(changeRound(mine, 3, { cast: 1 })).toBe(0);
  });
  it("distinguishes missing records from unknown ends", () => {
    const open = { ...round, endMs: null, incomplete: true };
    expect(roundNotice(undefined)).toBe("burst.noSource");
    expect(roundNotice(open)).toBe("burst.noEnd");
    expect(roundNotice(round)).toBeNull();
  });
  it("builds requests from remembered picks", () => {
    const pick = { ...createDefaultBurstPick(), source: { fantasy: 42 } };
    const lengths = { "42": 8000 };
    const built = buildBurstRequest(pick, lengths, 2, "9");
    expect(built).toEqual({
      ...request,
      source: { fantasy: 42 },
      fantasyRoundMs: { "42": 8000 },
      roundIndex: 2,
      target: "9",
    });
    expect(built.fantasyRoundMs).not.toBe(lengths);
  });
  it("keys buffs by owner and id", () => {
    expect(buffKeyId({ owner: "local", id: -3 })).toBe("local/-3");
    expect(buffKeyId({ owner: { spec: 30 }, id: 4 })).toBe("spec:30/4");
    expect(sourceKey({ buff: { owner: { spec: 30 }, id: 4 } })).toBe(
      "buff:spec:30/4",
    );
    expect(sourceKey({ fantasy: 4 })).toBe("fantasy:4");
    expect(sourceKey(null)).toBe("");
  });
  it("shares buff presence over the whole round", () => {
    expect(roundLengthMs(round)).toBe(10000);
    expect(timeShare(5240, round)).toBe("52.4%");
    expect(timeShare(10000, round)).toBe("100%");
    expect(timeShare(12000, round)).toBe("100%");
    expect(timeShare(10, { startMs: 5, endMs: null })).toBe("—");
    expect(timeShare(10, { startMs: 5, endMs: 5 })).toBe("—");
  });
  it("shows each round's length in the round picker", () => {
    expect(roundSeconds(round)).toBe("10.0");
    expect(roundSeconds({ startMs: 0, endMs: 12345 })).toBe("12.3");
    expect(roundSeconds({ startMs: 5, endMs: null })).toBeNull();
  });
});

describe("burst coverage", () => {
  const props = {
    round,
    recorded: true,
    collapsed: false,
    onToggle: vi.fn(),
    ownerLabel: (owner: BuffOwner) =>
      owner === "local" ? "SELF" : `SPEC-${owner.spec}`,
    buffName: (id: number) => `buff-${id}`,
    settingsHref: "/settings",
    coverage: [buffRow({ spec: 30 }, 7, 10000), buffRow("local", 2, 5240)],
  };

  it("tables the round's coverage under one heading per owner", () => {
    const { body } = render(BurstCoverage, { props });
    expect(body).toContain('aria-expanded="true"');
    expect(body).toContain(t("burst.coverageCount", { count: 2 }));
    const self = body.indexOf("SELF");
    const spec = body.indexOf("SPEC-30");
    expect(self).toBeGreaterThan(-1);
    expect(spec).toBeGreaterThan(self);
    expect(body.indexOf("buff-2")).toBeGreaterThan(self);
    expect(body.indexOf("buff-7")).toBeGreaterThan(spec);
    expect(body).toContain("52.4%");
    expect(body).toContain("100%");
    expect(body).toMatch(/style="width: 52\.4\d*%;"/);
  });

  it("counts rows across owners without rendering details when collapsed", () => {
    const { body } = render(BurstCoverage, {
      props: {
        ...props,
        collapsed: true,
        coverage: [buffRow("local", 7, 5240), buffRow({ spec: 30 }, 7, 10000)],
      },
    });
    expect(body).toContain('aria-expanded="false"');
    expect(body).toContain(t("burst.coverageCount", { count: 2 }));
    expect(body).not.toContain("buff-7");
    expect(body).not.toContain("SELF");
    expect(body).not.toContain("52.4%");
  });

  it.each([true, false])(
    "keeps empty-state guidance visible without a toggle (recorded: %s)",
    (recorded) => {
      const { body } = render(BurstCoverage, {
        props: { ...props, collapsed: true, recorded, coverage: [] },
      });
      expect(body).not.toContain("<button");
      expect(body).toContain(
        t(recorded ? "burst.noCoverage" : "burst.noBuffs"),
      );
      expect(body.includes('href="/settings"')).toBe(!recorded);
    },
  );
});

describe("createLatestRunner", () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("keeps one request in flight and reports only the newest", async () => {
    const calls: number[] = [];
    const answers = new Map<number, PromiseWithResolvers<number>>();
    const settled = vi.fn();
    const pending = vi.fn();
    const runner = createLatestRunner(
      (value: number) => {
        calls.push(value);
        const answer = Promise.withResolvers<number>();
        answers.set(value, answer);
        return answer.promise;
      },
      { settled, pending },
    );
    runner.run(1);
    runner.run(2);
    runner.run(3);
    expect(calls).toEqual([1]);
    answers.get(1)!.resolve(10);
    await settle();
    expect(calls).toEqual([1, 3]);
    expect(settled).not.toHaveBeenCalled();
    answers.get(3)!.resolve(30);
    await settle();
    expect(settled).toHaveBeenCalledExactlyOnceWith({ ok: true, data: 30 });
    expect(pending.mock.calls).toEqual([[true], [false]]);
  });

  it("reports errors as messages and nothing after dispose", async () => {
    const settled = vi.fn();
    const runner = createLatestRunner(
      async (value: number) => {
        if (value < 0) throw new Error("bad request");
        return value;
      },
      { settled },
    );
    runner.run(-1);
    await settle();
    expect(settled).toHaveBeenCalledExactlyOnceWith({
      ok: false,
      error: "bad request",
    });
    runner.run(1);
    runner.dispose();
    await settle();
    expect(settled).toHaveBeenCalledTimes(1);
  });
});
