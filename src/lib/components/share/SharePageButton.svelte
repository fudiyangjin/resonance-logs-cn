<script lang="ts">
  /**
   * "Share this page": opens the share wizard for the active loadout with
   * only this page's content selected.
   */
  import Share2Icon from "virtual:icons/lucide/share-2";
  import { Button } from "$lib/components/ui/button";
  import PublishDialog from "$lib/components/share/PublishDialog.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { activeLoadout } from "$lib/loadouts.svelte.js";
  import type { Domain } from "$lib/share/types";

  let { domains }: { domains: readonly Domain[] } = $props();

  let open = $state(false);
  const loadout = $derived(activeLoadout());
</script>

<Button
  variant="outline"
  size="sm"
  disabled={!loadout}
  onclick={() => (open = true)}
>
  <Share2Icon aria-hidden="true" />
  {t("share.entry.sharePage")}
</Button>

<PublishDialog bind:open loadoutId={loadout?.id ?? null} {domains} />
