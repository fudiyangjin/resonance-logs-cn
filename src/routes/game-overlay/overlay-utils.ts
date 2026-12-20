import type {
  BuffUpdateState,
  CounterSlotState,
  CounterUpdateState,
  SkillCdState,
} from "$lib/api";
import { formatNumber, t } from "$lib/i18n/index.svelte";
export {
  ensureCustomPanelEntries,
  ensureCustomPanelGroups,
  ensureInlineBuffEntries,
} from "$lib/custom-panel-utils";
export {
  DEFAULT_OVERLAY_SIZES,
  ensureBuffGroup,
  ensureBuffGroups,
  ensureCustomPanelStyle,
  ensureIndividualMonitorAllGroup,
  ensureOverlaySizes,
  ensurePanelAreaRowOrder,
  ensurePanelAttrs,
  ensureShieldDetailStyle,
  ensureTextBuffPanelStyle,
} from "$lib/skill-monitor-normalize";
import { ensurePanelAreaRowOrder } from "$lib/skill-monitor-normalize";
import type { BuffComposite } from "$lib/buff-composites";
import type {
  BuffAlertRule,
  CustomPanelGroup,
  InlineBuffEntry,
  InlineBuffFormat,
  OverlayPositions,
  OverlayVisibility,
  PanelAttrConfig,
  SkillMonitorProfile,
} from "$lib/settings-store";
import type {
  CounterRulePreset,
  CounterSlotDisplayMode,
} from "$lib/skill-mappings";
import {
  DEFAULT_OVERLAY_POSITIONS,
  DEFAULT_OVERLAY_VISIBILITY,
} from "./overlay-constants";
import type {
  BuffAlertState,
  CustomPanelDisplayRow,
  PanelAreaDisplayRow,
  SkillDisplay,
  TextBuffDisplay,
} from "./overlay-types";
import {
  remainingUntilMs,
  remainingProgressPercent,
  type HudTemporalValue,
} from "$lib/hud-temporal.svelte.js";
import type { HudIcon } from "$lib/hud-text-row";

type BuffAlertResolver = (baseId: number) => BuffAlertRule | undefined;

/** The icon a row shows for a buff; a composite resolves to its face. */
export type RowIconResolver = (buffId: number) => HudIcon | null;

/** What building a buff's row needs besides the buff itself. */
export type BuffRowContext = {
  now: number;
  resolveName: (baseId: number) => string;
  resolveAlert?: BuffAlertResolver | undefined;
  /** Set only when the panel draws icons. */
  iconOf?: RowIconResolver | undefined;
};

export type CustomPanelRowContext = BuffRowContext & {
  appearance?: CustomPanelGroup["appearance"];
  buffMap: ReadonlyMap<number, BuffUpdateState>;
  counterMap: ReadonlyMap<number, CounterUpdateState>;
  counterRuleMap: ReadonlyMap<number, CounterRulePreset>;
  sequenceComposites?: ReadonlyMap<number, BuffComposite> | undefined;
};

/** Puts `icon` on a freshly built row. */
export function withRowIcon<T extends CustomPanelDisplayRow | null>(
  row: T,
  icon: HudIcon | null | undefined,
): T {
  if (row && icon) row.icon = icon;
  return row;
}

export function ensureOverlayPositions(
  profile: SkillMonitorProfile,
): OverlayPositions {
  const current = profile.overlayPositions;
  return {
    skillCdGroup:
      current?.skillCdGroup ?? DEFAULT_OVERLAY_POSITIONS.skillCdGroup,
    resourceGroup:
      current?.resourceGroup ?? DEFAULT_OVERLAY_POSITIONS.resourceGroup,
    textBuffPanel:
      current?.textBuffPanel ?? DEFAULT_OVERLAY_POSITIONS.textBuffPanel,
    specialBuffGroup:
      current?.specialBuffGroup ?? DEFAULT_OVERLAY_POSITIONS.specialBuffGroup,
    panelAttrGroup:
      current?.panelAttrGroup ?? DEFAULT_OVERLAY_POSITIONS.panelAttrGroup,
    customPanelGroup:
      current?.customPanelGroup ?? DEFAULT_OVERLAY_POSITIONS.customPanelGroup,
    shieldDetailGroup:
      current?.shieldDetailGroup ?? DEFAULT_OVERLAY_POSITIONS.shieldDetailGroup,
    buffCoverageGroup:
      current?.buffCoverageGroup ?? DEFAULT_OVERLAY_POSITIONS.buffCoverageGroup,
    iconBuffPositions: current?.iconBuffPositions ?? {},
    categoryIconPositions: current?.categoryIconPositions ?? {},
  };
}

