<!--
  Top row of a monitor tab: whether this tab's panel is drawn on the HUD.
  While the whole domain is off it says so and offers to turn it on, instead
  of leaving the user wondering why a shown panel does not appear.
-->
<script lang="ts">
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import { Button } from "$lib/components/ui/button";
  import { t } from "$lib/i18n/index.svelte";
  import type { HudDomain } from "$lib/hud-domain";
  import { isHudDomainEnabled } from "$lib/hud-domain-rules.svelte";
  import { toggleHudDomainWithRestore } from "$lib/overlay-window-visibility.svelte";
  import { HUD_DOMAIN_TITLE_KEYS } from "./hud-domain-titles";

  interface Props {
    domain: HudDomain;
    shown: boolean;
    onchange: (shown: boolean) => void;
    /** Replaces the default description, e.g. to say voice keeps playing. */
    hint?: string | undefined;
  }

  let { domain, shown, onchange, hint }: Props = $props();

  const domainEnabled = $derived(isHudDomainEnabled(domain));
</script>

<div
  class="border-border/60 bg-card/40 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border px-1 py-1"
>
  <div class="min-w-60 flex-1">
    <SettingsSwitch
      checked={shown}
      onCheckedChange={onchange}
      label={t("hudPanel.showOnOverlay")}
      description={hint ?? t("hudPanel.showOnOverlayHint")}
    />
  </div>
  {#if shown && !domainEnabled}
    <div class="flex items-center gap-2 px-3 pb-2 sm:pb-0">
      <span class="text-muted-foreground text-xs">
        {t("hudPanel.domainOff", { name: t(HUD_DOMAIN_TITLE_KEYS[domain]) })}
      </span>
      <Button
        size="sm"
        onclick={() => void toggleHudDomainWithRestore(domain)}
      >
        {t("hudDomain.toggle.show")}
      </Button>
    </div>
  {/if}
</div>
