import {
  findAnySkillByBaseId,
  getCounterDisplayLabel,
  getCounterRules,
  getSeasonCultivateFactorRuleMap,
  type CounterRulePreset,
} from "$lib/skill-mappings";
import {
  getBuffCategoryLabel,
  getBuffIdsByCategory,
  resolveBuffCategoryKey,
  resolveBuffDisplayName,
} from "$lib/config/buff-name-table";
import { resolveBuffIcon } from "$lib/buff-icons";
import { rowIconsOn, type HudIcon } from "$lib/hud-text-row";
import { buffIconDirUrlPrefix } from "$lib/buff-icon-dir.svelte";
import type {
  CustomPanelDisplayRow,
  IconBuffDisplay,
  SkillDisplay,
  TextBuffDisplay,
} from "./overlay-types";
import {
  buildBuffTextRow,
  buildPanelAreaRows,
  buildSequenceCompositeRow,
  computeDisplay,
  formatTimerText,
  getBuffRemainingMs,
  getBuffTemporalValue,
  getCustomPanelDisplayRow,
  isBuffActive,
  isFocusMissing,
  resolveAlertState,
  withFantasyTierSuffix,
  withFocusMember,
  withRowIcon,
  type BuffRowContext,
  type CustomPanelRowContext,
  type RowIconResolver,
} from "./overlay-utils";
import { t } from "$lib/i18n/index.svelte";
import { resourceValue } from "$lib/resource-bar";
import { ensureBuffAlerts } from "$lib/settings-store";
import {
  activeProfile,
  buffAliases,
  buffComposites,
  buffDisplayMode,
  buffIconOverrides,
  buffPriorityIds,
  configuredBuffPlan,
  customPanelGroups,
  factorSlotLabels,
  expandedMonitoredBuffIds,
  enabledPanelAttrs,
  monitoredBuffCategories,
  monitoredBuffIds,
  monitoredSkillIds,
  resolvedUserCounterRules,
  selectedClassKey,
  textBuffMaxVisible,
  textBuffPanelStyle,
} from "./overlay-profile.svelte.js";
import {
  buffMap,
  buffDefinitions,
  cdMap,
  counterMap,
  factorCounterMap,
  fightResMap,
  isLayoutScaffold,
  seasonActiveTemplateIds,
  seasonCultivateFactorSlotItemIds,
  seasonCultivateSeasonId,
} from "./overlay-runtime.svelte.js";
import type { InlineBuffEntry } from "$lib/settings-store";
import { overlayNow } from "./overlay-clock.svelte.js";
import { hudProjectionRevision } from "$lib/hud-temporal.svelte.js";
import { isOrdinaryBuff } from "$lib/buff-monitor-plan";
import { buffIconSourceId, isSequenceComposite } from "$lib/buff-composites";
import {
  buildRuntimeFactorPlan,
  type RuntimeFactorPlan,
} from "./buff-display-plan";

export const GAME_PROJECTION_DEADLINE_SOURCE = "game-overlay:display";

const _normalizedBuffGroups = $derived.by(
  () => configuredBuffPlan().buffGroups,
);

const _individualMonitorAllGroup = $derived.by(
  () => configuredBuffPlan().individualMonitorAllGroup,
);

const _panelAreaRows = $derived.by(() =>
  buildPanelAreaRows(activeProfile(), enabledPanelAttrs()),
);

const _counterRuleMap = $derived.by(() => {
  const map = new Map<number, CounterRulePreset>();
  for (const rule of getCounterRules()) {
    map.set(rule.ruleId, rule);
  }
  for (const rule of resolvedUserCounterRules()) {
    map.set(rule.ruleId, rule);
  }
  return map;
});

const _seasonCultivateFactorRuleMap = $derived.by(() =>
  getSeasonCultivateFactorRuleMap(),
);

const _runtimeFactorPlan = $derived.by(() =>
  buildRuntimeFactorPlan(configuredBuffPlan().hasFactorPanel, {
    seasonId: seasonCultivateSeasonId(),
    slotItemIds: seasonCultivateFactorSlotItemIds(),
    activeTemplateIds: seasonActiveTemplateIds(),
  }),
);

function buildSeasonNodeRows(
  factorPlan: RuntimeFactorPlan,
  context: CustomPanelRowContext,
): CustomPanelDisplayRow[] {
  const nextRows: CustomPanelDisplayRow[] = [];
  for (const buff of factorPlan.nodeBuffs) {
    const entry: InlineBuffEntry = {
      id: `season_node_buff_${buff.buffId}`,
      sourceType: "buff",
      sourceId: buff.buffId,
      label: context.resolveName(buff.buffId),
      format: "timer",
    };
    const row = getCustomPanelDisplayRow(entry, context);
    if (row) nextRows.push(row);
  }
  return nextRows;
}

