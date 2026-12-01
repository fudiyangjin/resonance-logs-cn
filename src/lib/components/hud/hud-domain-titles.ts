import type { MessageKey } from "$lib/i18n/index.svelte";
import type { HudDomain } from "$lib/hud-domain";

/** Each HUD domain is named after its sidebar entry everywhere. */
export const HUD_DOMAIN_TITLE_KEYS: Record<HudDomain, MessageKey> = {
  game: "routes.tools.skillMonitor",
  monster: "routes.tools.monsterMonitor",
  minimap: "routes.tools.minimap",
  damage: "routes.tools.skillDamage",
};
