<!--
  Which shared style ("共享样式") a text panel follows, or none, plus new /
  rename / delete of the styles. A new style starts from the panel's current
  look; deleting one leaves every panel that followed it looking the same.
-->
<script lang="ts">
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import CheckIcon from "virtual:icons/lucide/check";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import NameInputDialog from "$lib/components/NameInputDialog.svelte";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import type { RowStyle } from "$lib/hud-text-row";

  interface Props {
    styles: readonly RowStyle[];
    /** The followed style; `undefined` while the panel has its own. */
    selected: RowStyle | undefined;
    /** `undefined`: the panel's own style. */
    onselect: (id: string | undefined) => void;
    oncreate: (name: string) => void;
    onrename: (id: string, name: string) => void;
    onremove: (id: string) => void;
    /** How many panels follow the style, for the delete confirmation. */
    useCount: (id: string) => number;
  }

  let {
    styles,
    selected,
    onselect,
    oncreate,
    onrename,
    onremove,
    useCount,
  }: Props = $props();

  let menuOpen = $state(false);
  let nameDialog = $state<"create" | "rename" | null>(null);
  let nameOpen = $state(false);
  let nameDefault = $state("");
  let deleteOpen = $state(false);
  let deleteTarget = $state<{ id: string; name: string; count: number }>();

  function select(id: string | undefined) {
    onselect(id);
    menuOpen = false;
  }

  function openName(kind: "create" | "rename") {
    nameDialog = kind;
    nameDefault =
      kind === "rename" && selected
        ? selected.name
        : t("panelStyle.rowStyle.defaultName", { index: styles.length + 1 });
    menuOpen = false;
    nameOpen = true;
  }

  function confirmName(name: string) {
    if (nameDialog === "create") oncreate(name);
    else if (nameDialog === "rename" && selected) onrename(selected.id, name);
    nameDialog = null;
  }

  function startRemove() {
    if (!selected) return;
    deleteTarget = {
      id: selected.id,
      name: selected.name,
      count: useCount(selected.id),
    };
    menuOpen = false;
    deleteOpen = true;
  }
</script>

<Popover.Root bind:open={menuOpen}>
  <Popover.Trigger
    class="group border-input dark:bg-input/30 hover:bg-accent dark:hover:bg-input/50 focus-visible:ring-ring/50 inline-flex h-9 max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
  >
    <span class="text-muted-foreground shrink-0">
      {t("panelStyle.rowStyle.label")}
    </span>
    <span class="text-foreground truncate font-medium">
      {selected ? selected.name : t("panelStyle.rowStyle.own")}
    </span>
    <ChevronDown
      class="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform duration-200 group-data-[state=open]:rotate-180"
      aria-hidden="true"
    />
  </Popover.Trigger>
  <Popover.Content class="w-72 p-1" align="start" side="bottom" sideOffset={6}>
    <p class="text-muted-foreground px-2 pt-1.5 pb-2 text-xs leading-relaxed">
      {t("panelStyle.rowStyle.description")}
    </p>
    <div
      class="max-h-64 overflow-y-auto"
      role="listbox"
      aria-label={t("panelStyle.rowStyle.label")}
    >
      {#snippet option(id: string | undefined, label: string)}
        {@const current = selected?.id === id}
        <button
          type="button"
          role="option"
          aria-selected={current}
          class="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors {current
            ? 'bg-muted text-foreground font-medium'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'}"
          onclick={() => select(id)}
        >
          <CheckIcon
            class="h-3.5 w-3.5 shrink-0 {current ? '' : 'invisible'}"
            aria-hidden="true"
          />
          <span class="truncate">{label}</span>
        </button>
      {/snippet}
      {@render option(undefined, t("panelStyle.rowStyle.own"))}
      {#each styles as style (style.id)}
        {@render option(style.id, style.name)}
      {/each}
    </div>
    <div class="border-border/60 mt-1 flex flex-wrap gap-1 border-t px-1 pt-1">
      <button
        type="button"
        class="menu-action"
        onclick={() => openName("create")}
      >
        {t("panelStyle.rowStyle.new")}
      </button>
      {#if selected}
        <button
          type="button"
          class="menu-action"
          onclick={() => openName("rename")}
        >
          {t("panelStyle.rowStyle.rename")}
        </button>
        <button
          type="button"
          class="menu-action danger ml-auto"
          onclick={startRemove}
        >
          {t("panelStyle.rowStyle.delete")}
        </button>
      {/if}
    </div>
  </Popover.Content>
</Popover.Root>

<NameInputDialog
  bind:open={nameOpen}
  title={nameDialog === "rename"
    ? t("panelStyle.rowStyle.rename")
    : t("panelStyle.rowStyle.new")}
  defaultValue={nameDefault}
  placeholder={nameDialog === "rename"
    ? t("panelStyle.rowStyle.renamePrompt")
    : t("panelStyle.rowStyle.newPrompt")}
  onconfirm={confirmName}
  oncancel={() => (nameDialog = null)}
/>

<ConfirmDialog
  bind:open={deleteOpen}
  title={t("panelStyle.rowStyle.deleteTitle", {
    name: deleteTarget?.name ?? "",
  })}
  description={t("panelStyle.rowStyle.deleteConfirm", {
    count: deleteTarget?.count ?? 0,
  })}
  confirmText={t("common.delete")}
  cancelText={t("common.cancel")}
  onconfirm={() => {
    if (deleteTarget) onremove(deleteTarget.id);
    deleteTarget = undefined;
  }}
  oncancel={() => (deleteTarget = undefined)}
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

  .menu-action:hover {
    background: color-mix(in oklch, var(--muted) 70%, transparent);
  }

  .menu-action.danger {
    color: var(--destructive);
  }

  .menu-action.danger:hover {
    background: color-mix(in oklch, var(--destructive) 12%, transparent);
  }
</style>
