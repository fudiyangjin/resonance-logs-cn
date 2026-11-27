/**
 * @file The voice page's open tab, shared so links inside the page (and
 * from the inline binding controls) can switch tabs without relying on a
 * URL change: `goto` to the URL already shown is a no-op.
 */
import { goto } from "$app/navigation";
import { page } from "$app/state";

export const VOICE_TABS = [
  "overview",
  "voices",
  "phrases",
  "alerts",
  "advanced",
] as const;

export type VoiceTab = (typeof VOICE_TABS)[number];

const VOICE_ROUTE = "/main/voice";

/** Tab ids of earlier versions, still used by links and docs. */
const TAB_ALIASES: Record<string, VoiceTab> = {
  model: "voices",
  bindings: "overview",
};

export const voicePage = $state<{ tab: string }>({ tab: "overview" });

/** The tab a `?tab=` value names, or `null`. */
export function voiceTabOf(requested: string | null): VoiceTab | null {
  if (!requested) return null;
  const id = TAB_ALIASES[requested] ?? requested;
  return (VOICE_TABS as readonly string[]).includes(id)
    ? (id as VoiceTab)
    : null;
}

export function openVoiceTab(tab: VoiceTab): void {
  voicePage.tab = tab;
  if (page.url.pathname !== VOICE_ROUTE) void goto(`${VOICE_ROUTE}?tab=${tab}`);
}

/** Navigates to `route`, switching tabs in place for a voice page route. */
export function openRoute(route: string): void {
  const [pathname, query = ""] = route.split("?");
  const tab = voiceTabOf(/(?:^|&)tab=([^&]*)/.exec(query)?.[1] ?? null);
  if (pathname === VOICE_ROUTE && tab) openVoiceTab(tab);
  else void goto(route);
}
