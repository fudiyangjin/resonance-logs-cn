<script lang="ts">
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import ColorField from "$lib/components/ColorField.svelte";
  import PanelStyleSection from "./panel-style-section.svelte";
  import TeammateColumnColors from "./teammate-column-colors.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import {
    isTeammateDeadRowPlacement,
    type TeammatePanelStyle,
  } from "$lib/settings-store";
  import {
    resolveTeammateColumnColors,
  } from "$lib/teammate-buff-columns";
  import type { MonsterMonitorEditor } from "./monster-monitor-editor.svelte";

  let { editor }: { editor: MonsterMonitorEditor } = $props();

  const availableBuffMap = $derived(editor.availableBuffMap);
  const buffCategoryDefinitions = $derived(editor.buffCategoryDefinitions);
  const buffIconSrc = $derived(editor.buffIconSrc);
  const isSelectedTeammateBuff = $derived(editor.isSelectedTeammateBuff);
  const isSelectedTeammateBuffCategory = $derived(editor.isSelectedTeammateBuffCategory);
  const moveTeammateColumn = $derived(editor.moveTeammateColumn);
  const removeTeammateBuff = $derived(editor.removeTeammateBuff);
  const removeTeammateBuffCategory = $derived(editor.removeTeammateBuffCategory);
  const teammateColumnItems = $derived(editor.teammateColumnItems);
  const teammateColumnStyles = $derived(editor.teammateColumnStyles);
  const teammatePanelColors = $derived(editor.teammatePanelColors);
  const teammatePanelStyle = $derived(editor.teammatePanelStyle);
  const teammateSearchKeyword = $derived(editor.teammateSearchKeyword);
  const teammateSearchResults = $derived(editor.teammateSearchResults);
  const teammateSearchStatusLabel = $derived(editor.teammateSearchStatusLabel);
  const toggleTeammateBuff = $derived(editor.toggleTeammateBuff);
  const toggleTeammateBuffCategory = $derived(editor.toggleTeammateBuffCategory);
  const updateTeammateColumnStyle = $derived(editor.updateTeammateColumnStyle);
  const updateTeammatePanelStyle = $derived(editor.updateTeammatePanelStyle);