/** The fields an icon-area buff takes from its icon. */
function iconBuffImage(
  icon: HudIcon,
): Pick<IconBuffDisplay, "iconSrc" | "fallbackSrc"> {
  return icon.fallbackSrc
    ? { iconSrc: icon.src, fallbackSrc: icon.fallbackSrc }
    : { iconSrc: icon.src };
}

const _buffSnapshot = $derived.by(() => {
  void hudProjectionRevision(GAME_PROJECTION_DEADLINE_SOURCE);
  const now = Date.now();
  const configuredPlan = configuredBuffPlan();
  const factorPlan = _runtimeFactorPlan;
  const explicitSelectedBuffIds = monitoredBuffIds();
  const priorityIds = buffPriorityIds();
  const buffDefinitionsMap = buffDefinitions();
  const composites = buffComposites();
  // Text rows only: a sequence composite shows its member's name, never an
  // icon-area slot.
  const sequenceComposites = new Map(
    composites
      .filter(isSequenceComposite)
      .map((composite) => [composite.id, composite] as const),
  );
  const iconOverrides = buffIconOverrides();
  const iconDirUrl = buffIconDirUrlPrefix();
  const panelGroups = customPanelGroups();
  const currentBuffMap = buffMap();
  const alertMap = ensureBuffAlerts(activeProfile()?.buffAlerts);
  const resolveAlert = (baseId: number) => alertMap[String(baseId)];
  const currentBuffAliases = buffAliases();
  const nextActiveBuffIds = new Set<number>();
  const nextIconBuffs: IconBuffDisplay[] = [];
  const nextTextBuffs: TextBuffDisplay[] = [];
  const nextCustomPanelRowsByGroup = new Map<string, CustomPanelDisplayRow[]>();
  let nextDeadlineMs: number | null = null;
  const includeDeadline = (deadlineMs: number) => {
    if (deadlineMs <= now) return;
    if (nextDeadlineMs === null || deadlineMs < nextDeadlineMs) {
      nextDeadlineMs = deadlineMs;
    }
  };
  const resolveName = (id: number) =>
    resolveBuffDisplayName(id, currentBuffAliases);
  const iconOf = (faceId: number) =>
    resolveBuffIcon(
      faceId,
      buffDefinitionsMap.get(faceId)?.spriteFile,
      iconOverrides,
      iconDirUrl,
    );
  // A composite's row wears its face's icon, like its icon-area slot.
  const rowIconOf: RowIconResolver = (buffId) =>
    iconOf(buffIconSourceId(buffId, composites));
  // Only sequence composites can show an icon in the text panel: any other
  // buff is there because it has none. The classic rows draw no icon.
  const textStyle = textBuffPanelStyle();
  const textRowContext: BuffRowContext = {
    now,
    resolveName,
    resolveAlert,
    iconOf:
      textStyle.displayMode !== "classic" && rowIconsOn("textBuff", textStyle)
        ? rowIconOf
        : undefined,
  };
  for (const [baseId, buff] of currentBuffMap) {
    if (buff.durationMs > 0) {
      includeDeadline(buff.createTimeMs + buff.durationMs);
    }

    const remaining = getBuffRemainingMs(buff, now);
    // A most-urgent composite outlives its shown member running out.
    const focusMissing = isFocusMissing(buff, now);
    if (isBuffActive(buff, now) || focusMissing) {
      nextActiveBuffIds.add(baseId);
    } else {
      continue;
    }
    if (!isOrdinaryBuff(configuredPlan, baseId)) continue;

    const sequence = sequenceComposites.get(baseId);
    if (sequence) {
      const row = buildSequenceCompositeRow(
        `buff_${baseId}`,
        sequence,
        buff,
        "timer",
        textRowContext,
      );
      if (row) nextTextBuffs.push(row);
      continue;
    }

    if (
      buff.durationMs <= 0 &&
      buff.layer <= 1 &&
      !buff.focus &&
      !configuredPlan.ordinaryIds.has(baseId)
    )
      continue;

    // A most-urgent composite wears its focused member's icon, override and
    // name, any other composite its icon member's icon and override; the
    // slot (position, alert rule) stays the composite's.
    const faceId = buff.focus?.memberId ?? buffIconSourceId(baseId, composites);
    const label = withFantasyTierSuffix(
      withFocusMember(resolveName(baseId), buff, resolveName),
      buff,
    );
    const name = buff.focus
      ? withFantasyTierSuffix(resolveName(faceId), buff)
      : label;
    const timeText = focusMissing
      ? t("gameOverlay.buff.memberMissing")
      : formatTimerText(remaining);
    const alertRule = focusMissing ? undefined : resolveAlert(baseId);
    const alert = resolveAlertState(alertRule, remaining, buff.durationMs);
    const temporal = focusMissing
      ? undefined
      : getBuffTemporalValue(buff, alertRule);
    const icon = iconOf(faceId);

    if (icon) {
      nextIconBuffs.push({
        baseId,
        name,
        ...iconBuffImage(icon),
        text: timeText,
        layer: focusMissing ? 0 : buff.layer,
        ...(focusMissing ? { inactive: true } : {}),
        ...(alert ? { alert } : {}),
        ...(temporal ? { temporal } : {}),
      });
    } else {
      const row = buildBuffTextRow(
        `buff_${baseId}`,
        label,
        buff,
        now,
        false,
        false,
        resolveAlert,
      );
      if (row) nextTextBuffs.push(row);
    }
  }

  // With no member present a sequence composite is not published at all, so
  // its "ready" row comes from the definition.
  for (const composite of sequenceComposites.values()) {
    if (!composite.showReady || currentBuffMap.has(composite.id)) continue;
    if (!isOrdinaryBuff(configuredPlan, composite.id)) continue;
    const row = buildSequenceCompositeRow(
      `buff_${composite.id}`,
      composite,
      undefined,
      "timer",
      textRowContext,
    );
    if (row) nextTextBuffs.push(row);
  }

  if (isLayoutScaffold()) {
    const iconIds = new Set(nextIconBuffs.map((buff) => buff.baseId));
    const textIds = new Set(nextTextBuffs.map((buff) => buff.key));
    for (const baseId of explicitSelectedBuffIds) {
      if (!isOrdinaryBuff(configuredPlan, baseId)) continue;
      if (iconIds.has(baseId) || textIds.has(`buff_${baseId}`)) continue;
      const name = resolveName(baseId);
      const icon = rowIconOf(baseId);
      if (icon) {
        nextIconBuffs.push({
          baseId,
          name,
          ...iconBuffImage(icon),
          text: "--",
          layer: 1,
          isPlaceholder: true,
        });
      } else {
        const row = buildBuffTextRow(
          `buff_${baseId}`,
          name,
          {
            baseId,
            durationMs: 0,
            createTimeMs: now,
            layer: 1,
            sourceRemodelLevel: null,
          },
          now,
          true,
        );
        if (row) nextTextBuffs.push(row);
      }
    }
  }

  const sortBuffPriority = getBuffPrioritySorter(priorityIds);
  nextIconBuffs.sort((left, right) => {
    const [leftPriority, leftBaseId] = sortBuffPriority(left.baseId);
    const [rightPriority, rightBaseId] = sortBuffPriority(right.baseId);
    return leftPriority - rightPriority || leftBaseId - rightBaseId;
  });
  nextTextBuffs.sort((left, right) => {
    const [leftPriority, leftBaseId] = sortBuffPriority(
      getTextBuffBaseId(left),
    );
    const [rightPriority, rightBaseId] = sortBuffPriority(
      getTextBuffBaseId(right),
    );
    return leftPriority - rightPriority || leftBaseId - rightBaseId;
  });

  for (const group of panelGroups) {
    const nextRows: CustomPanelDisplayRow[] = [];
    const rowIcons = rowIconsOn("customGroup", group.style)
      ? rowIconOf
      : undefined;
    if (group.kind === "seasonCultivateFactor") {
      const factorContext: CustomPanelRowContext = {
        now,
        resolveName,
        resolveAlert,
        iconOf: rowIcons,
        buffMap: currentBuffMap,
        counterMap: factorCounterMap(),
        counterRuleMap: _seasonCultivateFactorRuleMap,
      };
      if (factorPlan.mode === "node") {
        nextRows.push(...buildSeasonNodeRows(factorPlan, factorContext));
      } else if (factorPlan.mode === "factor") {
        const effectBuffIds = new Set<number>();
        const effectBuffEntries: InlineBuffEntry[] = [];
        for (const item of factorPlan.legacyItems) {
          const rule = _seasonCultivateFactorRuleMap.get(item.ruleId);
          if (!rule) continue;
          const customLabel = item.slotTemplateId
            ? factorSlotLabels()[item.slotTemplateId]
            : undefined;
          const entry: InlineBuffEntry = {
            id: `season_cultivate_factor_${item.itemId}`,
            sourceType: "counter",
            sourceId: item.ruleId,
            counterSlotId: rule.effectSlots[0]?.slotId ?? 1,
            hideWhenZero: group.hideZeroCounters === true,
            label: customLabel || rule.name,
            format: "timer",
          };
          const row = getCustomPanelDisplayRow(entry, factorContext);
          if (row) nextRows.push(row);
          for (const buffId of item.effectBuffIds) {
            if (effectBuffIds.has(buffId)) continue;
            effectBuffIds.add(buffId);
            effectBuffEntries.push({
              id: `season_cultivate_factor_effect_${item.itemId}_${buffId}`,
              sourceType: "buff",
              sourceId: buffId,
              label: resolveName(buffId),
              format: "timer",
            });
          }
        }
        for (const entry of effectBuffEntries) {
          const row = getCustomPanelDisplayRow(entry, factorContext);
          if (row) {
            nextRows.push(row);
            continue;
          }
          if (!isLayoutScaffold()) continue;
          const placeholderRow = withRowIcon(
            buildBuffTextRow(
              `inline_buff_${entry.id}`,
              entry.label,
              {
                baseId: entry.sourceId,
                durationMs: 0,
                createTimeMs: now,
                layer: 1,
                sourceRemodelLevel: null,
              },
              now,
              true,
              true,
              resolveAlert,
            ),
            rowIcons?.(entry.sourceId),
          );
          if (placeholderRow) nextRows.push(placeholderRow);
        }
      }
    } else {
      const manualContext: CustomPanelRowContext = {
        appearance: group.appearance,
        now,
        resolveName,
        resolveAlert,
        iconOf: rowIcons,
        buffMap: currentBuffMap,
        counterMap: counterMap(),
        counterRuleMap: _counterRuleMap,
        sequenceComposites,
      };
      for (const entry of group.entries) {
        const counterRule =
          entry.sourceType === "counter"
            ? _counterRuleMap.get(entry.sourceId)
            : undefined;
        const displayEntry =
          entry.sourceType === "counter"
            ? {
                ...entry,
                label: getCounterDisplayLabel({
                  ...entry,
                  ruleName: counterRule?.name,
                }),
              }
            : entry;
        const row = getCustomPanelDisplayRow(displayEntry, manualContext);
        if (row) nextRows.push(row);
      }
    }
    nextCustomPanelRowsByGroup.set(group.id, nextRows);
  }

  for (const rows of nextCustomPanelRowsByGroup.values()) {
    for (const row of rows) {
      if (row.temporal) includeDeadline(row.temporal.deadlineMs);
    }
  }

  return {
    activeBuffIds: nextActiveBuffIds,
    iconDisplayBuffs: nextIconBuffs,
    textBuffs: nextTextBuffs,
    customPanelRowsByGroup: nextCustomPanelRowsByGroup,
    nextDeadlineMs,
  };
});

