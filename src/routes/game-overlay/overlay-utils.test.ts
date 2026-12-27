import { describe, expect, it } from "vitest";

import { barScaleAt } from "$lib/bar-motion";
import type {
  BuffUpdateState,
  SkillCdState,
  SlotUpdateState,
} from "$lib/bindings";
import type { BuffComposite } from "$lib/buff-composites";
import { t } from "$lib/i18n/index.svelte";
import type { BuffAlertRule, InlineBuffEntry } from "$lib/settings-store";
import type {
  CounterRulePreset,
  CounterSlotDisplayMode,
} from "$lib/skill-mappings";
import {
  buildBuffTextRow,
  computeDisplay,
  formatTimerText,
  getBuffRemainingMs,
  getCustomPanelDisplayRow,
  isBuffActive,
  isFocusMissing,
  withFocusMember,
  type RowIconResolver,
} from "./overlay-utils";

const iconOf: RowIconResolver = (buffId) => ({ src: `icon-${buffId}` });

function buff(overrides: Partial<BuffUpdateState> = {}): BuffUpdateState {
  return {
    baseId: 100,
    durationMs: 1_000,
    createTimeMs: 1_000,
    layer: 1,
    sourceRemodelLevel: null,
    ...overrides,
  };
}

describe("skill cooldown calculation with cached definitions", () => {
  function cd(overrides: Partial<SkillCdState> = {}): SkillCdState {
    return {
      skillLevelId: 100,
      beginTime: 0,
      duration: 10_000,
      skillCdType: 0,
      validCdTime: 0,
      receivedAt: 100_000,
      calculatedDuration: 10_000,
      cdAccelerateRate: 0,
      readyAtMs: null,
      maxCharges: null,
      maxValidCdTime: null,
      ...overrides,
    };
  }

  it("preserves cooldown reduction, elapsed acceleration, and readiness", () => {
    const value = cd({
      calculatedDuration: 5_000,
      validCdTime: 2_000,
      cdAccelerateRate: 1,
    });
    expect(computeDisplay(value, 101_000)).toMatchObject({
      isActive: true,
      percent: 0.4,
      text: "2.0",
      usable: false,
    });
    expect(computeDisplay(value, 102_000)).toMatchObject({
      isActive: false,
      percent: 0,
      text: "",
      usable: true,
    });
  });

  it("preserves each charge boundary while recharging usable skills", () => {
    const value = cd({
      skillCdType: 1,
      calculatedDuration: 5_000,
      cdAccelerateRate: 1,
      maxCharges: 3,
    });
    expect(computeDisplay(value, 102_500)).toMatchObject({
      chargesAvailable: 1,
      maxCharges: 3,
      percent: 1,
      usable: true,
      isActive: true,
    });
    expect(computeDisplay(value, 103_000)).toMatchObject({
      chargesAvailable: 1,
      percent: 0.8,
      text: "4.0",
    });
    expect(computeDisplay(value, 107_500)).toMatchObject({
      chargesAvailable: 3,
      percent: 0,
      text: "",
      usable: true,
      isActive: false,
    });
  });

  it("animates the recharge bar on the same course as the clock", () => {
    const value = cd({
      skillCdType: 1,
      calculatedDuration: 5_000,
      validCdTime: 1_000,
      cdAccelerateRate: 0.5,
      maxCharges: 3,
    });
    const motion = computeDisplay(value, 100_500)?.rechargeMotion;
    expect(motion).toBeDefined();
    // One course for the whole recharge, across charge boundaries.
    for (const now of [100_500, 103_000, 104_200, 106_000, 108_900]) {
      const display = computeDisplay(value, now);
      expect(display?.rechargeMotion).toEqual(motion);
      expect(barScaleAt(motion!, now)).toBeCloseTo(1 - display!.percent, 6);
    }
  });

  it("keeps server-driven resource charging independent of elapsed time", () => {
    const value = cd({
      duration: -1,
      skillCdType: 1,
      validCdTime: 40,
      maxValidCdTime: 100,
    });
    expect(computeDisplay(value, 200_000)).toEqual(
      computeDisplay(value, 100_000),
    );
    expect(computeDisplay(value, 200_000)).toMatchObject({
      percent: 0.6,
      text: "40%",
      usable: false,
    });
    // Capacity comes from the backend charge table; without it the slot
    // has no display.
    expect(
      computeDisplay(cd({ ...value, maxValidCdTime: null }), 200_000),
    ).toBeNull();
  });
});

