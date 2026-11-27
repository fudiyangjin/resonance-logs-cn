import type { MessageKey } from "$lib/i18n/index.svelte";
import type { VOICE_PRIORITY_TIERS } from "$lib/settings-store";

/** Label of each voice priority tier. */
export const PRIORITY_LABEL_KEYS = {
  default: "voice.binding.priority.default",
  low: "voice.binding.priority.low",
  medium: "voice.binding.priority.medium",
  high: "voice.binding.priority.high",
  urgent: "voice.binding.priority.urgent",
} satisfies Record<(typeof VOICE_PRIORITY_TIERS)[number]["id"], MessageKey>;
