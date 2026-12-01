/**
 * @file This file defines the tool routes for the toolbox sidebar.
 */
import type { MessageKey } from "$lib/i18n/index.svelte";
import type { HudDomain } from "$lib/hud-domain";
import FlameIcon from "virtual:icons/lucide/flame";
import ActivityIcon from "virtual:icons/lucide/activity";
import CalculatorIcon from "virtual:icons/lucide/calculator";
import CogIcon from "virtual:icons/lucide/cog";
import HourglassIcon from "virtual:icons/lucide/hourglass";
import LayersIcon from "virtual:icons/lucide/layers";
import MapIcon from "virtual:icons/lucide/map";
import MicIcon from "virtual:icons/lucide/mic";
import PaletteIcon from "virtual:icons/lucide/palette";
import SettingsIcon from "virtual:icons/lucide/settings";
import Share2Icon from "virtual:icons/lucide/share-2";
import ShieldAlertIcon from "virtual:icons/lucide/shield-alert";
import ShieldCheckIcon from "virtual:icons/lucide/shield-check";
import SwordsIcon from "virtual:icons/lucide/swords";

type RouteDefinition = {
  labelKey: MessageKey;
  icon: typeof ActivityIcon;
};

export type ToolRoute = RouteDefinition & {
  href: string;
  /** HUD domain this page controls; the sidebar shows its status. */
  hudDomain?: HudDomain;
};

/** Left sidebar entries, in display order. */
export const TOOL_ROUTES: readonly ToolRoute[] = [
  { href: "/main/dps", labelKey: "routes.tools.dps", icon: ActivityIcon },
  {
    href: "/main/skill-monitor",
    labelKey: "routes.tools.skillMonitor",
    icon: SwordsIcon,
    hudDomain: "game",
  },
  {
    href: "/main/monster-monitor",
    labelKey: "routes.tools.monsterMonitor",
    icon: ShieldAlertIcon,
    hudDomain: "monster",
  },
  {
    href: "/main/skill-damage",
    labelKey: "routes.tools.skillDamage",
    icon: FlameIcon,
    hudDomain: "damage",
  },
  {
    href: "/main/minimap",
    labelKey: "routes.tools.minimap",
    icon: MapIcon,
    hudDomain: "minimap",
  },
  { href: "/main/voice", labelKey: "routes.tools.voice", icon: MicIcon },
  {
    href: "/main/loadouts",
    labelKey: "routes.tools.loadouts",
    icon: LayersIcon,
  },
  { href: "/main/market", labelKey: "routes.tools.market", icon: Share2Icon },
  {
    href: "/main/module-calc",
    labelKey: "routes.tools.moduleCalc",
    icon: CalculatorIcon,
  },
  {
    href: "/main/app-settings",
    labelKey: "routes.tools.appSettings",
    icon: CogIcon,
  },
];

// Sub-routes for DPS tool (tabs in the right panel)
export const DPS_SUB_ROUTES = {
  "/main/dps/history": { labelKey: "routes.dps.history", icon: HourglassIcon },
  "/main/dps/challenge": {
    labelKey: "routes.dps.challenge",
    icon: ShieldCheckIcon,
  },
  "/main/dps/themes": { labelKey: "routes.dps.themes", icon: PaletteIcon },
  "/main/dps/settings": { labelKey: "routes.dps.settings", icon: SettingsIcon },
} satisfies Record<string, RouteDefinition>;
