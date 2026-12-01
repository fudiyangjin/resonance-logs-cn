<script lang="ts">
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import FantasyVoiceSection from "./fantasy-voice-section.svelte";
  import PanelStyleSection from "./panel-style-section.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import {
    SETTINGS,
  } from "$lib/settings-store";
  import type { MonsterMonitorEditor } from "./monster-monitor-editor.svelte";

  let { editor }: { editor: MonsterMonitorEditor } = $props();

  const addFantasy = $derived(editor.addFantasy);
  const fantasyPanelStyle = $derived(editor.fantasyPanelStyle);
  const fantasySearchKeyword = $derived(editor.fantasySearchKeyword);
  const fantasySearchResults = $derived(editor.fantasySearchResults);
  const removeFantasy = $derived(editor.removeFantasy);
  const selectedFantasyOptions = $derived(editor.selectedFantasyOptions);
  const setFantasyAlias = $derived(editor.setFantasyAlias);
  const updateFantasyPanelStyle = $derived(editor.updateFantasyPanelStyle);
</script>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.fantasy.title")}
    </h2>
  </div>

  <div class="flex flex-wrap justify-start gap-4">
    <div class="min-w-[260px]">
      <SettingsSwitch
        label={t("monsterMonitor.fantasy.showAll")}
        bind:checked={SETTINGS.monsterMonitor.state.fantasyShowAll}
      />
    </div>
  </div>

  <div class="space-y-3">
    <input
      type="text"
      bind:value={editor.fantasySearchKeyword}
      placeholder={t("monsterMonitor.fantasy.placeholder")}
      class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm outline-none transition-colors"
    />

    {#if fantasySearchKeyword.trim().length > 0}
      <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {#each fantasySearchResults as item (item.skillId)}
          <button
            type="button"
            class="border-border/60 bg-muted/20 hover:bg-muted/40 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors"
            onclick={() => addFantasy(item.skillId)}
          >
            <span class="min-w-0 truncate">{item.label}</span>
            <span class="text-muted-foreground shrink-0 text-xs">
              {item.skillId}
            </span>
          </button>
        {/each}
      </div>
      {#if fantasySearchResults.length === 0}
        <p class="text-muted-foreground text-sm">
          {t("monsterMonitor.fantasy.emptySearch")}
        </p>
      {/if}
    {/if}
  </div>

  <div class="space-y-3">
    <h3 class="text-foreground text-sm font-semibold">
      {t("monsterMonitor.fantasy.groupTitle")}
    </h3>
    <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {#each selectedFantasyOptions as item (item.skillId)}
        <div class="teammate-order-row">
          <span class="text-muted-foreground shrink-0 text-xs">
            {item.skillId}
          </span>
          <input
            type="text"
            value={item.label}
            class="border-border/60 bg-background/60 text-foreground min-w-0 flex-1 rounded-md border px-2 py-1 text-sm outline-none transition-colors focus:border-primary"
            oninput={(event) =>
              setFantasyAlias(
                item.skillId,
                (event.currentTarget as HTMLInputElement).value,
              )}
          />
          <button
            type="button"
            class="order-button danger"
            title={t("monsterMonitor.buffGroups.removeTitle")}
            onclick={() => removeFantasy(item.skillId)}
          >
            {t("monsterMonitor.priority.remove")}
          </button>
        </div>
      {:else}
        <span class="text-muted-foreground text-sm">
          {t("monsterMonitor.fantasy.empty")}
        </span>
      {/each}
    </div>
  </div>
</section>

<FantasyVoiceSection />

<PanelStyleSection
  titleKey="monsterMonitor.fantasy.styleTitle"
  panelStyle={fantasyPanelStyle}
  updatePanelStyle={updateFantasyPanelStyle}
  schemePanel="fantasy"
  showProgress={false}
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