// Resolve static skill metadata only when the class or visible slots change.
const _skillDefinitions = $derived.by(() => {
  const classKey = selectedClassKey();
  return new Map(
    monitoredSkillIds()
      .slice(0, 10)
      .filter(Boolean)
      .map(
        (skillId) =>
          [skillId, findAnySkillByBaseId(classKey, skillId)] as const,
      ),
  );
});

const _displayMap = $derived.by(() => {
  const now = overlayNow();
  const cds = cdMap();
  const nextDisplayMap = new Map<number, SkillDisplay>();

  for (const skillId of _skillDefinitions.keys()) {
    const cd = cds.get(skillId);
    if (!cd) continue;
    const display = computeDisplay(cd, now);
    if (display) {
      nextDisplayMap.set(skillId, display);
    }
  }
  return nextDisplayMap;
});

const _activeBuffIds = $derived.by(() => _buffSnapshot.activeBuffIds);
const _iconDisplayBuffs = $derived.by(() => _buffSnapshot.iconDisplayBuffs);
const _textBuffs = $derived.by(() => _buffSnapshot.textBuffs);
const _customPanelRowsByGroup = $derived.by(
  () => _buffSnapshot.customPanelRowsByGroup,
);
const _groupedIconBuffs = $derived.by(() => {
  if (buffDisplayMode() !== "grouped")
    return new Map<string, IconBuffDisplay[]>();
  const groups = _normalizedBuffGroups;
  const { catchAllExcludedIds } = configuredBuffPlan();
  const iconBuffs = _iconDisplayBuffs;
  const result = new Map<string, IconBuffDisplay[]>();
  for (const group of groups) {
    const maxVisible = Math.max(1, group.columns * group.rows);
    const entries = group.monitorAll
      ? iconBuffs.filter((buff) => !catchAllExcludedIds.has(buff.baseId))
      : iconBuffs.filter((buff) => group.buffIds.includes(buff.baseId));
    result.set(group.id, entries.slice(0, maxVisible));
  }
  return result;
});