export function ensureOverlayVisibility(
  profile: SkillMonitorProfile,
): OverlayVisibility {
  const current = profile.overlayVisibility;
  return {
    showSkillCdGroup:
      current?.showSkillCdGroup ?? DEFAULT_OVERLAY_VISIBILITY.showSkillCdGroup,
    showResourceGroup:
      current?.showResourceGroup ??
      DEFAULT_OVERLAY_VISIBILITY.showResourceGroup,
    showPanelAttrGroup:
      current?.showPanelAttrGroup ??
      DEFAULT_OVERLAY_VISIBILITY.showPanelAttrGroup,
    showCustomPanelGroup:
      current?.showCustomPanelGroup ??
      DEFAULT_OVERLAY_VISIBILITY.showCustomPanelGroup,
    showShieldDetailGroup:
      current?.showShieldDetailGroup ??
      DEFAULT_OVERLAY_VISIBILITY.showShieldDetailGroup,
    showBuffCoverageGroup:
      current?.showBuffCoverageGroup ??
      DEFAULT_OVERLAY_VISIBILITY.showBuffCoverageGroup,
  };
}

export function formatAttrValue(
  value: number,
  format: PanelAttrConfig["format"],
): string {
  if (format === "integer") {
    return formatNumber(value);
  }
  return `${(value / 100).toFixed(2)}%`;
}

export function getBuffRemainingMs(
  buff: BuffUpdateState | undefined,
  now: number,
): number {
  if (!buff) return 0;
  if (buff.durationMs <= 0) return Number.POSITIVE_INFINITY;
  const end = buff.createTimeMs + buff.durationMs;
  return remainingUntilMs(end, now);
}

export function isBuffActive(
  buff: BuffUpdateState | undefined,
  now: number,
): boolean {
  if (!buff) return false;
  if (buff.durationMs <= 0) return true;
  return buff.createTimeMs + buff.durationMs > now;
}

/**
 * Whether `buff`, a most-urgent composite, shows its member as missing:
 * published so, or the shown member ran out before the next publish (the
 * backend would show it missing then, so the slot does not blink away).
 */
export function isFocusMissing(
  buff: BuffUpdateState | undefined,
  now: number,
): boolean {
  if (!buff?.focus) return false;
  return buff.focus.missing || !isBuffActive(buff, now);
}

/** "Composite · member" for a most-urgent composite; `label` otherwise. */
export function withFocusMember(
  label: string,
  buff: BuffUpdateState | undefined,
  resolveName: (baseId: number) => string,
): string {
  if (!buff?.focus) return label;
  return t("gameOverlay.buff.focusMember", {
    composite: label,
    member: resolveName(buff.focus.memberId),
  });
}

/** A most-urgent composite's missing member: dimmed, without timing. */
function missingMemberRow(key: string, label: string): CustomPanelDisplayRow {
  return {
    key,
    label,
    valueText: t("gameOverlay.buff.memberMissing"),
    progressPercent: 0,
    showProgress: false,
    inactive: true,
  };
}

export function formatTimerText(remainingMs: number): string {
  if (!Number.isFinite(remainingMs)) return t("gameOverlay.timer.infinite");
  if (remainingMs <= 0) return t("gameOverlay.timer.empty");
  if (remainingMs <= 60_000) {
    return t("gameOverlay.timer.seconds", {
      value: formatTenthsDown(remainingMs / 1000),
    });
  }
  if (remainingMs <= 3_600_000) {
    return t("gameOverlay.timer.minutes", {
      value: formatTenthsDown(remainingMs / 60_000),
    });
  }
  return t("gameOverlay.timer.hours", {
    value: formatTenthsDown(remainingMs / 3_600_000),
  });
}

