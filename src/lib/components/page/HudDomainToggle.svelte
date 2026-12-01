<!--
  The one on/off switch of a HUD domain, in its page header. Reads the
  persisted intent, not the physical window: a scene-driven auto-hide must
  not make it read as "off" (the status badge says why it is hidden).
-->
<script lang="ts">
  import EyeIcon from "virtual:icons/lucide/eye";
  import EyeOffIcon from "virtual:icons/lucide/eye-off";
  import { Button } from "$lib/components/ui/button";
  import { t } from "$lib/i18n/index.svelte";
  import type { HudDomain } from "$lib/hud-domain";
  import { isHudDomainEnabled } from "$lib/hud-domain-rules.svelte";
  import { toggleHudDomainWithRestore } from "$lib/overlay-window-visibility.svelte";

  let { domain }: { domain: HudDomain } = $props();

  const enabled = $derived(isHudDomainEnabled(domain));

  async function toggle() {
    try {
      await toggleHudDomainWithRestore(domain);
    } catch (error) {
      console.error(`Failed to toggle HUD domain ${domain}`, error);
    }
  }
</script>

<Button
  variant={enabled ? "outline" : "default"}
  aria-pressed={enabled}
  onclick={toggle}
>
  {#if enabled}
    <EyeOffIcon aria-hidden="true" />
    {t("hudDomain.toggle.hide")}
  {:else}
    <EyeIcon aria-hidden="true" />
    {t("hudDomain.toggle.show")}
  {/if}
</Button>
