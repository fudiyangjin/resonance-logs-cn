/**
 * @file Per-tier rows of a voice event (`VoiceEventConfig.tierRanges`): a
 * fantasy remodel stage range that speaks its own phrase. Pure helpers
 * shared by the phrase plan (`phrase-key.ts`) and the row editor.
 */
import type { VoiceTierRange } from "$lib/settings-store";

/** Fantasy remodel stages, lowest first. */
export const TIER_LEVELS = [0, 1, 2, 3, 4, 5] as const;
export const MAX_TIER = 5;

function clampTier(value: number): number {
  return Math.min(MAX_TIER, Math.max(0, Math.round(Number(value) || 0)));
}

/**
 * Rows as they apply: bounds clamped to 0-5 and ordered (`from <= to`),
 * sorted by their first tier, and a row overlapping an earlier one dropped.
 * Imported or shared settings go through here as well as edits.
 */
export function normalizeTierRanges(
  ranges: readonly VoiceTierRange[] | null | undefined,
): VoiceTierRange[] {
  const sorted = (ranges ?? [])
    .map((range) => {
      const from = clampTier(range.fromTier);
      const to = clampTier(range.toTier);
      return {
        ...range,
        fromTier: Math.min(from, to),
        toTier: Math.max(from, to),
      };
    })
    .sort((left, right) => left.fromTier - right.fromTier);
  const kept: VoiceTierRange[] = [];
  for (const range of sorted) {
    const last = kept.at(-1);
    if (last && range.fromTier <= last.toTier) continue;
    kept.push(range);
  }
  return kept;
}

/** Tiers no row of normalized `ranges` covers, ascending. */
export function uncoveredTiers(ranges: readonly VoiceTierRange[]): number[] {
  return TIER_LEVELS.filter(
    (tier) =>
      !ranges.some((range) => range.fromTier <= tier && tier <= range.toTier),
  );
}

/**
 * The bounds a new row takes: the highest tier no row covers (the usual
 * case being "tier 5 speaks something else"), or `null` when all are.
 */
export function nextTierRange(
  ranges: readonly VoiceTierRange[],
): { fromTier: number; toTier: number } | null {
  const tier = uncoveredTiers(ranges).at(-1);
  return tier === undefined ? null : { fromTier: tier, toTier: tier };
}

/**
 * How far row `index` of normalized `ranges` may extend without reaching
 * its neighbours, so the editor only offers bounds that keep rows apart.
 */
export function tierSpanOf(
  ranges: readonly VoiceTierRange[],
  index: number,
): { min: number; max: number } {
  const previous = ranges[index - 1];
  const next = ranges[index + 1];
  return {
    min: previous ? previous.toTier + 1 : 0,
    max: next ? next.fromTier - 1 : MAX_TIER,
  };
}
