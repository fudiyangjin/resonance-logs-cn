<!--
  Compact picker, in the page header, for which sub-profile of one kind the
  *active loadout* references, plus new / copy / rename / delete. Profiles
  are shared resources (several loadouts may point at one); `/main/loadouts`
  manages the loadouts themselves.
-->
<script lang="ts">
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import CheckIcon from "virtual:icons/lucide/check";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import NameInputDialog from "$lib/components/NameInputDialog.svelte";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import { getLocale, t, type MessageKey } from "$lib/i18n/index.svelte";
  import { activeLoadout, listLoadouts } from "$lib/loadouts.svelte";
  import { loadoutsSharingProfiles } from "$lib/loadout-lifecycle";
  import {
    profileDisplayName,
    type MonitorProfileKind,
  } from "$lib/profile-switcher-utils";

  type ProfileEntry = { id: string; name?: string };

  interface Props {
    kind: MonitorProfileKind;
    /** i18n namespace holding title/pickerDescription/new/rename/renamePrompt/delete/deleteConfirm. */
    i18nPrefix:
      | "skillMonitor.profile"
      | "monsterMonitor.profile"
      | "live.profile"
      | "skillDamage.profile";
    profiles: readonly ProfileEntry[];
    activeProfileId: string;
    onselect: (profileId: string) => void;
    /** Creates a profile and returns its id. */
    oncreate: () => string;
    onrename: (profileId: string, name: string) => void;
    onremove: (profileId: string) => void;
    /** Copies the active profile for the current loadout only. */
    oncopy?: (() => void) | undefined;
    /** Option text; defaults to the profile's display name. */
    copyLabel?: string;
    optionLabel?: (profile: ProfileEntry, index: number) => string;
  }

  let {
    kind,
    i18nPrefix,
    profiles,
    activeProfileId,
    onselect,
    oncreate,
    onrename,
    onremove,
    oncopy,
    copyLabel,
    optionLabel,
  }: Props = $props();

  const label = (key: string) => t(`${i18nPrefix}.${key}` as MessageKey);
  const activeIndex = $derived(
    Math.max(
      0,
      profiles.findIndex((profile) => profile.id === activeProfileId),
    ),
  );
  const activeProfile = $derived(profiles[activeIndex]);
  const sharedWith = $derived.by(() => {
    const owner = activeLoadout();
    if (!owner || kind === "live") return "";
    return new Intl.ListFormat(getLocale()).format(
      loadoutsSharingProfiles(owner, [kind], listLoadouts()).map(
        (item) => item.name,
      ),
    );
  });

  function textOf(profile: ProfileEntry, index: number): string {
    return optionLabel
      ? optionLabel(profile, index)
      : profileDisplayName(kind, profile.name, index);
  }

  let menuOpen = $state(false);
  let renameOpen = $state(false);
  let renameDefault = $state("");
  let renameTargetId = $state<string | null>(null);
  let deleteOpen = $state(false);
  let deleteTargetId = $state<string | null>(null);

  function select(profileId: string) {
    onselect(profileId);
    menuOpen = false;
  }

  function create() {
    onselect(oncreate());
    menuOpen = false;
  }

  function copy() {
    oncopy?.();
    menuOpen = false;
  }

  function startRename() {
    if (!activeProfile) return;
    renameTargetId = activeProfile.id;
    renameDefault = activeProfile.name ?? "";
    menuOpen = false;
    renameOpen = true;
  }

  function handleRenameConfirm(name: string) {
    const trimmed = name.trim();
    if (!trimmed || !renameTargetId) return;
    onrename(renameTargetId, trimmed);
    renameTargetId = null;
  }

  function startRemove() {
    if (!activeProfile || profiles.length <= 1) return;
    deleteTargetId = activeProfile.id;
    menuOpen = false;
    deleteOpen = true;
  }

  function handleDeleteConfirm() {
    if (!deleteTargetId) return;
    onremove(deleteTargetId);
    deleteTargetId = null;
  }
</script>

<Popover.Root bind:open={menuOpen}>
  <Popover.Trigger
    class="group border-input dark:bg-input/30 hover:bg-accent dark:hover:bg-input/50 focus-visible:ring-ring/50 inline-flex h-9 max-w-72 min-w-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
    title={label("pickerDescription")}
  >
    <span class="text-muted-foreground shrink-0">{label("title")}</span>
    <span class="text-foreground truncate font-medium">
      {activeProfile ? textOf(activeProfile, activeIndex) : ""}
    </span>
    <ChevronDown
      class="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-200 group-data-[state=open]:rotate-180"
      aria-hidden="true"
    />
  </Popover.Trigger>
  <Popover.Content class="w-72 p-1" align="end" side="bottom" sideOffset={6}>
    <p class="text-muted-foreground px-2 pt-1.5 pb-2 text-xs leading-relaxed">
      {label("pickerDescription")}
    </p>
    {#if sharedWith}
      <p
        class="bg-muted text-foreground mx-1 mb-1 rounded px-2 py-1.5 text-xs leading-relaxed wrap-anywhere"
      >
        {t("profile.sharedLayoutHint", { names: sharedWith })}
      </p>
    {/if}
    <div
      class="max-h-64 overflow-y-auto"
      role="listbox"
      aria-label={label("title")}
    >
      {#each profiles as profile, index (profile.id)}
        {@const current = profile.id === activeProfile?.id}
        <button
          type="button"
          role="option"
          aria-selected={current}
          class="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors {current
            ? 'bg-muted text-foreground font-medium'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'}"
          onclick={() => select(profile.id)}
        >
          <CheckIcon
            class="h-3.5 w-3.5 shrink-0 {current ? '' : 'invisible'}"
            aria-hidden="true"
          />
          <span class="truncate">{textOf(profile, index)}</span>
        </button>
      {/each}
    </div>
    <div class="border-border/60 mt-1 flex flex-wrap gap-1 border-t px-1 pt-1">
      <button type="button" class="menu-action" onclick={create}>
        {label("new")}
      </button>
      {#if oncopy}
        <button type="button" class="menu-action" onclick={copy}>
          {copyLabel ?? t("skillMonitor.profile.copy")}
        </button>
      {/if}
      <button type="button" class="menu-action" onclick={startRename}>
        {label("rename")}
      </button>
      <button
        type="button"
        class="menu-action danger ml-auto"
        onclick={startRemove}
        disabled={profiles.length <= 1}
      >
        {label("delete")}
      </button>
    </div>
  </Popover.Content>
</Popover.Root>

<NameInputDialog
  bind:open={renameOpen}
  title={label("rename")}
  defaultValue={renameDefault}
  placeholder={label("renamePrompt")}
  onconfirm={handleRenameConfirm}
/>

<ConfirmDialog
  bind:open={deleteOpen}
  title={label("delete")}
  description={label("deleteConfirm")}
  confirmText={t("common.delete")}
  cancelText={t("common.cancel")}
  onconfirm={handleDeleteConfirm}
  variant="destructive"
/>

<style>
  .menu-action {
    border-radius: 0.25rem;
    padding: 0.375rem 0.5rem;
    font-size: 0.75rem;
    color: var(--foreground);
    transition: background-color 150ms ease;
  }

  .menu-action:hover:not(:disabled) {
    background: color-mix(in oklch, var(--muted) 70%, transparent);
  }

  .menu-action.danger {
    color: var(--destructive);
  }

  .menu-action.danger:hover:not(:disabled) {
    background: color-mix(in oklch, var(--destructive) 12%, transparent);
  }

  .menu-action:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
</style>
