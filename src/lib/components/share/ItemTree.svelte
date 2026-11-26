<script lang="ts">
  /**
   * Checkbox tree of share items: sections (an area, panel looks, layout),
   * then one collapsible group per item kind. Used by both the share and
   * the import dialog; `readonly` lists the items without checkboxes (a
   * share's details page).
   */
  import ChevronRightIcon from "virtual:icons/lucide/chevron-right";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import type { TreeGroup, TreeItem, TreeSection } from "$lib/share/tree";

  let {
    sections,
    selected,
    auto = new Set<string>(),
    readonly = false,
    onchange = () => {},
  }: {
    sections: TreeSection[];
    selected: ReadonlySet<string>;
    /** Items pulled in as dependencies of selected ones. */
    auto?: ReadonlySet<string>;
    readonly?: boolean;
    onchange?: (next: Set<string>) => void;
  } = $props();

  let expanded = $state<Record<string, boolean>>({});

  const STATE_TONE: Record<string, string> = {
    new: "text-emerald-400 border-emerald-500/40",
    differs: "text-amber-400 border-amber-500/40",
    same: "text-muted-foreground border-border/60",
    unsupported: "text-destructive border-destructive/40",
    invalid: "text-destructive border-destructive/40",
  };

  function selectable(group: TreeGroup): TreeItem[] {
    return group.items.filter((item) => !item.disabled);
  }

  function checkedCount(group: TreeGroup): number {
    return selectable(group).filter((item) => selected.has(item.id)).length;
  }

  /** The parent owns the selection; hand it a fresh, immutable copy. */
  function setMany(ids: string[], on: boolean) {
    const changed = new Set(ids);
    const kept = [...selected].filter((id) => !changed.has(id));
    onchange(new Set(on ? [...kept, ...ids] : kept));
  }

  function toggleGroup(group: TreeGroup) {
    const ids = selectable(group).map((item) => item.id);
    setMany(ids, checkedCount(group) < ids.length);
  }

  function setSection(section: TreeSection, on: boolean) {
    setMany(
      section.groups.flatMap((group) => selectable(group).map((item) => item.id)),
      on,
    );
  }

  function isOpen(group: TreeGroup): boolean {
    return expanded[group.id] ?? group.items.length <= 6;
  }

  const indeterminate = (value: () => boolean) => (node: HTMLInputElement) => {
    node.indeterminate = value();
  };
</script>

<div class="space-y-3">
  {#each sections as section (section.id)}
    <section class="border-border/60 rounded-lg border">
      <header class="bg-muted/20 flex items-center justify-between px-3 py-2">
        <span class="text-foreground text-sm font-semibold">{section.title}</span>
        <span class="flex gap-2 text-xs" class:hidden={readonly}>
          <button
            type="button"
            class="text-primary hover:underline"
            onclick={() => setSection(section, true)}>{t("share.tree.all")}</button
          >
          <button
            type="button"
            class="text-muted-foreground hover:underline"
            onclick={() => setSection(section, false)}>{t("share.tree.none")}</button
          >
        </span>
      </header>
      <div class="divide-border/40 divide-y">
        {#each section.groups as group (group.id)}
          {@const total = selectable(group).length}
          {@const count = checkedCount(group)}
          <div class="px-3 py-1.5">
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="text-muted-foreground hover:text-foreground"
                aria-label={group.title}
                onclick={() => (expanded[group.id] = !isOpen(group))}
              >
                <ChevronRightIcon
                  class="h-3.5 w-3.5 transition-transform {isOpen(group) ? 'rotate-90' : ''}"
                />
              </button>
              {#if !readonly}
                <input
                  type="checkbox"
                  class="accent-primary h-3.5 w-3.5"
                  checked={total > 0 && count === total}
                  disabled={total === 0}
                  {@attach indeterminate(() => count > 0 && count < total)}
                  onchange={() => toggleGroup(group)}
                />
              {/if}
              <span class="text-foreground text-sm">{group.title}</span>
              <span class="text-muted-foreground text-xs"
                >{readonly ? group.items.length : `${count}/${group.items.length}`}</span
              >
            </div>
            {#if isOpen(group)}
              <ul class="mt-1 space-y-0.5 pb-1 pl-9">
                {#each group.items as item (item.id)}
                  <li>
                    <label
                      class="flex items-start gap-2 text-sm {item.disabled
                        ? 'opacity-60'
                        : readonly
                          ? ''
                          : 'cursor-pointer'}"
                    >
                      {#if !readonly}
                        <input
                          type="checkbox"
                          class="accent-primary mt-0.5 h-3.5 w-3.5"
                          checked={selected.has(item.id) || auto.has(item.id)}
                          disabled={item.disabled || auto.has(item.id)}
                          onchange={(event) =>
                            setMany([item.id], event.currentTarget.checked)}
                        />
                      {/if}
                      <span class="min-w-0 flex-1">
                        <span class="text-foreground">{item.title}</span>
                        {#if item.subtitle}
                          <span class="text-muted-foreground ml-1 text-xs">{item.subtitle}</span>
                        {/if}
                        {#if item.state}
                          <span
                            class="ml-1.5 inline-block rounded border px-1 text-[10px] leading-4 {STATE_TONE[
                              item.state
                            ]}">{t(`share.state.${item.state}` as MessageKey)}</span
                          >
                        {/if}
                        {#if auto.has(item.id)}
                          <span class="text-muted-foreground block text-xs">
                            {t("share.tree.autoDep")}
                          </span>
                        {/if}
                        {#if item.note}
                          <span class="text-muted-foreground block text-xs">{item.note}</span>
                        {/if}
                        {#if item.warning}
                          <span class="block text-xs text-amber-400">{item.warning}</span>
                        {/if}
                      </span>
                    </label>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/each}
      </div>
    </section>
  {/each}
</div>