export function getBuffRemainPercent(
  buff: BuffUpdateState | undefined,
  now: number,
): number {
  if (!buff || buff.durationMs <= 0) return 0;
  return remainingProgressPercent(
    getBuffRemainingMs(buff, now),
    buff.durationMs,
  );
}

export function resolveAlertState(
  rule: BuffAlertRule | undefined,
  remainingMs: number,
  durationMs: number,
): BuffAlertState | undefined {
  if (!rule || durationMs <= 0) return undefined;
  if (remainingMs > rule.thresholdSeconds * 1000) return undefined;
  return alertStateFromRule(rule);
}

function alertStateFromRule(rule: BuffAlertRule): BuffAlertState {
  return {
    highlightColor: rule.highlightColor,
    flash: rule.flash,
    flashIntervalMs: rule.flashIntervalMs ?? 600,
    applyToProgress: rule.applyToProgress ?? true,
  };
}

export function getBuffTemporalValue(
  buff: BuffUpdateState | undefined,
  alertRule?: BuffAlertRule,
): HudTemporalValue | undefined {
  if (!buff || buff.durationMs <= 0) return undefined;
  return {
    deadlineMs: buff.createTimeMs + buff.durationMs,
    durationMs: buff.durationMs,
    ...(alertRule
      ? {
          alert: {
            thresholdMs: alertRule.thresholdSeconds * 1000,
            state: alertStateFromRule(alertRule),
          },
        }
      : {}),
  };
}

/**
 * Appends the fantasy (resonance echo) tier that applied this buff, e.g.
 * "冷却缩减" -> "冷却缩减 | 5阶", when `buff.sourceRemodelLevel` is known.
 */
export function withFantasyTierSuffix(
  name: string,
  buff: BuffUpdateState,
): string {
  if (buff.sourceRemodelLevel == null) return name;
  return t("gameOverlay.buff.fantasyTierSuffix", {
    name,
    level: buff.sourceRemodelLevel,
  });
}

export function buildBuffTextRow(
  key: string,
  label: string,
  buff: BuffUpdateState,
  now: number,
  isPlaceholder = false,
  forceShow = false,
  alertResolver?: BuffAlertResolver,
): TextBuffDisplay | null {
  if (!isPlaceholder && isFocusMissing(buff, now)) {
    return missingMemberRow(key, label);
  }
  const active = isBuffActive(buff, now);
  if (!active && !isPlaceholder) return null;

  if (buff.durationMs <= 0 && buff.layer <= 1 && !isPlaceholder && !forceShow) {
    return null;
  }

  const remainingMs = getBuffRemainingMs(buff, now);
  const layer = Math.max(1, buff.layer);
  const alertRule = isPlaceholder ? undefined : alertResolver?.(buff.baseId);
  const alert = isPlaceholder
    ? undefined
    : resolveAlertState(alertRule, remainingMs, buff.durationMs);
  const temporal = isPlaceholder
    ? undefined
    : getBuffTemporalValue(buff, alertRule);

  return {
    key,
    label,
    valueText: isPlaceholder
      ? t("gameOverlay.timer.empty")
      : formatTimerText(remainingMs),
    metaText: layer > 1 ? `x${layer}` : undefined,
    progressPercent: isPlaceholder ? 0 : getBuffRemainPercent(buff, now),
    showProgress: !isPlaceholder && buff.durationMs > 0,
    ...(isPlaceholder ? { isPlaceholder: true } : {}),
    ...(alert ? { alert } : {}),
    ...(temporal ? { temporal } : {}),
  };
}

/** Always-present row that only tells whether the buff is active; the
 * timing is left out on purpose. */
function buildBuffStateRow(
  key: string,
  label: string,
  buff: BuffUpdateState | undefined,
  now: number,
): CustomPanelDisplayRow {
  if (isFocusMissing(buff, now)) return missingMemberRow(key, label);
  if (!buff || !isBuffActive(buff, now)) return inactiveStateRow(key, label);
  return activeStateRow(key, label, buff);
}

function inactiveStateRow(key: string, label: string): CustomPanelDisplayRow {
  return {
    key,
    label,
    valueText: t("gameOverlay.buff.stateInactive"),
    progressPercent: 0,
    showProgress: false,
    inactive: true,
  };
}

