<script lang="ts">
  import FlameIcon from "virtual:icons/lucide/flame";
  import { t } from "$lib/i18n/index.svelte";
  import {
    activeLoadout,
    removeDamageProfileEverywhere,
    setLoadoutDamageProfile,
  } from "$lib/loadouts.svelte.js";
  import {
    createSkillDamageProfileSlot,
    renameSkillDamageProfile,
  } from "$lib/skill-damage-profile.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import PageHeader from "$lib/components/page/PageHeader.svelte";
  import HudDomainStatusBadge from "$lib/components/page/HudDomainStatusBadge.svelte";
  import HudDomainToggle from "$lib/components/page/HudDomainToggle.svelte";
  import ProfilePicker from "$lib/components/ProfilePicker.svelte";
  import HudEditButton from "$lib/components/HudEditButton.svelte";

  let { children } = $props();

  const loadout = $derived(activeLoadout());
</script>

<div class="space-y-6">
  <PageHeader
    icon={FlameIcon}
    title={t("routes.tools.skillDamage")}
    description={t("skillDamage.pageDescription")}
  >
    {#snippet status()}
      <HudDomainStatusBadge domain="damage" />
    {/snippet}
    {#snippet actions()}
      <ProfilePicker
        kind="damage"
        i18nPrefix="skillDamage.profile"
        profiles={SETTINGS.monitoring.state.skillDamage.profiles}
        activeProfileId={loadout?.damageProfileId ?? ""}
        onselect={(profileId) => {
          if (loadout) setLoadoutDamageProfile(loadout.id, profileId);
        }}
        oncreate={() => createSkillDamageProfileSlot("")}
        onrename={renameSkillDamageProfile}
        onremove={removeDamageProfileEverywhere}
      />
      <HudDomainToggle domain="damage" />
      <HudEditButton />
    {/snippet}
  </PageHeader>

  {@render children()}
</div>
