export const APP_LOCALES = ["zh-CN", "en-US", "ja-JP"] as const;

export type AppLocale = (typeof APP_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "zh-CN";

export const FALLBACK_LOCALES: Record<AppLocale, AppLocale[]> = {
  "zh-CN": [],
  "en-US": ["zh-CN"],
  "ja-JP": ["zh-CN"],
};

export function isAppLocale(value: unknown): value is AppLocale {
  return (
    typeof value === "string" &&
    (APP_LOCALES as readonly string[]).includes(value)
  );
}

export function normalizeLocale(value: unknown): AppLocale {
  return isAppLocale(value) ? value : DEFAULT_LOCALE;
}

export function getLocaleFallbackChain(value: unknown): AppLocale[] {
  const locale = normalizeLocale(value);
  return [locale, ...FALLBACK_LOCALES[locale]];
}

export const LOCALE_NATIVE_NAMES: Record<AppLocale, string> = {
  "zh-CN": "简体中文",
  "en-US": "English",
  "ja-JP": "日本語",
};

export const INTRO_VIDEO_URLS: Record<AppLocale, string> = {
  "zh-CN": "https://www.bilibili.com/video/BV1z5kozEETg/",
  "en-US": "https://www.bilibili.com/video/BV18qkfz3E5X/",
  "ja-JP": "https://www.bilibili.com/video/BV1QekfzGEbP/",
};

export const USER_GUIDE_URLS: Record<AppLocale, string> = {
  "zh-CN": "https://bptimer.cn/docs/zh-CN/",
  "en-US": "https://bptimer.cn/docs/en-US/",
  "ja-JP": "https://bptimer.cn/docs/ja-JP/",
};
