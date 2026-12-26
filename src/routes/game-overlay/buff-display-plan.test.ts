import { describe, expect, it } from "vitest";
import { resolveBuffDisplayName } from "$lib/config/buff-name-table";
import { getSeasonNodeBuffIds } from "$lib/skill-mappings";

import {
  buildRuntimeFactorPlan,
  type FactorDisplayCatalog,
  type RuntimeFactorContext,
} from "./buff-display-plan";

const catalog: FactorDisplayCatalog = {
  effectBuffIdsByItem: new Map([[10, [101, 102]]]),
  slotTemplateIdByItem: new Map([[10, "slot_10"]]),
  nodeTemplates: [
    {
      seasonId: 4,
      templateId: 20,
      name: "active",
      displayBuffs: [{ buffId: 201 }, { buffId: 202 }],
    },
    {
      seasonId: 4,
      templateId: 21,
      name: "inactive",
      displayBuffs: [{ buffId: 211 }],
    },
  ],
};

function context(
  overrides: Partial<RuntimeFactorContext>,
): RuntimeFactorContext {
  return {
    seasonId: 0,
    slotItemIds: [],
    activeTemplateIds: new Set(),
    ...overrides,
  };
}

describe("runtime factor display plan", () => {
  it("renders nothing without a factor panel", () => {
    const plan = buildRuntimeFactorPlan(
      false,
      context({ seasonId: 3, slotItemIds: [10] }),
      catalog,
    );

    expect(plan).toEqual({ mode: "disabled", legacyItems: [], nodeBuffs: [] });
  });

  it("renders nothing before season data is known", () => {
    const plan = buildRuntimeFactorPlan(true, context({}), catalog);

    expect(plan.mode).toBe("disabled");
    expect(plan.legacyItems).toEqual([]);
    expect(plan.nodeBuffs).toEqual([]);
  });

  it("resolves S3 effect rows from runtime slot items", () => {
    const plan = buildRuntimeFactorPlan(
      true,
      context({ seasonId: 3, slotItemIds: [10, 10] }),
      catalog,
    );

    expect(plan.mode).toBe("factor");
    expect(plan.legacyItems).toEqual([
      {
        itemId: 10,
        ruleId: 900_000_010,
        slotTemplateId: "slot_10",
        effectBuffIds: [101, 102],
      },
    ]);
  });

  it("scopes S4 rows to active templates", () => {
    const plan = buildRuntimeFactorPlan(
      true,
      context({ seasonId: 4, activeTemplateIds: new Set([20]) }),
      catalog,
    );

    expect(plan.mode).toBe("node");
    expect(plan.nodeBuffs.map((entry) => entry.buffId)).toEqual([201, 202]);
  });

  it("rejects templates from another season even if IDs overlap", () => {
    const mixed = {
      ...catalog,
      nodeTemplates: [
        ...catalog.nodeTemplates,
        {
          seasonId: 5,
          templateId: 20,
          name: "new",
          displayBuffs: [{ buffId: 501 }],
        },
      ],
    };
    const rows = (seasonId: number) =>
      buildRuntimeFactorPlan(
        true,
        context({ seasonId, activeTemplateIds: new Set([20, 21]) }),
        mixed,
      ).nodeBuffs;
    expect(rows(5)).toEqual([{ templateId: 20, buffId: 501 }]);
    expect(rows(6)).toEqual([]);
    expect(rows(0)).toEqual([]);
  });

  it("keeps all eight S4 panels and selects their S5 counterparts from the live season", () => {
    const rows = (seasonId: number, ...ids: number[]) =>
      buildRuntimeFactorPlan(
        true,
        context({ seasonId, activeTemplateIds: new Set(ids) }),
      ).nodeBuffs;
    const ids = new Set<number>();
    for (let i = 0; i < 8; i++) {
      const s4 = rows(4, 9 + i, 17 + i);
      const s5 = rows(5, 9 + i, 17 + i);
      expect(s4.length).toBeGreaterThan(0);
      expect(s4.every((r) => r.templateId === 9 + i)).toBe(true);
      expect(s5).toEqual(
        s4.map(({ buffId }) => ({ templateId: 17 + i, buffId })),
      );
      for (const { buffId } of s5) ids.add(buffId);
    }
    expect(rows(5, 13)).toEqual([]);
    expect(rows(4, 21)).toEqual([]);
    expect(rows(5, 21)).toContainEqual({ templateId: 21, buffId: 3005703 });
    expect(ids.size).toBe(31);
    expect(getSeasonNodeBuffIds()).toEqual([...ids].sort((a, b) => a - b));
    for (const locale of ["zh-CN", "en-US", "ja-JP"] as const) {
      for (const id of ids) {
        expect(resolveBuffDisplayName(id, {}, locale)).not.toBe(`#${id}`);
      }
    }
  });
});
