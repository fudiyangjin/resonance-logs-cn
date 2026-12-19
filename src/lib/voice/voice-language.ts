import type { VoiceLanguage } from "$lib/bindings";
import type { AppLocale } from "$lib/i18n/locales";

const locales = {
  zhCn: "zh-CN",
  enUs: "en-US",
  jaJp: "ja-JP",
} as const satisfies Record<VoiceLanguage, AppLocale>;

export function localeForVoiceLanguage(
  language: VoiceLanguage = "zhCn",
): AppLocale {
  return locales[language];
}

export function formatTier(tier: number, language: VoiceLanguage): string {
  switch (language) {
    case "zhCn":
      return `${tier}阶`;
    case "jaJp":
      return `${tier}階`;
    case "enUs":
      return `Tier ${tier}`;
  }
}

const ones =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens =
  "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

/** Only render numeric template arguments. Names and custom text are opaque. */
function count(n: number, language?: VoiceLanguage): string {
  if (!language || !Number.isInteger(n) || n < 1 || n > 999) return String(n);
  if (language === "enUs") {
    if (n < 20) return ones[n]!;
    if (n < 100)
      return tens[Math.floor(n / 10)]! + (n % 10 ? "-" + ones[n % 10] : "");
    return (
      ones[Math.floor(n / 100)] +
      " hundred" +
      (n % 100 ? " " + count(n % 100, language) : "")
    );
  }
  const digits = "零一二三四五六七八九";
  const japanese = language === "jaJp";
  if (!japanese && n === 2) return "两";
  const hundreds = Math.floor(n / 100);
  const tensDigit = Math.floor(n / 10) % 10;
  const units = n % 10;
  let text = hundreds
    ? (japanese && hundreds === 1 ? "" : digits[hundreds]) + "百"
    : "";
  if (tensDigit) {
    text +=
      (tensDigit === 1 && (!hundreds || japanese) ? "" : digits[tensDigit]) +
      "十";
  } else if (hundreds && units && !japanese) text += "零";
  return text + (units ? digits[units] : "");
}

export function spokenSeconds(
  seconds: number,
  language?: VoiceLanguage,
): string {
  const unit =
    language === "enUs" ? (seconds === 1 ? " second" : " seconds") : "秒";
  return count(seconds, language) + unit;
}

export function spokenStacks(stacks: number, language?: VoiceLanguage): string {
  const unit =
    language === "enUs"
      ? stacks === 1
        ? " stack"
        : " stacks"
      : language === "jaJp"
        ? "スタック"
        : "层";
  return count(stacks, language) + unit;
}