describe("buff display membership", () => {
  it("hides a finite buff after its estimated deadline", () => {
    const value = buff();

    expect(isBuffActive(value, 1_999)).toBe(true);
    expect(isBuffActive(value, 2_000)).toBe(false);
    expect(getBuffRemainingMs(value, 2_001)).toBe(0);
    expect(buildBuffTextRow("buff_100", "Buff", value, 2_001)).toBeNull();
    expect(formatTimerText(0)).toBe("--");
  });

  it("hides a single-layer zero-duration buff unless forced", () => {
    const value = buff({ durationMs: 0 });

    expect(isBuffActive(value, 10_000)).toBe(true);
    expect(getBuffRemainingMs(value, 10_000)).toBe(Number.POSITIVE_INFINITY);
    expect(buildBuffTextRow("buff_100", "Buff", value, 10_000)).toBeNull();

    const forced = buildBuffTextRow(
      "buff_100",
      "Buff",
      value,
      10_000,
      false,
      true,
    );
    expect(forced).toMatchObject({
      valueText: "∞",
      progressPercent: 0,
      showProgress: false,
    });
  });

  it("shows a multi-layer permanent buff with its layer count", () => {
    const value = buff({ durationMs: 0, layer: 3 });

    const row = buildBuffTextRow("buff_100", "Buff", value, 10_000);
    expect(row).toMatchObject({
      valueText: "∞",
      metaText: "x3",
      progressPercent: 0,
      showProgress: false,
    });
  });

  it("describes finite row timing without coupling structure to the clock", () => {
    const row = buildBuffTextRow(
      "buff_100",
      "Buff",
      buff({ durationMs: 5_000, createTimeMs: 10_000 }),
      11_000,
      false,
      false,
      () => ({
        thresholdSeconds: 2,
        highlightColor: "#ff0000",
        flash: true,
      }),
    );

    expect(row?.temporal).toEqual({
      deadlineMs: 15_000,
      durationMs: 5_000,
      alert: {
        thresholdMs: 2_000,
        state: {
          highlightColor: "#ff0000",
          flash: true,
          flashIntervalMs: 600,
          applyToProgress: true,
        },
      },
    });
  });

  it("highlights an hour-long buff from the start without flashing", () => {
    const value = buff({ durationMs: 3_600_000 });
    const row = buildBuffTextRow(
      "buff_100",
      "Buff",
      value,
      value.createTimeMs,
      false,
      false,
      () => ({
        thresholdSeconds: 3_600,
        highlightColor: "#00ff00",
        flash: false,
      }),
    );

    expect(row?.alert).toMatchObject({
      highlightColor: "#00ff00",
      flash: false,
    });
    expect(row?.temporal?.alert?.thresholdMs).toBe(3_600_000);
  });

  it("keeps placeholders visible regardless of guards", () => {
    const expired = buff();
    expect(
      buildBuffTextRow("buff_100", "Buff", expired, 2_001, true),
    ).toMatchObject({ valueText: "--", isPlaceholder: true });

    const permanentSingleLayer = buff({ durationMs: 0 });
    expect(
      buildBuffTextRow("buff_100", "Buff", permanentSingleLayer, 10_000, true),
    ).toMatchObject({ valueText: "--", isPlaceholder: true });
  });

  it("treats only a missing object as absent", () => {
    expect(isBuffActive(undefined, 1_000)).toBe(false);
  });
});

