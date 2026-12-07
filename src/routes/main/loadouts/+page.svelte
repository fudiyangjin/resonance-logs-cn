<script lang="ts">
  /**
   * @file Loadout management page: create/rename/duplicate/delete top-level
   * loadouts, reassign which skill/monster sub-profile each one references,
   * apply built-in class presets, and import/export loadouts as JSON.
   */
  import PageHeader from "$lib/components/page/PageHeader.svelte";
  import { Button } from "$lib/components/ui/button";
  import LayersIcon from "virtual:icons/lucide/layers";
  import PlusIcon from "virtual:icons/lucide/plus";
  import CopyIcon from "virtual:icons/lucide/copy";
  import Trash2Icon from "virtual:icons/lucide/trash-2";
  import DownloadIcon from "virtual:icons/lucide/download";
  import UploadIcon from "virtual:icons/lucide/upload";
  import CheckIcon from "virtual:icons/lucide/check";
  import { t, getLocale } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import {
    activeLoadout,
    createLoadout,
    createLoadoutFromPreset,
    duplicateLoadout,
    listLoadouts,
    removeLoadout,
    renameLoadout,
    setLoadoutDamageProfile,
    setLoadoutLinkedTalentStage,
    setLoadoutLiveProfile,
    setLoadoutMonsterProfile,
    setLoadoutSkillProfile,
    switchLoadout,
  } from "$lib/loadouts.svelte.js";
  import { profileDisplayName } from "$lib/profile-switcher-utils";
  import { buildLoadoutPresets } from "$lib/config/loadout-presets";
  import {
    TALENT_STAGE_SPECS,
    talentStageIconPath,
    talentStageOptions,
  } from "$lib/config/talent-stages";
  import { formatClassSpecLabel } from "$lib/class-labels";
  import { liveSceneStore } from "$lib/stores/live-topics.svelte";
  import { toast } from "svelte-sonner";
  import NameInputDialog from "$lib/components/NameInputDialog.svelte";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import LoadoutPresetCard from "$lib/components/LoadoutPresetCard.svelte";
  import ImportDialog from "$lib/components/share/ImportDialog.svelte";
  import ImportHistory from "$lib/components/share/ImportHistory.svelte";
  import HistoryIcon from "virtual:icons/lucide/history";
  import PublishDialog from "$lib/components/share/PublishDialog.svelte";

  let historyOpen = $state(false);
  let historyTarget = $state<string | null>(null);
  function showHistory(id: string | null) {
    historyTarget = id;
    historyOpen = true;
  }

  const loadouts = $derived(listLoadouts());
  const active = $derived(activeLoadout());
  const skillProfiles = $derived(SETTINGS.skillMonitor.state.profiles);
  const monsterProfiles = $derived(SETTINGS.monsterMonitor.state.profiles);
  const liveProfiles = $derived(SETTINGS.monitoring.state.liveMeter.profiles);
  const damageProfiles = $derived(
    SETTINGS.monitoring.state.skillDamage.profiles,
  );
  const presets = $derived(buildLoadoutPresets(getLocale()));
  const specOptions = talentStageOptions();
  const specGroups = $derived.by(() => {
    const groups = new Map<string, typeof specOptions>();
    for (const option of specOptions) {
      const list = groups.get(option.className) ?? [];
      list.push(option);
      groups.set(option.className, list);
    }
    return [...groups.entries()];
  });
  const detectedSpecLabel = $derived.by(() => {
    const stageId = liveSceneStore.data?.localTalentStageCfgId ?? null;
    if (stageId === null) return t("loadout.autoSwitch.unknown");
    const specName = TALENT_STAGE_SPECS[stageId];
    if (!specName) return t("loadout.autoSwitch.unknown");
    const className = specOptions.find((o) => o.specName === specName)?.className ?? "";
    return formatClassSpecLabel(className, specName);
  });

  // Dialog states
  let nameDialogOpen = $state(false);
  let nameDialogTitle = $state("");
  let nameDialogDefaultValue = $state("");
  let nameDialogCallback = $state<(name: string) => void>(() => {});

  let confirmDialogOpen = $state(false);
  let confirmDialogTitle = $state("");
  let confirmDialogDescription = $state("");
  let confirmDialogCallback = $state<() => void>(() => {});
  let deleteTargetId = $state<string | null>(null);

  function skillProfileName(id: string, index: number): string {
    const profile = skillProfiles.find((p) => p.id === id);
    const trimmed = profile?.name?.trim();
    if (trimmed) return trimmed;
    return index === 0
      ? t("skillMonitor.defaults.defaultProfileName")
      : t("skillMonitor.defaults.profileName", { index: index + 1 });
  }

  function monsterProfileName(id: string, index: number): string {
    const profile = monsterProfiles.find((p) => p.id === id);
    const trimmed = profile?.name?.trim();
    if (trimmed) return trimmed;
    return index === 0
      ? t("monsterMonitor.defaults.defaultProfileName")
      : t("monsterMonitor.defaults.profileName", { index: index + 1 });
  }

  function liveProfileName(id: string, index: number): string {
    const profile = liveProfiles.find((p) => p.id === id);
    const trimmed = profile?.name?.trim();
    if (trimmed) return trimmed;
    return index === 0
      ? t("live.defaults.defaultProfileName")
      : t("live.defaults.profileName", { index: index + 1 });
  }

  function handleNewLoadout() {
    nameDialogTitle = t("loadout.page.new");
    nameDialogDefaultValue = "";
    nameDialogCallback = (name) => createLoadout({ name });
    nameDialogOpen = true;
  }

  function handleRename(id: string, currentName: string) {
    nameDialogTitle = t("loadout.page.rename");
    nameDialogDefaultValue = currentName;
    nameDialogCallback = (name) => renameLoadout(id, name);
    nameDialogOpen = true;
  }

  function handleDuplicate(id: string) {
    duplicateLoadout(id);
  }

  function handleDelete(id: string) {
    if (loadouts.length <= 1) return;
    deleteTargetId = id;
    confirmDialogTitle = t("loadout.page.delete");
    confirmDialogDescription = t("loadout.page.deleteConfirm");
    confirmDialogCallback = () => {
      if (deleteTargetId) removeLoadout(deleteTargetId);
      deleteTargetId = null;
    };
    confirmDialogOpen = true;
  }

  function handleApplyPreset(preset: (typeof presets)[number]) {
    createLoadoutFromPreset(preset);
    toast.success(t("loadout.page.presetApplied", { name: preset.name }));
  }

  function handleLinkedSpecChange(loadoutId: string, event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value;
    setLoadoutLinkedTalentStage(loadoutId, value === "" ? null : Number(value));
  }

  let publishOpen = $state(false);
  let publishLoadoutId = $state<string | null>(null);
  let importOpen = $state(false);

  function handleShare(id: string) {
    publishLoadoutId = id;
    publishOpen = true;
  }