function activeStateRow(
  key: string,
  label: string,
  buff: BuffUpdateState,
): CustomPanelDisplayRow {
  return {
    key,
    label: withFantasyTierSuffix(label, buff),
    valueText: t("gameOverlay.buff.stateActive"),
    metaText: buff.layer > 1 ? `x${buff.layer}` : undefined,
    progressPercent: 0,
    showProgress: false,
  };
}

/** A row with a fixed value and no timing. */
function untimedRow(
  key: string,
  label: string,
  valueText: string,
): CustomPanelDisplayRow {
  return { key, label, valueText, progressPercent: 0, showProgress: false };
}

/**
 * A sequence composite's text row. While a member is present it shows that
 * member under the member's own name (an effect, then its cooldown); once
 * none is, "ready" under the composite's name if the composite shows ready,
 * otherwise nothing (or "inactive" for a state-only `format`). The slot —
 * `key` and the composite's alert rule — stays the same throughout. Its icon
 * is the member's in effect; with none, the one the sequence starts with.
 */
export function buildSequenceCompositeRow(
  key: string,
  composite: BuffComposite,
  buff: BuffUpdateState | undefined,
  format: InlineBuffFormat,
  context: BuffRowContext,
): CustomPanelDisplayRow | null {
  const memberId =
    buff?.focus && !buff.focus.missing ? buff.focus.memberId : undefined;
  const faceId = memberId ?? composite.memberIds[0];
  return withRowIcon(
    sequenceCompositeRow(key, composite, buff, memberId, format, context),
    faceId === undefined ? undefined : context.iconOf?.(faceId),
  );
}

function sequenceCompositeRow(
  key: string,
  composite: BuffComposite,
  buff: BuffUpdateState | undefined,
  memberId: number | undefined,
  format: InlineBuffFormat,
  { now, resolveName, resolveAlert }: BuffRowContext,
): CustomPanelDisplayRow | null {
  if (buff && memberId !== undefined) {
    if (format === "active") {
      return activeStateRow(key, resolveName(memberId), buff);
    }
    const label = withFantasyTierSuffix(resolveName(memberId), buff);
    // The member ran out before the next publish names the following one
    // (or none): hold the slot instead of blinking it away.
    if (!isBuffActive(buff, now)) {
      return untimedRow(key, label, t("gameOverlay.timer.empty"));
    }
    return buildBuffTextRow(key, label, buff, now, false, true, resolveAlert);
  }
  const name = resolveName(composite.id);
  if (composite.showReady) {
    return untimedRow(key, name, t("gameOverlay.buff.ready"));
  }
  return format === "active" ? inactiveStateRow(key, name) : null;
}

/** The arc tracks the displayed quantity, including charges counting down. */
function counterReadout(
  slot: CounterSlotState,
  mode: CounterSlotDisplayMode | undefined,
  ring: boolean,
) {
  const target = slot.effectiveThreshold ?? slot.threshold;
  const count =
    mode === "remainingToThreshold" && target !== null
      ? Math.max(0, target - slot.currentCount)
      : slot.currentCount;
  const hasTarget = target !== null && target > 0;
  const ratio = hasTarget ? Math.min(1, count / target) : 0;
  let valueText = String(count);
  if (hasTarget && mode === "percentOfThreshold") {
    valueText = `${Math.round(ratio * 1000) / 10}%`;
  } else if (hasTarget && mode === "rawWithThreshold") {
    valueText = `${count}/${target}`;
  }
  return {
    valueText,
    progressPercent: ring ? ratio * 100 : 0,
    showProgress: ring && hasTarget,
  };
}

