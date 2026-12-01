<script lang="ts">
  import SharePageButton from "$lib/components/share/SharePageButton.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import {
    activeSkillDamageProfile,
    pruneUnusedSkillDamageFonts,
  } from "$lib/skill-damage-profile.svelte";
  import { createSkillDamageGroup } from "$lib/skill-damage-settings";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import SkillDamageGroupEditor from "./skill-damage-group-editor.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import { Button } from "$lib/components/ui/button";

  const profile = $derived(activeSkillDamageProfile());
  const groups = $derived(profile?.groups ?? []);
  let selectedId = $state("");
  const selected = $derived(
    groups.find((group) => group.id === selectedId) ?? groups[0],
  );

  function addGroup() {
    if (!profile) return;
    const group = createSkillDamageGroup(
      `${t("skillDamage.group")} ${groups.length + 1}`,
      groups.length,
    );
    profile.groups = [...groups, group];
    selectedId = group.id;
  }

  function deleteSelectedGroup() {
    if (!profile || !selected) return;
    profile.groups = groups.filter((group) => group.id !== selected.id);
    selectedId = profile.groups[0]?.id ?? "";
    pruneUnusedSkillDamageFonts();
  }
</script>

{#if profile}
  <SettingsCard title={t("skillMonitor.main.general.title")}>
    {#snippet actions()}
      <SharePageButton domains={["damage"]} />
    {/snippet}
    <SettingsSwitch
      bind:checked={profile.autoHideInDailyScenes}
      label={t("skillDamage.autoHideInDailyScenes.label")}
      description={t("skillDamage.autoHideInDailyScenes.description")}
    />
    <div class="flex flex-wrap items-end gap-2">
      <label class="text-muted-foreground flex flex-col gap-1 text-xs">
        {t("skillDamage.group")}
        <select
          class="h-9 min-w-48 px-2 text-sm"
          value={selected?.id ?? ""}
          onchange={(event) => (selectedId = event.currentTarget.value)}
        >
          {#each groups as group (group.id)}
            <option value={group.id}>
              {group.name || t("skillDamage.defaultGroup")}
            </option>
          {/each}
        </select>
      </label>
      <Button variant="outline" onclick={addGroup}>
        {t("skillDamage.addGroup")}
      </Button>
      {#if selected}
        <Button variant="outline" class="text-destructive" onclick={deleteSelectedGroup}>
          {t("skillDamage.deleteGroup")}
        </Button>
      {/if}
    </div>
    {#if selected}
      <label class="text-muted-foreground flex flex-col gap-1 text-xs">
        {t("skillDamage.groupName")}
        <input
          class="border-input bg-background text-foreground h-9 rounded-md border px-2 text-sm"
          placeholder={t("skillDamage.defaultGroup")}
          bind:value={selected.name}
        />
      </label>
    {/if}
  </SettingsCard>
  {#if selected}
    <!-- Copied profiles share group ids, so the key includes the profile. -->
    {#key `${profile.id}:${selected.id}`}
      <SkillDamageGroupEditor group={selected} />
    {/key}
  {/if}
{/if}
