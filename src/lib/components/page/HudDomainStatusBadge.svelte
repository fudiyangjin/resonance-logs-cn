<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import type { HudDomain } from "$lib/hud-domain";
  import { hudDomainStatusOf } from "$lib/hud-domain-status.svelte";
  import StatusBadge from "./StatusBadge.svelte";
  import { HUD_STATUS_LABEL_KEYS, hudStatusTone } from "./hud-domain-status-text";

  let { domain }: { domain: HudDomain } = $props();

  const status = $derived(hudDomainStatusOf(domain));
</script>

<StatusBadge tone={hudStatusTone(status)} text={t(HUD_STATUS_LABEL_KEYS[status])} />