export function getCustomPanelDisplayRow(
  entry: InlineBuffEntry,
  context: CustomPanelRowContext,
): CustomPanelDisplayRow | null {
  const { now, buffMap, counterMap, counterRuleMap } = context;
  if (entry.sourceType === "buff") {
    const buff = buffMap.get(entry.sourceId);
    const sequence = context.sequenceComposites?.get(entry.sourceId);
    if (sequence) {
      return buildSequenceCompositeRow(
        `inline_buff_${entry.id}`,
        sequence,
        buff,
        entry.format,
        context,
      );
    }
    // A most-urgent composite wears its focused member's icon.
    const icon = context.iconOf?.(buff?.focus?.memberId ?? entry.sourceId);
    const label = withFocusMember(
      context.resolveName(entry.sourceId),
      buff,
      context.resolveName,
    );
    if (entry.format === "active") {
      return withRowIcon(
        buildBuffStateRow(`inline_buff_${entry.id}`, label, buff, now),
        icon,
      );
    }
    if (!buff) return null;
    return withRowIcon(
      buildBuffTextRow(
        `inline_buff_${entry.id}`,
        withFantasyTierSuffix(label, buff),
        buff,
        now,
        false,
        true,
        context.resolveAlert,
      ),
      icon,
    );
  }

  const counter = counterMap.get(entry.sourceId);
  const rule = counterRuleMap.get(entry.sourceId);
  const selectedSlotId =
    entry.counterSlotId ??
    counter?.slots[0]?.slotId ??
    rule?.effectSlots[0]?.slotId;
  const selectedSlot =
    counter?.slots.find((slot) => slot.slotId === selectedSlotId) ??
    counter?.slots[0];
  const slotConfig =
    rule?.effectSlots.find((slot) => slot.slotId === selectedSlotId) ??
    rule?.effectSlots[0];
  const linkedBuff = buffMap.get(slotConfig?.resetBuffId ?? -1);
  if (!counter || !selectedSlot) {
    if (entry.hideWhenZero === true) {
      return null;
    }
    return {
      key: `counter_${entry.id}`,
      label: entry.label,
      valueText: t("gameOverlay.timer.empty"),
      progressPercent: 0,
      showProgress: false,
    };
  }
  const fixedFreezeUntilMs = selectedSlot.freezeUntilMs;
  if (
    fixedFreezeUntilMs !== null &&
    fixedFreezeUntilMs !== undefined &&
    fixedFreezeUntilMs > now
  ) {
    const fixedRemainingMs = remainingUntilMs(fixedFreezeUntilMs, now);
    const freezeDurationMs =
      selectedSlot.effectiveFreezeDurationMs ??
      selectedSlot.freezeDurationMs ??
      0;
    const progressPercent = remainingProgressPercent(
      fixedRemainingMs,
      freezeDurationMs,
    );
    return {
      key: `inline_counter_${entry.id}`,
      label: entry.label,
      valueText: formatTimerText(fixedRemainingMs),
      metaText: t("gameOverlay.counter.cooling"),
      progressPercent,
      showProgress: freezeDurationMs > 0,
      // Always temporal, even without a known duration: the countdown text
      // follows the clock and the freeze end is registered as a projection
      // deadline, instead of relying on unrelated frames to rebuild the row.
      temporal: {
        deadlineMs: fixedFreezeUntilMs,
        durationMs: freezeDurationMs,
      },
    };
  }
  if (selectedSlot.isCounting) {
    // The saved option refers to the raw count, even in remaining mode.
    if (entry.hideWhenZero === true && selectedSlot.currentCount === 0) {
      return null;
    }
    return {
      key: `inline_counter_${entry.id}`,
      label: entry.label,
      ...counterReadout(
        selectedSlot,
        slotConfig?.displayMode,
        context.appearance === "ring",
      ),
    };
  }
  const active = selectedSlot.resetBuffActive ?? isBuffActive(linkedBuff, now);
  const remainingMs = getBuffRemainingMs(linkedBuff, now);
  if (entry.hideWhenZero === true && !active) {
    return null;
  }
  return {
    key: `inline_counter_${entry.id}`,
    label: entry.label,
    valueText: active
      ? formatTimerText(remainingMs)
      : t("gameOverlay.timer.empty"),
    metaText: t("gameOverlay.counter.cooling"),
    progressPercent: getBuffRemainPercent(linkedBuff, now),
    showProgress: active && Boolean(linkedBuff && linkedBuff.durationMs > 0),
    ...(active && linkedBuff
      ? { temporal: getBuffTemporalValue(linkedBuff) }
      : {}),
  };
}