const _individualModeIconBuffs = $derived.by(() => {
  if (buffDisplayMode() !== "individual") return [];
  const selected = new Set(expandedMonitoredBuffIds());
  const explicitSelected = new Set(monitoredBuffIds());
  const selectedCategories = monitoredBuffCategories();
  const visibleBuffs = _iconDisplayBuffs.filter((buff) =>
    selected.has(buff.baseId),
  );
  const explicitBuffs = visibleBuffs
    .filter((buff) => explicitSelected.has(buff.baseId))
    .map((buff) => ({
      ...buff,
      layoutKey: `buff:${buff.baseId}`,
    }));
  const categoryBuffs: IconBuffDisplay[] = [];
  for (const categoryKey of selectedCategories) {
    const activeCategoryBuff = visibleBuffs.find(
      (buff) =>
        !explicitSelected.has(buff.baseId) &&
        resolveBuffCategoryKey(buff.baseId) === categoryKey,
    );
    if (activeCategoryBuff) {
      categoryBuffs.push({
        ...activeCategoryBuff,
        layoutKey: `category:${categoryKey}`,
        categoryKey,
      });
      continue;
    }
    if (!isLayoutScaffold()) continue;
    const representativeId = getBuffIdsByCategory(categoryKey)[0];
    if (representativeId === undefined) continue;
    const icon = resolveBuffIcon(
      representativeId,
      buffDefinitions().get(representativeId)?.spriteFile,
      buffIconOverrides(),
      buffIconDirUrlPrefix(),
    );
    if (!icon) continue;
    categoryBuffs.push({
      baseId: representativeId,
      name: getBuffCategoryLabel(categoryKey),
      ...iconBuffImage(icon),
      text: "--",
      layer: 1,
      isPlaceholder: true,
      layoutKey: `category:${categoryKey}`,
      categoryKey,
    });
  }
  return [...explicitBuffs, ...categoryBuffs];
});

