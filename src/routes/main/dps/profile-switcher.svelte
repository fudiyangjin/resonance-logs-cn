<script lang="ts">
  /**
   * @file Picker for which live-meter sub-profile the *active loadout*
   * references. Live profiles are a shared resource (multiple loadouts can
   * point at the same one); see `/main/loadouts` for managing loadouts and
   * duplicating/removing profiles shared across them.
   */
  import { SETTINGS } from "$lib/settings-store";
  import {
    activeLoadout,
    removeLiveProfileEverywhere,
    setLoadoutLiveProfile,
  } from "$lib/loadouts.svelte.js";
  import {
    createLiveProfile,
    getLiveProfileSnapshot,
    renameLiveProfile,
  } from "$lib/live-meter-profile.svelte.js";
  import ProfilePicker from "$lib/components/ProfilePicker.svelte";

  const loadout = $derived(activeLoadout());
  const sharing = $derived(
    SETTINGS.loadouts.state.items.filter(
      (item) => item.liveProfileId === loadout?.liveProfileId,
    ),
  );
  import { t } from "$lib/i18n/index.svelte";
</script>

<div class="flex flex-wrap items-center gap-2">
  <span class="text-muted-foreground text-xs"
    >{t("dps.config.usedBy", {
      names: sharing.map((item) => item.name).join(" / "),
    })}</span
  >

  <ProfilePicker
    kind="live"
    i18nPrefix="live.profile"
    profiles={SETTINGS.monitoring.state.liveMeter.profiles}
    activeProfileId={loadout?.liveProfileId ?? ""}
    onselect={(profileId) => {
      if (loadout) setLoadoutLiveProfile(loadout.id, profileId);
    }}
    copyLabel={t("skillMonitor.profile.copyForCurrent")}
    oncopy={() => {
      if (loadout)
        setLoadoutLiveProfile(
          loadout.id,
          createLiveProfile("", getLiveProfileSnapshot(loadout.liveProfileId)),
        );
    }}
    oncreate={() => createLiveProfile("")}
    onrename={renameLiveProfile}
    onremove={removeLiveProfileEverywhere}
  />
</div>
