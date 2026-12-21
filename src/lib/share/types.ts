/**
 * @file Shared types of the item-level share format (`docs/SCHEME_SHARING_DESIGN.md`).
 *
 * A loadout is projected into *items*: the smallest units a player can pick
 * one by one (one buff's monitor with its alert and voice, one boss DBM
 * entry, one panel's style...). A bundle carries items, not storage
 * fragments, so storage can change without breaking published bundles.
 */
import type { VoiceLanguage } from "$lib/bindings";
import type { LayoutFrame } from "$lib/hud-layout/transform";
import type { PanelLayout } from "$lib/hud-layout/model";
import type { LoadoutPart } from "$lib/loadout-lifecycle";
import type { OrderBook } from "./order-book";
import type { BuffComposite } from "$lib/buff-composites";
import type { RowStyle } from "$lib/hud-text-row";
import type { BuffAliasMap } from "$lib/settings-store";
import type { SkillDamageFont } from "$lib/skill-damage-settings";
import type { PortableProfiles } from "./profile-contract";

export const SHARE_KIND = "resonance-logs-share";
export const SHARE_FORMAT = 1;
export const SHARE_FILE_EXTENSION = "rlshare.json";
/** Upper bound of a bundle read from a file or pasted text, and of one
 * written there (`bundleText`): room for the market's 30 MiB of custom audio
 * as base64, plus items and fonts. */
export const MAX_SHARE_BUNDLE_CHARS = 48 * 1024 * 1024;

export const KIND_IDS = [
  // Skill monitor
  "skill.cd",
  "skill.cdRegion",
  "buff.monitor",
  "buff.group",
  "buff.composite",
  "buff.coverage",
  "panel.attr",
  "panel.custom",
  "counter.user",
  "counter.presetVoice",
  "skill.resources",
  "skill.options",
  "skill.style",
  "layout.skill",
  // Monster monitor
  "monster.buff",
  "monster.buffPanel",
  "monster.buffPanelStyle",
  "layout.monsterBuffPanel",
  "teammate.buff",
  "teammate.cd",
  "dbm.skill",
  "fantasy.monster",
  "entity.duration",
  "monster.skill",
  "roster.skill",
  "monster.options",
  "monster.style",
  "layout.monster",
  // DPS meter
  "challenge.group",
  "dps.columns",
  "dps.appearance",
  "dps.general",
  // Skill damage HUD
  "damage.group",
  "damage.options",
  "layout.damage",
] as const;

export type KindId = (typeof KIND_IDS)[number];

export function isMonsterPanelPresentation(kind: KindId): boolean {
  return (
    kind === "monster.buffPanelStyle" || kind === "layout.monsterBuffPanel"
  );
}

export function isKindId(value: string): value is KindId {
  return (KIND_IDS as readonly string[]).includes(value);
}

/** `content`: what is monitored; `appearance`: panel styles and switches;
 * `layout`: positions and sizes. */
export type Category = "content" | "appearance" | "layout";
/** The loadout part (one of its four profiles) an item lives in. */
export type Domain = LoadoutPart;

export type ItemRef = { kind: KindId; key: string };

export function refId(ref: { kind: string; key: string }): string {
  return `${ref.kind}|${ref.key}`;
}

/**
 * Everything one loadout holds, plus the global data its items reference.
 * Item kinds read and write this shape; it is a deep copy, never the store.
 */
export type ProfileSet = PortableProfiles & {
  /** A disabled catch-all grid has no portable group to carry its local layout. */
  parkedCatchAll?: PanelLayout;
  name: string;
  linkedTalentStageCfgId: number | null;
  globals: {
    composites: BuffComposite[];
    /** Buff names, shared by both monitor pages. */
    buffAliases: BuffAliasMap;
    /** Font id -> name of the install the set was read from. */
    fontNames: Record<string, string>;
    /** This install's shared row styles, which the set's panels may follow.
     * Never exported: `buildItems` expands the references. */
    rowStyles?: RowStyle[] | undefined;
  };
};

export type ApplyCtx = {
  /** `new`: the items build a fresh loadout; `merge`: they go into one. */
  mode: "merge" | "new";
  /** Rebuilds list order across items applied one by one. */
  orders: OrderBook;
  /** Target memberships that the player chose to keep on merge. */
  keptMonsterBuffs?: ReadonlySet<number>;
  /** A detached style/layout can be inspected even if its panel is not in the package. */
  unpacking?: boolean;
  /** Every item this apply writes (`kind|key`): what one of them holds now
   * (a skill's grid cell, say) is about to move, so it is not in the way. */
  importing: ReadonlySet<string>;
  /** Local id of a damage group's font: the bundled font when the bundle
   * carries it, else a local font of the same name, else `null`. */
  resolveFontId: (
    fontId: string | null,
    fontName: string | null,
  ) => string | null;
};

export type ItemLabel = {
  title: string;
  subtitle?: string;
};

export type ShareItem = {
  kind: string;
  v: number;
  key: string;
  data: unknown;
};

/** Custom audio a binding plays (phrase library clips imported by the
 * author, not text-to-speech). Bindings reference it as
 * `{ source: "phrase", phraseId: "clip:<id>" }`. */
export type ShareAsset = {
  id: string;
  type: "audio/wav";
  sha256: string;
  bytes: number;
  durationMs: number;
  fileName: string;
  /** The phrase's name and text, for a readable fallback and naming. */
  name: string;
  text: string;
  language: VoiceLanguage;
  /** Base64 WAV; inline in files. */
  data: string;
};

export type ShareMeta = {
  title: string;
  description: string;
  /** A whole loadout: imports default to "new loadout, everything". */
  whole: boolean;
  loadoutName: string | null;
  classKey: string | null;
  specCfgId: number | null;
  /** The game window the author's layout is lined up with
   * (`hud-layout/local-frame`); imports adapt positions from it. */
  frame: LayoutFrame | null;
};

export type ShareBundle = {
  kind: typeof SHARE_KIND;
  format: typeof SHARE_FORMAT;
  createdBy: { app: string; locale: string };
  requires: { minApp: string };
  meta: ShareMeta;
  items: ShareItem[];
  assets: ShareAsset[];
  /** Damage-number fonts the damage groups use (files only). */
  fonts: SkillDamageFont[];
};
