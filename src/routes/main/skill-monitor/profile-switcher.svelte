<script lang="ts">
  /**
   * @file Header picker for which skill-monitor sub-profile the *active
   * loadout* references. Skill profiles are a shared resource (multiple
   * loadouts can point at the same one). The profile's class lives in the
   * page body (`profile-class-settings.svelte`); copies share its guarded
   * write path.
   */
  import {
    SETTINGS,
    createReferenceSkillMonitorProfile,
  } from "$lib/settings-store";
  import {
    activeLoadout,
    removeSkillProfileEverywhere,
    setLoadoutSkillProfile,
  } from "$lib/loadouts.svelte.js";
  import ProfilePicker from "$lib/components/ProfilePicker.svelte";
  import { profileDisplayName } from "$lib/profile-switcher-utils";
  import { getClassConfigs } from "$lib/skill-mappings";
  import {
    editSkillProfileClass,
    skillProfileCopyName,
  } from "$lib/skill-monitor-profile.svelte.js";

  const profiles = $derived(SETTINGS.skillMonitor.state.profiles);
  const loadout = $derived(activeLoadout());
  const activeProfileId = $derived(loadout?.skillProfileId ?? "");
  const activeProfile = $derived(
    profiles.find((profile) => profile.id === activeProfileId) ?? profiles[0],
  );
  const classes = $derived(getClassConfigs());

  function className(key: string): string {
    return classes.find((config) => config.classKey === key)?.className ?? key;
  }

  function copyProfile() {
    if (!loadout || !activeProfile) return;
    editSkillProfileClass(
      {
        loadoutId: loadout.id,
        profileId: activeProfile.id,
        classKey: activeProfile.selectedClass,
      },
      activeProfile.selectedClass,
      skillProfileCopyName(activeProfile, profiles),
    );
  }

  function createProfile(): string {
    const nextProfile = createReferenceSkillMonitorProfile("");
    SETTINGS.skillMonitor.state.profiles = [...profiles, nextProfile];
    return nextProfile.id;
  }

  function renameProfile(profileId: string, name: string) {
    SETTINGS.skillMonitor.state.profiles = profiles.map((profile) =>
      profile.id === profileId ? { ...profile, name } : profile,
    );
  }
</script>

<ProfilePicker
  kind="skill"
  i18nPrefix="skillMonitor.profile"
  {profiles}
  {activeProfileId}
  onselect={(profileId) => {
    if (loadout) setLoadoutSkillProfile(loadout.id, profileId);
  }}
  oncreate={createProfile}
  onrename={renameProfile}
  onremove={removeSkillProfileEverywhere}
  oncopy={loadout && activeProfile ? copyProfile : undefined}
  optionLabel={(profile, index) => {
    const selectedClass = profiles[index]?.selectedClass ?? "";
    return `${profileDisplayName("skill", profile.name, index)} · ${className(selectedClass)}`;
  }}
/>