export function buildPanelAreaRows(
  activeProfile: SkillMonitorProfile | null,
  enabledPanelAttrs: PanelAttrConfig[],
): PanelAreaDisplayRow[] {
  if (!activeProfile) return [];
  const rows = ensurePanelAreaRowOrder(activeProfile, enabledPanelAttrs);
  const result: PanelAreaDisplayRow[] = [];
  for (const row of rows) {
    const attr = enabledPanelAttrs.find((item) => item.attrId === row.attrId);
    if (attr) {
      result.push({ key: `attr_${attr.attrId}`, attr });
    }
  }
  for (const attr of enabledPanelAttrs) {
    if (!result.some((row) => row.attr.attrId === attr.attrId)) {
      result.push({ key: `attr_${attr.attrId}`, attr });
    }
  }
  return result;
}

/**
 * Charge capacity (`maxCharges` / `maxValidCdTime`) rides on the cooldown
 * packet itself (`meter-data/SkillChargeTable.json` via the backend), so the
 * HUD and the voice projection derive readiness from one source.
 */
export function computeDisplay(
  cd: SkillCdState,
  now: number,
): SkillDisplay | null {
  const cdAccelerateRate = Math.max(0, cd.cdAccelerateRate ?? 0);
  const elapsed = Math.max(0, now - cd.receivedAt);
  const baseDuration = cd.duration > 0 ? Math.max(1, cd.duration) : 1;
  const reducedDuration =
    cd.duration > 0 ? Math.max(0, cd.calculatedDuration) : 0;
  const validCdScale = cd.duration > 0 ? reducedDuration / baseDuration : 1;
  const scaledValidCdTime = cd.validCdTime * validCdScale;
  const progressed = scaledValidCdTime + elapsed * (1 + cdAccelerateRate);

  if (cd.duration === -1 && cd.skillCdType === 1) {
    if (!cd.maxValidCdTime) return null;
    const chargePercent = Math.max(
      0,
      Math.min(1, cd.validCdTime / cd.maxValidCdTime),
    );
    return {
      isActive: chargePercent < 1,
      percent: 1 - chargePercent,
      text: `${Math.round(chargePercent * 100)}%`,
      usable: chargePercent >= 1,
    };
  }

  if (cd.skillCdType === 1 && cd.duration > 0) {
    const maxCharges = Math.max(1, cd.maxCharges ?? 1);
    if (maxCharges > 1) {
      const chargeDuration = Math.max(1, cd.calculatedDuration);
      const maxVct = maxCharges * chargeDuration;
      const currentVct = Math.min(maxVct, progressed);
      const chargesAvailable = Math.min(
        maxCharges,
        Math.floor(currentVct / chargeDuration),
      );
      const chargesOnCd = Math.max(0, maxCharges - chargesAvailable);
      if (chargesOnCd <= 0) {
        return {
          isActive: false,
          percent: 0,
          text: "",
          usable: true,
          chargesAvailable: maxCharges,
          maxCharges,
        };
      }
      const timeToNextCharge = Math.max(
        0,
        chargeDuration - (currentVct % chargeDuration),
      );
      const cdRate = 1 + cdAccelerateRate;
      return {
        isActive: chargesOnCd > 0,
        percent: Math.min(1, timeToNextCharge / chargeDuration),
        text: formatTenthsDown(timeToNextCharge / 1000),
        usable: chargesAvailable >= 1,
        chargesAvailable,
        maxCharges,
        // Fills once per charge until every charge is back; both ends come
        // from the packet, so the course only changes with a new packet.
        rechargeMotion: {
          kind: "countdown",
          deadlineMs: cd.receivedAt + (maxVct - scaledValidCdTime) / cdRate,
          spanMs: chargeDuration / cdRate,
          fill: true,
          periodic: true,
        },
      };
    }
  }

  const remaining =
    reducedDuration > 0 ? Math.max(0, reducedDuration - progressed) : 0;
  const duration = reducedDuration > 0 ? reducedDuration : 1;
  return {
    isActive: remaining > 0,
    percent: remaining > 0 ? Math.min(1, remaining / duration) : 0,
    text: remaining > 0 ? formatTenthsDown(remaining / 1000) : "",
    usable: remaining <= 0,
  };
}

function formatTenthsDown(value: number): string {
  return (Math.floor(Math.max(0, value) * 10) / 10).toFixed(1);
}