describe("custom panel buff rows", () => {
  function entry(format: InlineBuffEntry["format"]): InlineBuffEntry {
    return {
      id: "entry",
      sourceType: "buff",
      sourceId: 100,
      label: "",
      format,
    };
  }

  function row(
    format: InlineBuffEntry["format"],
    buffs: BuffUpdateState[],
    iconOf?: RowIconResolver,
  ) {
    return getCustomPanelDisplayRow(entry(format), {
      now: 1_500,
      buffMap: new Map(buffs.map((item) => [item.baseId, item])),
      counterMap: new Map(),
      counterRuleMap: new Map(),
      resolveName: () => "Buff",
      iconOf,
    });
  }

  it("shows only the active state without timing", () => {
    expect(row("active", [buff({ layer: 3 })])).toEqual({
      key: "inline_buff_entry",
      label: "Buff",
      valueText: t("gameOverlay.buff.stateActive"),
      metaText: "x3",
      progressPercent: 0,
      showProgress: false,
    });
  });

  it("keeps a state row visible while the buff is missing or expired", () => {
    const inactive = {
      valueText: t("gameOverlay.buff.stateInactive"),
      showProgress: false,
      inactive: true,
    };
    expect(row("active", [])).toMatchObject(inactive);
    expect(row("active", [buff({ durationMs: 100 })])).toMatchObject(inactive);
  });

  it("drops a timer row while the buff is missing", () => {
    expect(row("timer", [])).toBeNull();
    expect(row("timer", [buff()])).toMatchObject({
      key: "inline_buff_entry",
      showProgress: true,
    });
  });

  it("carries the buff's icon only when the panel draws icons", () => {
    expect(row("timer", [buff()])).not.toHaveProperty("icon");
    expect(row("timer", [buff()], iconOf)).toMatchObject({
      icon: { src: "icon-100" },
    });
    expect(row("active", [], iconOf)).toMatchObject({
      inactive: true,
      icon: { src: "icon-100" },
    });
  });
});

describe("most-urgent composite rows", () => {
  const resolveName = (baseId: number) =>
    baseId === 100 ? "Set" : `M${baseId}`;
  const shown = (memberId: number, missing = false) =>
    buff({ focus: { memberId, missing } });
  const missingRow = (member: string) => ({
    label: t("gameOverlay.buff.focusMember", { composite: "Set", member }),
    valueText: t("gameOverlay.buff.memberMissing"),
    showProgress: false,
    inactive: true,
  });

  function row(format: InlineBuffEntry["format"], value: BuffUpdateState) {
    return getCustomPanelDisplayRow(
      {
        id: "entry",
        sourceType: "buff",
        sourceId: 100,
        label: "",
        format,
      },
      {
        now: 1_500,
        buffMap: new Map([[value.baseId, value]]),
        counterMap: new Map(),
        counterRuleMap: new Map(),
        resolveName,
        iconOf,
      },
    );
  }

  it("names the shown member and counts down with it", () => {
    expect(row("timer", shown(7))).toMatchObject({
      label: t("gameOverlay.buff.focusMember", {
        composite: "Set",
        member: "M7",
      }),
      showProgress: true,
    });
    expect(row("active", shown(7))).toMatchObject({
      valueText: t("gameOverlay.buff.stateActive"),
    });
  });

  it("dims a missing member in every format", () => {
    const missing = shown(8, true);
    expect(row("timer", missing)).toMatchObject(missingRow("M8"));
    expect(row("active", missing)).toMatchObject(missingRow("M8"));
    expect(
      buildBuffTextRow("buff_100", "Set·M8", missing, 1_500),
    ).toMatchObject({ inactive: true, showProgress: false });
  });

  it("shows a member that ran out before the next publish as missing", () => {
    const ranOut = shown(7);
    expect(isFocusMissing(ranOut, 1_500)).toBe(false);
    expect(isFocusMissing(ranOut, 2_500)).toBe(true);
    expect(isFocusMissing(buff(), 2_500)).toBe(false);
  });

  it("wears the shown member's icon", () => {
    expect(row("timer", shown(7))).toMatchObject({ icon: { src: "icon-7" } });
    expect(row("timer", shown(8, true))).toMatchObject({
      icon: { src: "icon-8" },
    });
  });

  it("leaves other buffs' labels alone", () => {
    expect(withFocusMember("Buff", buff(), resolveName)).toBe("Buff");
    expect(withFocusMember("Buff", undefined, resolveName)).toBe("Buff");
  });
});

