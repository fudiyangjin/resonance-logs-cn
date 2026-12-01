<script lang="ts">
  import MapIcon from "virtual:icons/lucide/map";
  import PageHeader from "$lib/components/page/PageHeader.svelte";
  import HudDomainStatusBadge from "$lib/components/page/HudDomainStatusBadge.svelte";
  import HudDomainToggle from "$lib/components/page/HudDomainToggle.svelte";
  import HudEditButton from "$lib/components/HudEditButton.svelte";
  import { t } from "$lib/i18n/index.svelte";

  let { children } = $props();
</script>

<div class="space-y-6">
  <PageHeader
    icon={MapIcon}
    title={t("minimap.title")}
    description={t("minimap.description")}
  >
    {#snippet status()}
      <HudDomainStatusBadge domain="minimap" />
    {/snippet}
    {#snippet actions()}
      <HudDomainToggle domain="minimap" />
      <HudEditButton />
    {/snippet}
  </PageHeader>

  <div class="min-h-0">
    {@render children()}
  </div>
</div>
