import type { VoicePhraseMeta } from "$lib/bindings";
import { spokenGameName } from "./bptimer-labels";
import type { AppLocale } from "$lib/i18n/locales";
import { parseManagedPhraseName, voiceLanguageForLocale } from "./phrase-key";

const languages = { zhCn: "zh", jaJp: "ja", enUs: "en" } as const;
type Language = (typeof languages)[keyof typeof languages];

const ones =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens =
  "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

/** Only applied to the numeric slot of an identified automatic template. */
function count(n: number, lang: Language): string {
  if (lang === "en") {
    if (n < 20) return ones[n]!;
    if (n < 100)
      return tens[Math.floor(n / 10)]! + (n % 10 ? "-" + ones[n % 10] : "");
    return (
      ones[Math.floor(n / 100)] +
      " hundred" +
      (n % 100 ? " " + count(n % 100, lang) : "")
    );
  }
  const digits = "零一二三四五六七八九";
  if (lang === "zh" && n === 2) return "两";
  const h = Math.floor(n / 100),
    t = Math.floor(n / 10) % 10,
    u = n % 10;
  let s = h ? (lang === "ja" && h === 1 ? "" : digits[h]) + "百" : "";
  if (t) s += (t === 1 && (!h || lang === "ja") ? "" : digits[t]) + "十";
  else if (h && u && lang === "zh") s += "零";
  return s + (u ? digits[u] : "");
}

// Key future reviewed overrides by subject, game ID, language AND original name.
// No in-game reading has been approved yet.
const readings = new Map<string, string>();
function reading(subject: string, id: string, lang: Language, name: string) {
  return readings.get(JSON.stringify([subject, id, lang, name])) ?? name;
}

function autoText(
  ruleKey: string,
  text: string,
  lang: Language,
  locale: AppLocale,
): string | null {
  const fields = ruleKey.replace(/:source[0-9a-f]{8}$/, "").split(":");
  const kind = fields[1],
    id = fields.at(-2),
    event = fields.at(-1);
  if (!kind || !id || !event) return null;
  const target = kind === "monsterBuff";
  if (target && !text.startsWith("目标")) return null;
  const label = target ? text.slice(2) : text;
  const speak = (raw: string) => {
    const name = reading(kind, id, lang, spokenGameName(kind, id, locale, raw));
    if (!target) return name;
    return { zh: "目标", ja: "対象の", en: "Target " }[lang] + name;
  };
  function suffix(zh: string, ja: string, en: string) {
    if (!label.endsWith(zh) || label.length === zh.length) return null;
    return speak(label.slice(0, -zh.length)) + { zh, ja, en }[lang];
  }
  function timed(end: string, ja: string, en: string) {
    const match = /^(.+)还有([1-9]\d{0,2})秒(.*)$/.exec(label);
    if (!match || match[3] !== end) return null;
    const n = Number(match[2]),
      number = count(n, lang);
    return (
      speak(match[1]!) +
      {
        zh: "还有" + number + "秒" + end,
        ja: "、あと" + number + "秒" + ja,
        en: en + number + (n === 1 ? " second" : " seconds"),
      }[lang]
    );
  }
  switch (kind) {
    case "buff":
    case "monsterBuff":
      if (event === "gained") return suffix("已生效", "が発動", " active");
      if (event === "lost") return suffix("已失效", "が終了", " expired");
      if (event === "expiring") return timed("失效", "で終了", " expires in ");
      if (!target && event === "stacks") {
        if (label.endsWith("叠层"))
          return suffix("叠层", "、スタック追加", " stacked");
        const match = /^(.+)已叠到([1-9]\d{0,2})层$/.exec(label);
        if (!match) return null;
        const n = Number(match[2]),
          number = count(n, lang);
        return (
          speak(match[1]!) +
          {
            zh: "已叠到" + number + "层",
            ja: "、" + number + "スタック",
            en: ", " + number + (n === 1 ? " stack" : " stacks"),
          }[lang]
        );
      }
      return null;
    case "skill":
    case "teammateFantasy":
    case "monsterSkill":
    case "rosterSkill":
      if (event === "cast") return suffix("已释放", "を発動", " cast");
      if (event === "ready") return suffix("已就绪", "が使用可能", " ready");
      if (event === "readyIn") return timed("就绪", "で使用可能", " ready in ");
      if (event === "onCast") return speak(label);
      return null;
    case "dbm":
      if (event === "onCast") return speak(label);
      if (event === "expiring") return timed("", "", " in ");
      return null;
    case "entity":
      if (event === "appeared") return suffix("已出现", "が出現", " appeared");
      if (event === "gone") return suffix("已消失", "が消滅", " gone");
      if (event === "expiring")
        return timed("消失", "で消滅", " disappears in ");
      return null;
    case "counter":
      if (event === "threshold")
        return suffix("已达到目标", "が目標に到達", " reached its target");
      if (event === "expiring") return timed("", "", " in ");
      return null;
    default:
      return null;
  }
}

/** Derive the synthesis text at dispatch without renaming the user's phrase. */
export function bptimerSpeech(
  phrase: Pick<VoicePhraseMeta, "name" | "text" | "language">,
  locale: AppLocale,
) {
  const managed = parseManagedPhraseName(phrase.name);
  const autoLang = languages[voiceLanguageForLocale(locale)];
  const spokenText =
    managed?.source === "auto"
      ? autoText(managed.ruleKey, phrase.text, autoLang, locale)
      : null;
  const language = spokenText === null ? languages[phrase.language] : autoLang;
  const short =
    spokenText !== null &&
    /^voice:(?:buff|monsterBuff|monsterSkill|rosterSkill|skill|teammateFantasy|dbm):/.test(
      managed!.ruleKey,
    ) &&
    Array.from(spokenText).length <= 32 &&
    !/[。！？!?]/.test(spokenText);
  return {
    language,
    spokenText,
    mode: short ? ("short" as const) : ("auto" as const),
  };
}