describe("sequence composite rows", () => {
  // Composite -100: an effect (7), then its cooldown (8).
  const names: Record<number, string> = {
    [-100]: "Pulse",
    7: "Pulse effect",
    8: "Pulse cooldown",
  };
  const resolveName = (baseId: number) => names[baseId] ?? `#${baseId}`;
  const composite = (showReady = false): BuffComposite => ({
    id: -100,
    name: "Pulse",
    memberIds: [7, 8],
    mode: "sequence",
    ...(showReady ? { showReady: true as const } : {}),
  });
  const stage = (memberId: number, overrides: Partial<BuffUpdateState> = {}) =>
    buff({ baseId: -100, focus: { memberId, missing: false }, ...overrides });

  function row(
    format: InlineBuffEntry["format"],
    value: BuffUpdateState | undefined,
    showReady = false,
    alertResolver?: (baseId: number) => BuffAlertRule | undefined,
    icons?: RowIconResolver,
  ) {
    return getCustomPanelDisplayRow(
      {
        id: "entry",
        sourceType: "buff",
        sourceId: -100,
        label: "",
        format,
      },
      {
        now: 1_500,
        buffMap: new Map(value ? [[value.baseId, value]] : []),
        counterMap: new Map(),
        counterRuleMap: new Map(),
        resolveName,
        resolveAlert: alertResolver,
        iconOf: icons,
        sequenceComposites: new Map([[-100, composite(showReady)]]),
      },
    );
  }

  it("shows each stage under its member's own name, in the same slot", () => {
    expect(row("timer", stage(7))).toMatchObject({
      key: "inline_buff_entry",
      label: "Pulse effect",
      showProgress: true,
    });
    expect(row("timer", stage(8))).toMatchObject({
      key: "inline_buff_entry",
      label: "Pulse cooldown",
      showProgress: true,
    });
    expect(row("timer", stage(8))).not.toHaveProperty("inactive");
  });

  it("shows ready once no member is present, only when enabled", () => {
    expect(row("timer", undefined)).toBeNull();
    expect(row("timer", undefined, true)).toEqual({
      key: "inline_buff_entry",
      label: "Pulse",
      valueText: t("gameOverlay.buff.ready"),
      progressPercent: 0,
      showProgress: false,
    });
  });

  it("tells only the state in the state-only format", () => {
    expect(row("active", stage(8))).toMatchObject({
      label: "Pulse cooldown",
      valueText: t("gameOverlay.buff.stateActive"),
    });
    expect(row("active", undefined)).toMatchObject({
      label: "Pulse",
      valueText: t("gameOverlay.buff.stateInactive"),
      inactive: true,
    });
    expect(row("active", undefined, true)).toMatchObject({
      label: "Pulse",
      valueText: t("gameOverlay.buff.ready"),
    });
  });

  it("holds a stage that ran out before the next publish", () => {
    const ranOut = stage(7, { durationMs: 100 });
    for (const showReady of [false, true]) {
      expect(row("timer", ranOut, showReady)).toEqual({
        key: "inline_buff_entry",
        label: "Pulse effect",
        valueText: t("gameOverlay.timer.empty"),
        progressPercent: 0,
        showProgress: false,
      });
    }
  });

  it("wears the icon of the member in effect, else the first one's", () => {
    const icon = (value: BuffUpdateState | undefined, showReady = false) =>
      row("timer", value, showReady, undefined, iconOf)?.icon;
    expect(icon(stage(7))).toEqual({ src: "icon-7" });
    expect(icon(stage(8))).toEqual({ src: "icon-8" });
    expect(icon(stage(8, { durationMs: 100 }))).toEqual({ src: "icon-8" });
    expect(icon(undefined, true)).toEqual({ src: "icon-7" });
    expect(row("timer", stage(7))).not.toHaveProperty("icon");
  });

  it("applies the composite's alert rule to every stage", () => {
    const rule: BuffAlertRule = {
      thresholdSeconds: 1,
      highlightColor: "#ff0000",
      flash: false,
    };
    const alertResolver = (baseId: number) =>
      baseId === -100 ? rule : undefined;
    for (const memberId of [7, 8]) {
      expect(row("timer", stage(memberId), false, alertResolver)).toMatchObject(
        { alert: { highlightColor: "#ff0000" } },
      );
    }
  });
});

