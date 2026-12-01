<script lang="ts">
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import PanelStyleSection from "./panel-style-section.svelte";
  import ChevronDownIcon from "virtual:icons/lucide/chevron-down";
  import { t } from "$lib/i18n/index.svelte";
  import { blurOnEnter } from "$lib/utils.svelte";
  import type { MonsterMonitorEditor } from "./monster-monitor-editor.svelte";

  let { editor }: { editor: MonsterMonitorEditor } = $props();

  const addDbmEntry = $derived(editor.addDbmEntry);
  const bossDbmPanelStyle = $derived(editor.bossDbmPanelStyle);
  const commitDbmEntryName = $derived(editor.commitDbmEntryName);
  const dbmAliases = $derived(editor.dbmAliases);
  const dbmSearchKeyword = $derived(editor.dbmSearchKeyword);
  const dbmSearchResults = $derived(editor.dbmSearchResults);
  const dbmVoiceExpandedIds = $derived(editor.dbmVoiceExpandedIds);
  const defaultDbmEntryName = $derived(editor.defaultDbmEntryName);
  const removeDbmEntry = $derived(editor.removeDbmEntry);
  const toggleDbmVoiceExpanded = $derived(editor.toggleDbmVoiceExpanded);
  const updateBossDbmPanelStyle = $derived(editor.updateBossDbmPanelStyle);
</script>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.bossDbm.title")}
    </h2>
    <p class="text-muted-foreground text-sm">
      {t("monsterMonitor.bossDbm.description")}
    </p>
  </div>
</section>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.bossDbm.alias.title")}
    </h2>
    <p class="text-muted-foreground text-sm">
      {t("monsterMonitor.bossDbm.alias.description")}
    </p>
  </div>

  <div class="space-y-3">
    <input
      type="text"
      bind:value={editor.dbmSearchKeyword}
      placeholder={t("monsterMonitor.bossDbm.alias.searchPlaceholder")}
      class="border-border bg-background focus:border-primary w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
    />

    {#if dbmSearchKeyword.trim().length > 0}
      {#if dbmSearchResults.length > 0}
        <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {#each dbmSearchResults as item (item.id)}
            <button
              type="button"
              class="border-border/60 bg-muted/20 hover:bg-muted/40 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors"
              onclick={() => addDbmEntry(item.id)}
            >
              <span class="min-w-0 truncate">{item.name}</span>
              <span class="text-muted-foreground shrink-0 text-xs">
                {item.id}
              </span>
            </button>
          {/each}
        </div>
      {:else}
        <p class="text-muted-foreground text-sm">
          {t("monsterMonitor.bossDbm.alias.emptySearch")}
        </p>
      {/if}
    {/if}
  </div>

  <div class="space-y-2">
    {#if Object.keys(dbmAliases).length > 0}
      <div class="space-y-2">
        {#each Object.entries(dbmAliases) as [id, alias] (id)}
          <div
            class="border-border/60 bg-muted/20 space-y-2 rounded-lg border p-3"
          >
            <div class="teammate-order-row">
              <span class="text-muted-foreground shrink-0 text-xs">
                {id}
              </span>
              <span
                class="text-muted-foreground min-w-0 flex-1 truncate text-xs"
              >
                {defaultDbmEntryName(Number(id))}
              </span>
              <input
                type="text"
                value={alias}
                class="border-border/60 bg-background/60 text-foreground min-w-0 w-28 rounded-md border px-2 py-1 text-sm outline-none transition-colors focus:border-primary"
                {@attach blurOnEnter}
                onchange={(event) =>
                  commitDbmEntryName(Number(id), event.currentTarget)}
              />
              <button
                type="button"
                class="order-button danger"
                title={t("monsterMonitor.bossDbm.alias.remove")}
                onclick={() => removeDbmEntry(Number(id))}
              >
                {t("monsterMonitor.bossDbm.alias.remove")}
              </button>
            </div>

            <button
              type="button"
              class="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground hover:text-foreground"
              onclick={() => toggleDbmVoiceExpanded(id)}
            >
              <span>{t("monsterMonitor.bossDbm.voice.title")}</span>
              <ChevronDownIcon
                class="h-3.5 w-3.5 shrink-0 transition-transform duration-200 {dbmVoiceExpandedIds.includes(
                  id,
                )
                  ? 'rotate-180'
                  : ''}"
              />
            </button>
            {#if dbmVoiceExpandedIds.includes(id)}
              <VoiceBindingControl
                subject={{ kind: "dbm", baseSkillId: Number(id) }}
              />
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <p class="text-muted-foreground text-sm">
        {t("monsterMonitor.bossDbm.alias.empty")}
      </p>
    {/if}
  </div>
</section>

<PanelStyleSection
  panelStyle={bossDbmPanelStyle}
  updatePanelStyle={updateBossDbmPanelStyle}
  schemePanel="bossDbm"
  columnGapMax={240}
/>


<style>
  .teammate-order-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px;
    border-radius: 10px;
    border: 1px solid color-mix(in oklch, var(--border) 70%, transparent);
    background: color-mix(in oklch, var(--muted) 40%, transparent);
  }
  .order-button {
    flex: 0 0 auto;
    border-radius: 8px;
    border: 1px solid var(--border);
    padding: 4px 8px;
    color: var(--foreground, #fff);
    font-size: 12px;
    transition:
      border-color 120ms ease,
      background 120ms ease,
      color 120ms ease;
  }
  .order-button:hover:not(:disabled) {
    border-color: color-mix(in oklch, var(--primary) 60%, transparent);
    background: var(--muted);
  }
  .order-button:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
  .order-button.danger {
    color: var(--destructive, #f87171);
  }
  .order-button.danger:hover:not(:disabled) {
    border-color: color-mix(in oklch, var(--destructive) 55%, transparent);
    background: color-mix(in oklch, var(--destructive) 15%, transparent);
  }
</style>
