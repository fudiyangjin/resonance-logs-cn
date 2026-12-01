import type { MessageKey } from "$lib/i18n/index.svelte";
import type { HudDomainStatus } from "$lib/hud-scene-visibility";
import type { StatusTone } from "./StatusBadge.svelte";

export const HUD_STATUS_LABEL_KEYS: Record<HudDomainStatus, MessageKey> = {
  on: "hudDomain.status.on",
  dailyHidden: "hudDomain.status.dailyHidden",
  unsupportedScene: "hudDomain.status.unsupportedScene",
  off: "hudDomain.status.off",
};

export function hudStatusTone(status: HudDomainStatus): StatusTone {
  if (status === "on") return "on";
  if (status === "off") return "off";
  return "warn";
}