describe("custom panel counter rows", () => {
  function counterRow(
    state: Partial<SlotUpdateState>,
    displayMode: CounterSlotDisplayMode = "raw",
    appearance: "ring" | "text" = "ring",
    hideWhenZero = false,
  ) {
    const slot: SlotUpdateState = {
      slotId: 1,
      currentCount: 0,
      threshold: null,
      effectiveThreshold: null,
      isCounting: true,
      resetBuffActive: false,
      freezeUntilMs: null,
      freezeDurationMs: null,
      effectiveFreezeDurationMs: null,
      ...state,
    };
    const rule: CounterRulePreset = {
      ruleId: 7,
      name: "Counter",
      sources: [],
      effectSlots: [
        {
          slotId: 1,
          displayMode,
          threshold: slot.threshold,
          resetBuffId: 100,
          onBuffAdd: "noOp",
          onBuffChange: "noOp",
          onBuffRemove: "noOp",
        },
      ],
    };
    const counterEntry: InlineBuffEntry = {
      id: "counter",
      sourceType: "counter",
      sourceId: 7,
      counterSlotId: 1,
      label: "Counter",
      format: "timer",
      hideWhenZero,
    };
    return getCustomPanelDisplayRow(counterEntry, {
      now: 1_000,
      appearance,
      buffMap: new Map([[100, buff()]]),
      iconOf,
      counterMap: new Map([[7, { ruleId: 7, slots: [slot] }]]),
      counterRuleMap: new Map([[7, rule]]),
      resolveName: () => "Buff",
    });
  }

  function frozenRow(freezeDurationMs: number | null) {
    return counterRow({
      isCounting: false,
      freezeUntilMs: 4_000,
      freezeDurationMs,
    });
  }

  it.each([0, 1, 2, 3])(
    "drains remaining charges at raw count %i, with raw zero hiding",
    (currentCount) => {
      const slot = { currentCount, threshold: 3 };
      const remaining = 3 - currentCount;
      for (const appearance of ["text", "ring"] as const) {
        const row = counterRow(slot, "remainingToThreshold", appearance);
        expect(row?.valueText).toBe(String(remaining));
        expect(row?.showProgress).toBe(appearance === "ring");
        expect(row?.progressPercent).toBeCloseTo(
          appearance === "ring" ? (remaining / 3) * 100 : 0,
        );
        expect(
          counterRow(slot, "remainingToThreshold", appearance, true),
        ).toEqual(currentCount === 0 ? null : row);
      }
    },
  );

  it("uses the effective target and caps only the arc of a raw count", () => {
    const slot = { currentCount: 6, threshold: 10, effectiveThreshold: 8 };
    expect(counterRow(slot)).toMatchObject({
      valueText: "6",
      progressPercent: 75,
    });
    expect(
      counterRow({ ...slot, currentCount: 9 }, "rawWithThreshold"),
    ).toMatchObject({
      valueText: "9/8",
      progressPercent: 100,
    });
    expect(
      counterRow({ ...slot, currentCount: 5 }, "percentOfThreshold"),
    ).toMatchObject({
      valueText: "62.5%",
      progressPercent: 62.5,
    });
    expect(counterRow(slot, "remainingToThreshold")).toMatchObject({
      valueText: "2",
      progressPercent: 25,
    });
    expect(counterRow({ currentCount: 12 })).toMatchObject({
      valueText: "12",
      showProgress: false,
      progressPercent: 0,
    });
  });

  it("shows an active cooldown before counting and zero hiding", () => {
    const state = {
      freezeUntilMs: 16_000,
      freezeDurationMs: 60_000,
      effectiveFreezeDurationMs: 30_000,
    };
    for (const appearance of ["text", "ring"] as const) {
      expect(counterRow(state, "raw", appearance, true)).toMatchObject({
        valueText: formatTimerText(15_000),
        progressPercent: 50,
        showProgress: true,
        temporal: { deadlineMs: 16_000, durationMs: 30_000 },
      });
    }
    expect(
      counterRow({ isCounting: false, resetBuffActive: true }),
    ).toMatchObject({
      showProgress: true,
      temporal: { deadlineMs: 2_000, durationMs: 1_000 },
    });
  });

  it("counts a freeze down from its deadline even without a duration", () => {
    expect(frozenRow(null)).toMatchObject({
      showProgress: false,
      temporal: { deadlineMs: 4_000, durationMs: 0 },
    });
    expect(frozenRow(5_000)).toMatchObject({
      showProgress: true,
      temporal: { deadlineMs: 4_000, durationMs: 5_000 },
    });
  });

  it("has no icon of its own", () => {
    expect(frozenRow(5_000)).not.toHaveProperty("icon");
  });
});
