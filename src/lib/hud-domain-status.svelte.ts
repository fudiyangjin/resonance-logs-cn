/**
 * @file The HUD domains' current status, read the same way everywhere: the
 * main window's visibility sync, the page headers and the sidebar dots.
 */
import { readHudDomainRules } from "$lib/hud-domain-rules.svelte";
import type { HudDomain } from "$lib/hud-domain";
import {
  domainRequiresSupportedScene,
  hudDomainStatus,
  type HudDomainStatus,
} from "$lib/hud-scene-visibility";
import { liveSceneStore } from "$lib/stores/live-topics.svelte";

/** Reactive inside effects and `$derived`; the main window connects the scene topic. */
export function hudDomainStatusOf(domain: HudDomain): HudDomainStatus {
  return hudDomainStatus({
    ...readHudDomainRules(domain),
    sceneId: liveSceneStore.data?.sceneId ?? null,
    requiresSupportedScene: domainRequiresSupportedScene(domain),
  });
}