</script>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.teammate.title")}
    </h2>
  </div>

  <div class="space-y-3">
    <input
      type="text"
      bind:value={editor.teammateSearchKeyword}
      placeholder={t("monsterMonitor.teammate.placeholder")}
      class="border-border bg-background focus:border-primary w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
    />

    <div class="flex flex-wrap gap-2">
      {#each buffCategoryDefinitions as category (category.key)}
        <button
          type="button"
          class="rounded-lg border px-3 py-2 text-sm font-medium transition-colors {isSelectedTeammateBuffCategory(
            category.key,
          )
            ? 'bg-primary text-primary-foreground border-primary'
            : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
          onclick={() => toggleTeammateBuffCategory(category.key)}
        >
          {category.label} ({category.count})
        </button>
      {/each}
    </div>

    {#if teammateSearchKeyword.trim().length > 0}
      <BuffSearchResultGrid
        items={teammateSearchResults}
        {availableBuffMap}
        onSelect={toggleTeammateBuff}
        isSelected={isSelectedTeammateBuff}
        getStatusLabel={teammateSearchStatusLabel}
        getIconSrc={buffIconSrc}
        emptyMessage={t("monsterMonitor.teammate.emptySearch")}
      />
    {/if}
  </div>

  <div
    class="border-border/60 bg-background/50 space-y-3 rounded-lg border p-4"
  >
    <div>
      <div class="text-foreground text-sm font-semibold">
        {t("monsterMonitor.teammate.groupTitle")}
      </div>
    </div>
    {#if teammateColumnItems.length > 0}
      <div class="space-y-2">
        {#each teammateColumnItems as item, idx (item.key)}
          <div class="teammate-order-row">
            <span class="text-muted-foreground w-6 text-center text-xs">
              {idx + 1}
            </span>
            {#if item.kind === "buff"}
              {@const iconSrc = buffIconSrc(item.buffId)}
              {#if iconSrc}
                <img
                  src={iconSrc}
                  alt={item.label}
                  class="bg-muted/20 h-8 w-8 rounded object-contain"
                />
              {/if}
            {/if}
            <span class="text-foreground min-w-0 flex-1 truncate text-sm">
              {item.label}
            </span>
            <TeammateColumnColors
              colors={resolveTeammateColumnColors(
                teammateColumnStyles,
                item.key,
                teammatePanelColors,
              )}
              customized={teammateColumnStyles?.[item.key] !== undefined}
              onChange={(patch) =>
                updateTeammateColumnStyle(item.key, patch)}
              onReset={() => updateTeammateColumnStyle(item.key, null)}
            />
            <button
              type="button"
              class="order-button"
              onclick={() => moveTeammateColumn(item.key, "up")}
              disabled={idx === 0}
            >
              {t("monsterMonitor.priority.moveUp")}
            </button>
            <button
              type="button"
              class="order-button"
              onclick={() => moveTeammateColumn(item.key, "down")}
              disabled={idx === teammateColumnItems.length - 1}
            >
              {t("monsterMonitor.priority.moveDown")}
            </button>
            <button
              type="button"
              class="order-button danger"
              onclick={() =>
                item.kind === "buff"
                  ? removeTeammateBuff(item.buffId)
                  : removeTeammateBuffCategory(item.categoryKey)}
            >
              {t("monsterMonitor.priority.remove")}
            </button>
          </div>
        {/each}
      </div>
    {:else}
      <div class="text-muted-foreground text-xs">
        {t("monsterMonitor.buffGroups.empty")}
      </div>
    {/if}
  </div>
</section>
<PanelStyleSection
  titleKey="monsterMonitor.teammate.styleTitle"
  panelStyle={teammatePanelStyle}
  updatePanelStyle={(key, value) =>
    updateTeammatePanelStyle(key, value as TeammatePanelStyle[typeof key])}
  schemePanel="teammate"
>
  {#snippet extraFields()}
    <label class="style-field">
      <span>{t("monsterMonitor.style.rowHeight")}</span>
      <input
        type="range"
        min="16"
        max="48"
        value={teammatePanelStyle.rowHeight}
        oninput={(event) =>
          updateTeammatePanelStyle(
            "rowHeight",
            Number.parseInt(event.currentTarget.value, 10),
          )}
      />
      <strong>{teammatePanelStyle.rowHeight}px</strong>
    </label>
    <label class="style-field">
      <span>{t("monsterMonitor.style.nameColumnWidth")}</span>
      <input
        type="range"
        min="32"
        max="240"
        value={teammatePanelStyle.nameColumnWidth}
        oninput={(event) =>
          updateTeammatePanelStyle(
            "nameColumnWidth",
            Number.parseInt(event.currentTarget.value, 10),
          )}
      />
      <strong>{teammatePanelStyle.nameColumnWidth}px</strong>
    </label>
    <label class="style-field">
      <span>{t("monsterMonitor.style.buffColumnWidth")}</span>
      <input
        type="range"
        min="36"
        max="140"
        value={teammatePanelStyle.buffColumnWidth}
        oninput={(event) =>
          updateTeammatePanelStyle(
            "buffColumnWidth",
            Number.parseInt(event.currentTarget.value, 10),
          )}
      />
      <strong>{teammatePanelStyle.buffColumnWidth}px</strong>
    </label>
    <label class="style-field">
      <span>{t("monsterMonitor.style.deadRowPlacement")}</span>
      <select
        class="px-2 py-1 text-sm"
        value={teammatePanelStyle.deadRowPlacement}
        onchange={(event) => {
          const placement = event.currentTarget.value;
          if (isTeammateDeadRowPlacement(placement)) {
            updateTeammatePanelStyle("deadRowPlacement", placement);
          }
        }}
      >
        <option value="last"
          >{t("monsterMonitor.style.deadRowPlacement.last")}</option
        >
        <option value="first"
          >{t("monsterMonitor.style.deadRowPlacement.first")}</option
        >
        <option value="keep"
          >{t("monsterMonitor.style.deadRowPlacement.keep")}</option
        >
      </select>
    </label>
  {/snippet}
  {#snippet extraColors()}
    <ColorField
      label={t("monsterMonitor.style.deadNameColor")}
      value={teammatePanelStyle.deadNameColor}
      onchange={(hex) => updateTeammatePanelStyle("deadNameColor", hex)}
    />
  {/snippet}
  {#snippet footer()}
    <label
      class="border-border/60 bg-muted/20 flex items-center justify-between gap-2 rounded border px-3 py-2 text-xs"
    >
      <span class="space-y-0.5">
        <span class="text-muted-foreground block"
          >{t("monsterMonitor.style.preciseTimer")}</span
        >
        <span class="text-muted-foreground/70 block"
          >{t("monsterMonitor.style.preciseTimerHint")}</span
        >
      </span>
      <input
        type="checkbox"
        checked={teammatePanelStyle.preciseTimer}
        onchange={(event) =>
          updateTeammatePanelStyle(
            "preciseTimer",
            event.currentTarget.checked,
          )}
      />
    </label>
  {/snippet}
</PanelStyleSection>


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
  .style-field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: 12px;
    border: 1px solid color-mix(in oklch, var(--border) 70%, transparent);
    background: color-mix(in oklch, var(--muted) 40%, transparent);
    font-size: 13px;
    color: var(--foreground, #fff);
  }
  .style-field strong {
    font-size: 12px;
    color: var(--muted-foreground, rgba(255, 255, 255, 0.72));
  }
</style>