const _individualAllGroupBuffs = $derived.by(() => {
  if (buffDisplayMode() !== "individual" || !_individualMonitorAllGroup)
    return [];
  const { catchAllExcludedIds } = configuredBuffPlan();
  return _iconDisplayBuffs.filter(
    (buff) => !catchAllExcludedIds.has(buff.baseId),
  );
});

const _limitedTextBuffs = $derived.by(() =>
  _textBuffs.slice(0, textBuffMaxVisible()),
);

export function normalizedBuffGroups() {
  return _normalizedBuffGroups;
}

export function individualMonitorAllGroup() {
  return _individualMonitorAllGroup;
}

export function panelAreaRows() {
  return _panelAreaRows;
}

export function activeBuffIds() {
  return _activeBuffIds;
}

export function skillDefinitions() {
  return _skillDefinitions;
}

export function displayMap() {
  return _displayMap;
}

export function iconDisplayBuffs() {
  return _iconDisplayBuffs;
}

export function textBuffs() {
  return _textBuffs;
}

export function counterRuleMap() {
  return _counterRuleMap;
}

export function groupedIconBuffs() {
  return _groupedIconBuffs;
}

export function individualModeIconBuffs() {
  return _individualModeIconBuffs;
}

export function individualAllGroupBuffs() {
  return _individualAllGroupBuffs;
}

export function limitedTextBuffs() {
  return _limitedTextBuffs;
}

export function customPanelRowsByGroup() {
  return _customPanelRowsByGroup;
}

export function nextOverlayProjectionDeadline(): number | null {
  return _buffSnapshot.nextDeadlineMs;
}

/** Display value of a fight resource; `null` until the server sends it. */
export function getResourceValue(resourceId: number): number | null {
  return resourceValue(fightResMap(), resourceId);
}

function getBuffPrioritySorter(priorityIds: number[]) {
  if (priorityIds.length === 0) {
    return (baseId: number) => [Number.MAX_SAFE_INTEGER, baseId] as const;
  }

  const priorityIndex = new Map(priorityIds.map((id, idx) => [id, idx]));
  return (baseId: number) =>
    [priorityIndex.get(baseId) ?? priorityIds.length, baseId] as const;
}

function getTextBuffBaseId(row: TextBuffDisplay): number {
  const match = /^buff_(-?\d+)$/.exec(row.key);
  const baseId = match?.[1];
  return baseId ? Number.parseInt(baseId, 10) : Number.MAX_SAFE_INTEGER;
}