</script>

<NameInputDialog
  bind:open={nameDialogOpen}
  title={nameDialogTitle}
  defaultValue={nameDialogDefaultValue}
  placeholder={t("loadout.page.namePrompt")}
  onconfirm={nameDialogCallback}
/>

<ConfirmDialog
  bind:open={confirmDialogOpen}
  title={confirmDialogTitle}
  description={confirmDialogDescription}
  confirmText={t("common.delete")}
  cancelText={t("common.cancel")}
  onconfirm={confirmDialogCallback}
  variant="destructive"
/>

<PublishDialog bind:open={publishOpen} loadoutId={publishLoadoutId} />
<ImportDialog bind:open={importOpen} />
<ImportHistory bind:open={historyOpen} target={historyTarget} />

<div class="space-y-6">
  <PageHeader
    icon={LayersIcon}
    title={t("loadout.page.title")}
    description={t("loadout.page.description")}
  >
    {#snippet actions()}
      <Button variant="outline" onclick={() => (importOpen = true)}>
        <UploadIcon aria-hidden="true" />
        {t("loadout.page.importButton")}
      </Button>
      <Button variant="outline" onclick={() => showHistory(null)}>
        <HistoryIcon aria-hidden="true" class="size-4" />
        {t("share.history.title")}
      </Button>
      <Button onclick={handleNewLoadout}>
        <PlusIcon aria-hidden="true" />
        {t("loadout.page.new")}
      </Button>
    {/snippet}
  </PageHeader>

  <div
    class="border-border/60 bg-card/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <label class="flex cursor-pointer items-center gap-2.5">
      <input
        type="checkbox"
        class="accent-primary h-4 w-4"
        bind:checked={SETTINGS.loadouts.state.autoSwitchBySpec}
      />
      <span class="text-foreground text-sm font-medium">
        {t("loadout.autoSwitch.toggle")}
      </span>
    </label>
    <span class="text-muted-foreground text-sm">
      {t("loadout.autoSwitch.detected")}: <span class="text-foreground">{detectedSpecLabel}</span>
    </span>
  </div>

  <div
    class="border-border/60 bg-card/40 overflow-hidden rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <div class="px-4 pt-4">
      <h2 class="text-foreground text-base font-semibold">
        {t("loadout.page.loadoutsTitle")}
      </h2>
    </div>
    <div class="space-y-3 p-4">
      {#each loadouts as loadout (loadout.id)}
        {@const isActive = loadout.id === active?.id}
        <div
          class="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-3.5"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 items-center gap-2.5">
              {#if isActive}
                <span
                  class="text-primary inline-flex shrink-0 items-center gap-1 text-xs font-medium"
                >
                  <CheckIcon class="h-3.5 w-3.5" />
                  {t("loadout.page.active")}
                </span>
              {/if}
              <span class="text-foreground truncate font-medium"
                >{loadout.name}</span
              >
              {#if loadout.linkedTalentStageCfgId !== null && talentStageIconPath(loadout.linkedTalentStageCfgId)}
                <img
                  src={talentStageIconPath(loadout.linkedTalentStageCfgId)}
                  alt=""
                  title={TALENT_STAGE_SPECS[loadout.linkedTalentStageCfgId] ?? ""}
                  class="h-5 w-5 shrink-0 rounded-sm object-contain"
                />
              {/if}
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              {#if !isActive}
                <button
                  type="button"
                  class="border-border/60 text-foreground hover:bg-muted/40 rounded border px-2.5 py-1.5 text-xs transition-colors"
                  onclick={() => switchLoadout(loadout.id)}
                >
                  {t("loadout.page.activate")}
                </button>
              {/if}
              <button
                type="button"
                class="border-border/60 text-foreground hover:bg-muted/40 rounded border px-2.5 py-1.5 text-xs transition-colors"
                onclick={() => handleRename(loadout.id, loadout.name)}
              >
                {t("loadout.page.rename")}
              </button>
              <button
                type="button"
                title={t("loadout.page.duplicate")}
                class="border-border/60 text-foreground hover:bg-muted/40 flex h-7 w-7 items-center justify-center rounded border transition-colors"
                onclick={() => handleDuplicate(loadout.id)}
              >
                <CopyIcon class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={t("share.entry.share")}
                class="border-border/60 text-foreground hover:bg-muted/40 flex h-7 w-7 items-center justify-center rounded border transition-colors"
                onclick={() => handleShare(loadout.id)}
              >
                <DownloadIcon class="h-3.5 w-3.5" />
              </button>
              <Button size="sm" variant="ghost" title={t("share.history.title")} aria-label={t("share.history.title")} onclick={() => showHistory(loadout.id)}>
                <HistoryIcon aria-hidden="true" class="size-4" />
              </Button>
              <button
                type="button"
                title={t("loadout.page.delete")}
                class="border-border/60 text-destructive hover:bg-destructive/10 disabled:text-muted-foreground flex h-7 w-7 items-center justify-center rounded border transition-colors disabled:hover:bg-transparent"
                onclick={() => handleDelete(loadout.id)}
                disabled={loadouts.length <= 1}
              >
                <Trash2Icon class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("loadout.page.skillProfileLabel")}
              <select
                class="px-2.5 py-1.5 text-sm"
                value={loadout.skillProfileId}
                onchange={(event) =>
                  setLoadoutSkillProfile(
                    loadout.id,
                    (event.currentTarget as HTMLSelectElement).value,
                  )}
              >
                {#each skillProfiles as profile, idx (profile.id)}
                  <option value={profile.id}
                    >{skillProfileName(profile.id, idx)}</option
                  >
                {/each}
              </select>
            </label>
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("loadout.page.monsterProfileLabel")}
              <select
                class="px-2.5 py-1.5 text-sm"
                value={loadout.monsterProfileId}
                onchange={(event) =>
                  setLoadoutMonsterProfile(
                    loadout.id,
                    (event.currentTarget as HTMLSelectElement).value,
                  )}
              >
                {#each monsterProfiles as profile, idx (profile.id)}
                  <option value={profile.id}
                    >{monsterProfileName(profile.id, idx)}</option
                  >
                {/each}
              </select>
            </label>
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("loadout.page.liveProfileLabel")}
              <select
                class="px-2.5 py-1.5 text-sm"
                value={loadout.liveProfileId}
                onchange={(event) =>
                  setLoadoutLiveProfile(
                    loadout.id,
                    (event.currentTarget as HTMLSelectElement).value,
                  )}
              >
                {#each liveProfiles as profile, idx (profile.id)}
                  <option value={profile.id}
                    >{liveProfileName(profile.id, idx)}</option
                  >
                {/each}
              </select>
            </label>
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("loadout.page.damageProfileLabel")}
              <select
                class="px-2.5 py-1.5 text-sm"
                value={loadout.damageProfileId}
                onchange={(event) =>
                  setLoadoutDamageProfile(
                    loadout.id,
                    (event.currentTarget as HTMLSelectElement).value,
                  )}
              >
                {#each damageProfiles as profile, idx (profile.id)}
                  <option value={profile.id}
                    >{profileDisplayName("damage", profile.name, idx)}</option
                  >
                {/each}
              </select>
            </label>
            <label class="text-muted-foreground flex flex-col gap-1 text-xs">
              {t("loadout.page.linkedSpecLabel")}
              <select
                class="px-2.5 py-1.5 text-sm"
                value={loadout.linkedTalentStageCfgId === null
                  ? ""
                  : String(loadout.linkedTalentStageCfgId)}
                onchange={(event) => handleLinkedSpecChange(loadout.id, event)}
              >
                <option value="">{t("loadout.page.linkedSpecNone")}</option>
                {#each specGroups as [className, options] (className)}
                  <optgroup label={formatClassSpecLabel(className)}>
                    {#each options as option (option.cfgId)}
                      <option value={String(option.cfgId)}
                        >{formatClassSpecLabel(
                          option.className,
                          option.specName,
                        )}</option
                      >
                    {/each}
                  </optgroup>
                {/each}
              </select>
            </label>
          </div>
        </div>
      {/each}
    </div>
  </div>

  <div
    class="border-border/60 bg-card/40 overflow-hidden rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <div class="px-4 pt-4">
      <h2 class="text-foreground text-base font-semibold">
        {t("loadout.page.presetsTitle")}
      </h2>
      <p class="text-muted-foreground mt-0.5 text-xs">
        {t("loadout.page.presetsDescription")}
      </p>
    </div>
    <div class="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
      {#each presets as preset (preset.id)}
        <LoadoutPresetCard
          {preset}
          onselect={() => handleApplyPreset(preset)}
        />
      {/each}
    </div>
  </div>
</div>
