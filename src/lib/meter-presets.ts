import { SETTINGS } from "./settings-store";
import { COLOR_PRESETS } from "./theme-color-presets";
import type { MessageKey } from "./i18n/index.svelte";
export const SIZE_PRESETS: Record<
  string,
  {
    nameKey: MessageKey;
    descriptionKey: MessageKey;
    table: Partial<
      Record<
        | "playerRowHeight"
        | "playerFontSize"
        | "playerIconSize"
        | "tableHeaderHeight"
        | "tableHeaderFontSize"
        | "abbreviatedFontSize"
        | "skillRowHeight"
        | "skillFontSize"
        | "skillIconSize"
        | "skillHeaderHeight"
        | "skillHeaderFontSize"
        | "skillAbbreviatedFontSize"
        | "rowBorderRadius"
        | "skillRowBorderRadius",
        number
      >
    >;
    header: Partial<
      Record<
        | "windowPadding"
        | "headerPadding"
        | "headerScale"
        | "controlButtonSize"
        | "controlButtonPadding"
        | "navTabPaddingX"
        | "navTabPaddingY"
        | Extract<
            keyof typeof SETTINGS.live.headerCustomization.state,
            `${string}FontSize`
          >,
        number
      >
    >;
  }
> = {
  compact: {
    nameKey: "themes.preset.size.compact.name",
    descriptionKey: "themes.preset.size.compact.description",
    table: {
      playerRowHeight: 20,
      playerFontSize: 10,
      playerIconSize: 14,
      tableHeaderHeight: 18,
      tableHeaderFontSize: 8,
      abbreviatedFontSize: 7,
      skillRowHeight: 18,
      skillFontSize: 9,
      skillIconSize: 12,
      skillHeaderHeight: 16,
      skillHeaderFontSize: 7,
      skillAbbreviatedFontSize: 6,
      rowBorderRadius: 0,
      skillRowBorderRadius: 0,
    },
    header: {
      windowPadding: 0,
      headerPadding: 0,
      timerLabelFontSize: 9,
      timerFontSize: 12,
      activeTimerFontSize: 12,
      sceneNameFontSize: 10,
      controlButtonSize: 14,
      controlButtonPadding: 4,
      headerScale: 100,
      totalDamageLabelFontSize: 9,
      totalDamageValueFontSize: 12,
      totalDpsLabelFontSize: 9,
      totalDpsValueFontSize: 12,
      bossHealthLabelFontSize: 9,
      bossHealthNameFontSize: 10,
      bossHealthValueFontSize: 10,
      bossHealthPercentFontSize: 10,
      navTabFontSize: 8,
      navTabPaddingX: 6,
      navTabPaddingY: 3,
    },
  },
  small: {
    nameKey: "themes.preset.size.small.name",
    descriptionKey: "themes.preset.size.small.description",
    table: {
      playerRowHeight: 22,
      playerFontSize: 11,
      playerIconSize: 16,
      tableHeaderHeight: 20,
      tableHeaderFontSize: 9,
      abbreviatedFontSize: 8,
      skillRowHeight: 20,
      skillFontSize: 10,
      skillIconSize: 14,
      skillHeaderHeight: 18,
      skillHeaderFontSize: 8,
      skillAbbreviatedFontSize: 7,
      rowBorderRadius: 0,
      skillRowBorderRadius: 0,
    },
    header: {
      windowPadding: 0,
      headerPadding: 6,
      timerLabelFontSize: 10,
      timerFontSize: 14,
      activeTimerFontSize: 14,
      sceneNameFontSize: 11,
      controlButtonSize: 16,
      controlButtonPadding: 6,
      headerScale: 100,
      totalDamageLabelFontSize: 10,
      totalDamageValueFontSize: 14,
      totalDpsLabelFontSize: 10,
      totalDpsValueFontSize: 14,
      bossHealthLabelFontSize: 10,
      bossHealthNameFontSize: 11,
      bossHealthValueFontSize: 11,
      bossHealthPercentFontSize: 11,
      navTabFontSize: 9,
      navTabPaddingX: 8,
      navTabPaddingY: 4,
    },
  },
  medium: {
    nameKey: "themes.preset.size.medium.name",
    descriptionKey: "themes.preset.size.medium.description",
    table: {
      playerRowHeight: 28,
      playerFontSize: 13,
      playerIconSize: 20,
      tableHeaderHeight: 24,
      tableHeaderFontSize: 11,
      abbreviatedFontSize: 10,
      skillRowHeight: 24,
      skillFontSize: 12,
      skillIconSize: 18,
      skillHeaderHeight: 22,
      skillHeaderFontSize: 10,
      skillAbbreviatedFontSize: 9,
      rowBorderRadius: 0,
      skillRowBorderRadius: 0,
    },
    header: {
      windowPadding: 12,
      headerPadding: 8,
      timerLabelFontSize: 12,
      timerFontSize: 18,
      activeTimerFontSize: 18,
      sceneNameFontSize: 14,
      controlButtonSize: 20,
      controlButtonPadding: 8,
      headerScale: 100,
      totalDamageLabelFontSize: 14,
      totalDamageValueFontSize: 18,
      totalDpsLabelFontSize: 14,
      totalDpsValueFontSize: 18,
      bossHealthLabelFontSize: 12,
      bossHealthNameFontSize: 14,
      bossHealthValueFontSize: 14,
      bossHealthPercentFontSize: 14,
      navTabFontSize: 11,
      navTabPaddingX: 12,
      navTabPaddingY: 6,
    },
  },
  large: {
    nameKey: "themes.preset.size.large.name",
    descriptionKey: "themes.preset.size.large.description",
    table: {
      playerRowHeight: 36,
      playerFontSize: 16,
      playerIconSize: 26,
      tableHeaderHeight: 30,
      tableHeaderFontSize: 13,
      abbreviatedFontSize: 12,
      skillRowHeight: 30,
      skillFontSize: 14,
      skillIconSize: 22,
      skillHeaderHeight: 26,
      skillHeaderFontSize: 12,
      skillAbbreviatedFontSize: 11,
      rowBorderRadius: 0,
      skillRowBorderRadius: 0,
    },
    header: {
      windowPadding: 16,
      headerPadding: 12,
      timerLabelFontSize: 14,
      timerFontSize: 24,
      activeTimerFontSize: 24,
      sceneNameFontSize: 18,
      controlButtonSize: 26,
      controlButtonPadding: 10,
      headerScale: 100,
      totalDamageLabelFontSize: 16,
      totalDamageValueFontSize: 24,
      totalDpsLabelFontSize: 16,
      totalDpsValueFontSize: 24,
      bossHealthLabelFontSize: 14,
      bossHealthNameFontSize: 18,
      bossHealthValueFontSize: 18,
      bossHealthPercentFontSize: 18,
      navTabFontSize: 13,
      navTabPaddingX: 16,
      navTabPaddingY: 8,
    },
  },
};
export function applyColorPreset(presetKey: string) {
  const preset = COLOR_PRESETS[presetKey];
  if (preset) {
    SETTINGS.live.appearance.state.themeColors = {
      ...SETTINGS.live.appearance.state.themeColors,
      ...preset.vars,
    };
  }
}

export function applySizePreset(presetKey: string) {
  const preset = SIZE_PRESETS[presetKey];
  if (preset) {
    Object.assign(SETTINGS.live.tableCustomization.state, preset.table);
    Object.assign(SETTINGS.live.headerCustomization.state, preset.header);
  }
}
