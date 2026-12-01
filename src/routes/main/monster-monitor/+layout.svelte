<script lang="ts">
  import ShieldAlertIcon from "virtual:icons/lucide/shield-alert";
  import PaletteIcon from "virtual:icons/lucide/palette";
  import ProfileSwitcher from "./profile-switcher.svelte";
  import PageHeader from "$lib/components/page/PageHeader.svelte";
  import HudDomainStatusBadge from "$lib/components/page/HudDomainStatusBadge.svelte";
  import HudDomainToggle from "$lib/components/page/HudDomainToggle.svelte";
  import HudColorSchemeDialog from "$lib/components/HudColorSchemeDialog.svelte";
  import HudEditButton from "$lib/components/HudEditButton.svelte";
  import HudWhitePanelsHint from "$lib/components/HudWhitePanelsHint.svelte";
  import { Button } from "$lib/components/ui/button";
  import { t } from "$lib/i18n/index.svelte";

  let { children } = $props();

  let schemeDialogOpen = $state(false);
</script>

<div class="space-y-6">
  <PageHeader
    icon={ShieldAlertIcon}
    title={t("monsterMonitor.title")}
    description={t("monsterMonitor.description")}
  >
    {#snippet status()}
      <HudDomainStatusBadge domain="monster" />
    {/snippet}
    {#snippet actions()}
      <ProfileSwitcher />
      <HudDomainToggle domain="monster" />
      <HudEditButton />
      <Button variant="outline" onclick={() => (schemeDialogOpen = true)}>
        <PaletteIcon aria-hidden="true" />
        {t("hudScheme.open")}
      </Button>
    {/snippet}
  </PageHeader>

  <HudWhitePanelsHint scope="monster" onopen={() => (schemeDialogOpen = true)} />
  <HudColorSchemeDialog bind:open={schemeDialogOpen} />

  <div class="min-h-0">
    {@render children()}
  </div>
</div>
