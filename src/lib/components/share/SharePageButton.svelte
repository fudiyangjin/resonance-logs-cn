<script lang="ts">
  /**
   * "Share this page": opens the share wizard for the active loadout with
   * only this page's content selected.
   */
  import Share2Icon from "virtual:icons/lucide/share-2";
  import PublishDialog from "$lib/components/share/PublishDialog.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { activeLoadout } from "$lib/loadouts.svelte.js";
  import type { Domain } from "$lib/share/types";

  let { domains }: { domains: readonly Domain[] } = $props();

  let open = $state(false);
  const loadout = $derived(activeLoadout());
</script>

<button
  type="button"
  class="border-border/60 text-foreground hover:bg-muted/40 flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm transition-colors disabled:opacity-50"
  disabled={!loadout}
  onclick={() => (open = true)}
>
  <Share2Icon class="h-4 w-4" />
  {t("share.entry.sharePage")}
</button>

<PublishDialog bind:open loadoutId={loadout?.id ?? null} {domains} />
