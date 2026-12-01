<script lang="ts">
  import type { SkillMonitorEditor } from "./skill-monitor-editor.svelte";
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import BuffAlertThresholdInput from "$lib/components/buff-alert-threshold-input.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import type {
    BuffNameInfo,
  } from "$lib/config/buff-name-table";
  import type {
    BuffGroup,
  } from "$lib/settings-store";
  import { t } from "$lib/i18n/index.svelte";
  import { blurOnEnter } from "$lib/utils.svelte";
  import OverlayTextStyleFields from "$lib/components/hud/overlay-text-style-fields.svelte";
  import BuffCompositeSection from "./buff-composite-section.svelte";
  import ColorField from "$lib/components/ColorField.svelte";
  import PanelColorFields from "$lib/components/PanelColorFields.svelte";

  type BuffGroupUpdateHandler = (
    updater: (curr: BuffGroup) => BuffGroup,
  ) => void;


  interface Props {
    editor: SkillMonitorEditor;
  }

  let { editor }: Props = $props();

  const buffSearch = $derived(editor.buffSearch);
  const filteredBuffs = $derived(editor.filteredBuffs);
  const monitoredBuffIds = $derived(editor.monitoredBuffIds);
  const monitoredBuffCategories = $derived(editor.monitoredBuffCategories);
  const expandedSelectedBuffIds = $derived(editor.expandedSelectedBuffIds);
  const selectedBuffCategories = $derived(editor.selectedBuffCategories);
  const availableBuffs = $derived(editor.availableBuffs);
  const buffCategoryDefinitions = $derived(editor.buffCategoryDefinitions);
  const availableBuffMap = $derived(editor.availableBuffMap);
  const buffAliasSectionExpanded = $derived(editor.buffAliasSectionExpanded);
  const setBuffAliasSectionExpanded = $derived(editor.setBuffAliasSectionExpanded);
  const buffAliasSearch = $derived(editor.buffAliasSearch);
  const setBuffAliasSearch = $derived(editor.setBuffAliasSearch);
  const buffAliasSearchResults = $derived(editor.buffAliasSearchResults);
  const buffAliasEditingBuffId = $derived(editor.buffAliasEditingBuffId);
  const setBuffAliasEditingBuffId = $derived(editor.setBuffAliasEditingBuffId);
  const configuredBuffAliasIds = $derived(editor.configuredBuffAliasIds);
  const getBuffDisplayName = $derived(editor.getBuffDisplayName);
  const getBuffDefaultName = $derived(editor.getBuffDefaultName);
  const getBuffAlias = $derived(editor.getBuffAlias);
  const setBuffAlias = $derived(editor.setBuffAlias);
  const resetBuffAlias = $derived(editor.resetBuffAlias);
  const buffIconSectionExpanded = $derived(editor.buffIconSectionExpanded);
  const setBuffIconSectionExpanded = $derived(editor.setBuffIconSectionExpanded);
  const buffIconSearch = $derived(editor.buffIconSearch);
  const setBuffIconSearch = $derived(editor.setBuffIconSearch);
  const buffIconSearchResults = $derived(editor.buffIconSearchResults);
  const buffIconEditingBuffId = $derived(editor.buffIconEditingBuffId);
  const setBuffIconEditingBuffId = $derived(editor.setBuffIconEditingBuffId);
  const configuredBuffIconIds = $derived(editor.configuredBuffIconIds);
  const getBuffIconPreviewSrc = $derived(editor.getBuffIconPreviewSrc);
  const hasBuffIconOverride = $derived(editor.hasBuffIconOverride);
  const chooseBuffIconImage = $derived(editor.chooseBuffIconImage);
  const resetBuffIcon = $derived(editor.resetBuffIcon);
  const isBuffSelected = $derived(editor.isBuffSelected);
  const isBuffCategorySelected = $derived(editor.isBuffCategorySelected);
  const toggleBuff = $derived(editor.toggleBuff);
  const toggleBuffCategory = $derived(editor.toggleBuffCategory);
  const clearBuffs = $derived(editor.clearBuffs);
  const setBuffSearch = $derived(editor.setBuffSearch);
  const buffDisplayMode = $derived(editor.buffDisplayMode);
  const setBuffDisplayMode = $derived(editor.setBuffDisplayMode);
  const textBuffMaxVisible = $derived(editor.textBuffMaxVisible);
  const setTextBuffMaxVisible = $derived(editor.setTextBuffMaxVisible);
  const textBuffPanelStyle = $derived(editor.textBuffPanelStyle);
  const setTextBuffPanelDisplayMode = $derived(editor.setTextBuffPanelDisplayMode);
  const setTextBuffPanelGap = $derived(editor.setTextBuffPanelGap);
  const setTextBuffPanelFontSize = $derived(editor.setTextBuffPanelFontSize);
  const setTextBuffPanelColumnGap = $derived(editor.setTextBuffPanelColumnGap);
  const applyTextBuffPanelColors = $derived(editor.applyTextBuffPanelColors);
  const setTextBuffPanelTextShadowEnabled = $derived(editor.setTextBuffPanelTextShadowEnabled);
  const setTextBuffPanelBackgroundEnabled = $derived(editor.setTextBuffPanelBackgroundEnabled);
  const setTextBuffPanelBackgroundOpacity = $derived(editor.setTextBuffPanelBackgroundOpacity);
  const overlayTextStyle = $derived(editor.overlayTextStyle);
  const globalPrioritySearch = $derived(editor.globalPrioritySearch);
  const globalPrioritySearchResults = $derived(editor.globalPrioritySearchResults);
  const setGlobalPrioritySearch = $derived(editor.setGlobalPrioritySearch);
  const buffPriorityIds = $derived(editor.buffPriorityIds);
  const toggleGlobalPriority = $derived(editor.toggleGlobalPriority);
  const moveGlobalPriority = $derived(editor.moveGlobalPriority);
  const buffAlerts = $derived(editor.buffAlerts);
  const buffAlertSectionExpanded = $derived(editor.buffAlertSectionExpanded);
  const setBuffAlertSectionExpanded = $derived(editor.setBuffAlertSectionExpanded);
  const alertSearch = $derived(editor.alertSearch);
  const alertSearchResults = $derived(editor.alertSearchResults);
  const alertEligibleBuffIds = $derived(editor.alertEligibleBuffIds);
  const setAlertSearch = $derived(editor.setAlertSearch);
  const upsertBuffAlert = $derived(editor.upsertBuffAlert);
  const removeBuffAlert = $derived(editor.removeBuffAlert);
  const voiceBuffSectionExpanded = $derived(editor.voiceBuffSectionExpanded);
  const setVoiceBuffSectionExpanded = $derived(editor.setVoiceBuffSectionExpanded);
  const voiceBuffSearch = $derived(editor.voiceBuffSearch);
  const setVoiceBuffSearch = $derived(editor.setVoiceBuffSearch);
  const voiceBuffSearchResults = $derived(editor.voiceBuffSearchResults);
  const configuredVoiceBuffIds = $derived(editor.configuredVoiceBuffIds);
  const removeVoiceBuffBinding = $derived(editor.removeVoiceBuffBinding);
  const individualMonitorAllGroup = $derived(editor.individualMonitorAllGroup);
  const addIndividualMonitorAll = $derived(editor.addIndividualMonitorAll);
  const removeIndividualMonitorAll = $derived(editor.removeIndividualMonitorAll);
  const updateIndividualMonitorAllGroup = $derived(editor.updateIndividualMonitorAllGroup);
  const buffGroups = $derived(editor.buffGroups);
  const addBuffGroup = $derived(editor.addBuffGroup);
  const removeBuffGroup = $derived(editor.removeBuffGroup);
  const updateBuffGroup = $derived(editor.updateBuffGroup);
  const getGroupSearchKeyword = $derived(editor.getGroupSearchKeyword);
  const setGroupSearchKeyword = $derived(editor.setGroupSearchKeyword);
  const getGroupSearchResults = $derived(editor.getGroupSearchResults);
  const getGroupPrioritySearchKeyword = $derived(editor.getGroupPrioritySearchKeyword);
  const setGroupPrioritySearchKeyword = $derived(editor.setGroupPrioritySearchKeyword);
  const getGroupPrioritySearchResults = $derived(editor.getGroupPrioritySearchResults);
  const getGroupPriorityIds = $derived(editor.getGroupPriorityIds);
  const toggleBuffCategoryInGroup = $derived(editor.toggleBuffCategoryInGroup);
  const hasCompleteBuffCategoryInGroup = $derived(editor.hasCompleteBuffCategoryInGroup);
  const toggleBuffInGroup = $derived(editor.toggleBuffInGroup);
  const togglePriorityInGroup = $derived(editor.togglePriorityInGroup);
  const moveGroupPriority = $derived(editor.moveGroupPriority);

  function buffSearchStatusLabel(buffId: number): string | null {
    return isBuffSelected(buffId)
      ? t("skillMonitor.buff.status.selected")
      : null;
  }

  function buffAliasStatusLabel(buffId: number): string | null {
    if (buffAliasEditingBuffId === buffId)
      return t("skillMonitor.buff.status.editing");
    return configuredBuffAliasIds.includes(buffId)
      ? t("skillMonitor.buff.status.aliased")
      : null;
  }

  function buffIconStatusLabel(buffId: number): string | null {
    if (buffIconEditingBuffId === buffId)
      return t("skillMonitor.buff.status.editing");
    return configuredBuffIconIds.includes(buffId)
      ? t("skillMonitor.buff.status.customIcon")
      : null;
  }

  function getBuffGroupDisplayName(group: BuffGroup, index: number): string {
    const trimmedName = group.name.trim();
    if (trimmedName) return trimmedName;
    return group.monitorAll
      ? t("skillMonitor.defaults.allBuffGroupName")
      : t("skillMonitor.defaults.buffGroupName", { index: index + 1 });
  }

  function getIndividualAllGroupDisplayName(group: BuffGroup): string {
    return group.name.trim() || t("skillMonitor.defaults.allBuffGroupName");
  }

  function getFilteredGlobalPrioritySearchResults(): BuffNameInfo[] {
    const ids = new Set<number>();
    return globalPrioritySearchResults.filter((item) => {
      if (ids.has(item.baseId)) return false;
      if (!expandedSelectedBuffIds.includes(item.baseId)) return false;
      if (buffPriorityIds.includes(item.baseId)) return false;
      ids.add(item.baseId);
      return true;
    });
  }

  const configuredAlertBuffIds = $derived.by(() =>
    Object.keys(buffAlerts)
      .map((baseId) => Number(baseId))
      .filter(
        (baseId) =>
          Number.isFinite(baseId) && alertEligibleBuffIds.includes(baseId),
      )
      .sort((a, b) => a - b),
  );

  function getFilteredAlertSearchResults(): BuffNameInfo[] {
    const ids: number[] = [];
    return alertSearchResults.filter((item) => {
      if (ids.includes(item.baseId)) return false;
      if (!alertEligibleBuffIds.includes(item.baseId)) return false;
      if (buffAlerts[String(item.baseId)]) return false;
      ids.push(item.baseId);
      return true;
    });
  }

  // Transient: which buff's binding panel is expanded via the "add" search.
  // Nothing is persisted until the user enables at least one event inside
  // `VoiceBindingControl`, so there's no separate "confirm add" step.
  let voiceEditingBuffId = $state<number | null>(null);
  const pendingVoiceBuffId = $derived(
    voiceEditingBuffId !== null &&
      !configuredVoiceBuffIds.includes(voiceEditingBuffId)
      ? voiceEditingBuffId
      : null,
  );

  function removeConfiguredVoiceBuff(buffId: number) {
    removeVoiceBuffBinding(buffId);
    if (voiceEditingBuffId === buffId) voiceEditingBuffId = null;
  }
</script>

{#snippet buffGroupLayoutControls(
  group: BuffGroup,
  onUpdate: BuffGroupUpdateHandler,
)}
  <div class="grid grid-cols-2 gap-3">
    <label class="text-muted-foreground text-xs">
      {t("skillMonitor.layoutControls.iconSize", { value: group.iconSize })}
      <input
        class="mt-1 w-full"
        type="range"
        min="24"
        max="120"
        step="1"
        value={group.iconSize}
        oninput={(event) =>
          onUpdate((curr: BuffGroup) => ({
            ...curr,
            iconSize: Number((event.currentTarget as HTMLInputElement).value),
          }))}
      />
    </label>
    <label class="text-muted-foreground text-xs">
      {t("skillMonitor.layoutControls.columns", { value: group.columns })}
      <input
        class="mt-1 w-full"
        type="range"
        min="1"
        max="12"
        step="1"
        value={group.columns}
        oninput={(event) =>
          onUpdate((curr: BuffGroup) => ({
            ...curr,
            columns: Number((event.currentTarget as HTMLInputElement).value),
          }))}
      />
    </label>
    <label class="text-muted-foreground text-xs">
      {t("skillMonitor.layoutControls.rows", { value: group.rows })}
      <input
        class="mt-1 w-full"
        type="range"
        min="1"
        max="12"
        step="1"
        value={group.rows}
        oninput={(event) =>
          onUpdate((curr: BuffGroup) => ({
            ...curr,
            rows: Number((event.currentTarget as HTMLInputElement).value),
          }))}
      />
    </label>
    <label class="text-muted-foreground text-xs">
      {t("skillMonitor.layoutControls.gap", { value: group.gap })}
      <input
        class="mt-1 w-full"
        type="range"
        min="0"
        max="16"
        step="1"
        value={group.gap}
        oninput={(event) =>
          onUpdate((curr: BuffGroup) => ({
            ...curr,
            gap: Number((event.currentTarget as HTMLInputElement).value),
          }))}
      />
    </label>
  </div>
  <div class="flex flex-wrap gap-3">
    <label
      class="border-border/60 bg-muted/20 text-foreground flex items-center gap-2 rounded border px-3 py-2 text-xs"
    >
      <input
        type="checkbox"
        checked={group.showName}
        onchange={(event) =>
          onUpdate((curr: BuffGroup) => ({
            ...curr,
            showName: (event.currentTarget as HTMLInputElement).checked,
          }))}
      />
      {t("skillMonitor.layoutControls.showName")}
    </label>
    <label
      class="border-border/60 bg-muted/20 text-foreground flex items-center gap-2 rounded border px-3 py-2 text-xs"
    >
      <input
        type="checkbox"
        checked={group.showTime}
        onchange={(event) =>
          onUpdate((curr: BuffGroup) => ({
            ...curr,
            showTime: (event.currentTarget as HTMLInputElement).checked,
          }))}
      />
      {t("skillMonitor.layoutControls.showTime")}
    </label>
    <label
      class="border-border/60 bg-muted/20 text-foreground flex items-center gap-2 rounded border px-3 py-2 text-xs"
    >
      <input
        type="checkbox"
        checked={group.showLayer}
        onchange={(event) =>
          onUpdate((curr: BuffGroup) => ({
            ...curr,
            showLayer: (event.currentTarget as HTMLInputElement).checked,
          }))}
      />
      {t("skillMonitor.layoutControls.showLayer")}
    </label>
  </div>
{/snippet}

<div class="space-y-6">
  <div
    class="border-border/60 bg-card/40 space-y-4 rounded-lg border p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="text-foreground text-base font-semibold">
          {t("skillMonitor.buff.title")}
        </h2>
        <p class="text-muted-foreground text-xs">
          {t("skillMonitor.buff.description")}
        </p>
      </div>
      <div class="flex items-center gap-3">
        <div class="text-muted-foreground text-xs">
          {t("skillMonitor.buff.selectedSummary", {
            buffCount: monitoredBuffIds.length,
            categoryCount: monitoredBuffCategories.length,
          })}
        </div>
        <button
          type="button"
          class="border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted/40 rounded border px-2 py-1 text-xs transition-colors"
          onclick={clearBuffs}
        >
          {t("skillMonitor.common.clear")}
        </button>
      </div>
    </div>

    <input
      class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-64"
      placeholder={t("skillMonitor.buff.placeholder")}
      value={buffSearch}
      oninput={(event) =>
        setBuffSearch((event.currentTarget as HTMLInputElement).value)}
    />

    {#if buffSearch.trim().length > 0}
      <BuffSearchResultGrid
        items={filteredBuffs}
        {availableBuffMap}
        onSelect={toggleBuff}
        isSelected={isBuffSelected}
        getStatusLabel={buffSearchStatusLabel}
        getIconSrc={getBuffIconPreviewSrc}
        emptyMessage={t("components.buffSearchResultGrid.empty")}
      />
    {:else}
      <div class="text-muted-foreground text-xs">
        {t("skillMonitor.buff.searchPrompt")}
      </div>
    {/if}

    <div class="space-y-2">
      <div class="text-muted-foreground text-xs">
        {t("skillMonitor.buff.selectedTitle")}
      </div>
      <div class="flex flex-wrap gap-2">
        {#each monitoredBuffIds as buffId (buffId)}
          {@const iconSrc = getBuffIconPreviewSrc(buffId)}
          {#if iconSrc}
            <button
              type="button"
              class="border-border/60 bg-muted/20 hover:border-border hover:bg-muted/30 relative size-12 overflow-hidden rounded-md border"
              title={getBuffDisplayName(buffId)}
              onclick={() => toggleBuff(buffId)}
            >
              <img
                src={iconSrc}
                alt={getBuffDisplayName(buffId)}
                class="h-full w-full object-contain"
              />
            </button>
          {:else}
            <button
              type="button"
              class="border-border/60 bg-muted/20 text-foreground hover:border-border hover:bg-muted/30 rounded-md border px-2 py-1 text-[11px]"
              title={getBuffDisplayName(buffId)}
              onclick={() => toggleBuff(buffId)}
            >
              {getBuffDisplayName(buffId)}
            </button>
          {/if}
        {/each}
      </div>
    </div>
  </div>

  <BuffCompositeSection
    {availableBuffMap}
    {getBuffDisplayName}
    {getBuffIconPreviewSrc}
  />

  <div
    class="border-border/60 bg-card/40 rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <button
      type="button"
      class="hover:bg-muted/30 flex w-full items-center justify-between px-4 py-3 transition-colors"
      onclick={() => setBuffAliasSectionExpanded(!buffAliasSectionExpanded)}
    >
      <div class="text-left">
        <h2 class="text-foreground text-base font-semibold">
          {t("skillMonitor.buff.alias.title")}
        </h2>
      </div>
      <ChevronDown
        class="text-muted-foreground h-5 w-5 transition-transform duration-200 {buffAliasSectionExpanded
          ? 'rotate-180'
          : ''}"
      />
    </button>

    {#if buffAliasSectionExpanded}
      <div class="space-y-4 px-4 pb-4">
        <div class="space-y-2">
          <div class="text-muted-foreground text-xs">
            {t("skillMonitor.buff.alias.configuredCount", {
              count: configuredBuffAliasIds.length,
            })}
          </div>
          <input
            class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-80"
            placeholder={t("skillMonitor.buff.alias.placeholder")}
            value={buffAliasSearch}
            oninput={(event) =>
              setBuffAliasSearch(
                (event.currentTarget as HTMLInputElement).value,
              )}
          />
        </div>

        {#if buffAliasSearch.trim().length > 0}
          <div class="space-y-2">
            <div class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.alias.searchResults")}
            </div>
            <BuffSearchResultGrid
              items={buffAliasSearchResults}
              {availableBuffMap}
              onSelect={(buffId) => setBuffAliasEditingBuffId(buffId)}
              isSelected={(buffId) => buffAliasEditingBuffId === buffId}
              getStatusLabel={buffAliasStatusLabel}
              getIconSrc={getBuffIconPreviewSrc}
              emptyMessage={t("components.buffSearchResultGrid.empty")}
            />

            {#if buffAliasEditingBuffId !== null}
              <div
                class="border-border/60 bg-muted/20 space-y-2 rounded-md border p-3"
              >
                <div class="flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="text-foreground truncate text-sm">
                      {getBuffDisplayName(buffAliasEditingBuffId)}
                    </div>
                    <div class="text-muted-foreground truncate text-xs">
                      {t("skillMonitor.buff.alias.defaultWithId", {
                        name: getBuffDefaultName(buffAliasEditingBuffId),
                        id: buffAliasEditingBuffId,
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50"
                    onclick={() => resetBuffAlias(buffAliasEditingBuffId)}
                    disabled={!getBuffAlias(buffAliasEditingBuffId)}
                  >
                    {t("skillMonitor.buff.alias.reset")}
                  </button>
                </div>
                <input
                  class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none"
                  placeholder={getBuffDefaultName(buffAliasEditingBuffId)}
                  value={getBuffAlias(buffAliasEditingBuffId)}
                  {@attach blurOnEnter}
                  onchange={(event) =>
                    setBuffAlias(
                      buffAliasEditingBuffId,
                      (event.currentTarget as HTMLInputElement).value,
                    )}
                />
              </div>
            {/if}
          </div>
        {:else if configuredBuffAliasIds.length > 0}
          <div class="space-y-2">
            <div class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.alias.configuredTitle")}
            </div>
            <div class="space-y-2">
              {#each configuredBuffAliasIds as buffId (buffId)}
                {@const iconSrc = getBuffIconPreviewSrc(buffId)}
                <div
                  class="border-border/60 bg-muted/20 space-y-2 rounded-md border p-3"
                >
                  <div class="flex items-center gap-3">
                    {#if iconSrc}
                      <img
                        src={iconSrc}
                        alt={getBuffDisplayName(buffId)}
                        class="border-border/40 bg-muted/20 size-10 rounded border object-contain"
                      />
                    {:else}
                      <div
                        class="border-border/40 bg-muted/20 text-muted-foreground flex size-10 items-center justify-center rounded border text-[10px]"
                      >
                        {t("components.buffSearchResultGrid.fallbackIcon")}
                      </div>
                    {/if}
                    <div class="min-w-0 flex-1">
                      <div class="text-foreground truncate text-sm">
                        {getBuffDisplayName(buffId)}
                      </div>
                      <div class="text-muted-foreground truncate text-xs">
                        {t("skillMonitor.buff.alias.defaultWithId", {
                          name: getBuffDefaultName(buffId),
                          id: buffId,
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs"
                      onclick={() => resetBuffAlias(buffId)}
                    >
                      {t("skillMonitor.buff.alias.reset")}
                    </button>
                  </div>
                  <input
                    class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none"
                    placeholder={getBuffDefaultName(buffId)}
                    value={getBuffAlias(buffId)}
                    oninput={(event) =>
                      setBuffAlias(
                        buffId,
                        (event.currentTarget as HTMLInputElement).value,
                      )}
                  />
                </div>
              {/each}
            </div>
          </div>
        {:else}
          <div class="text-muted-foreground text-xs">
            {t("skillMonitor.buff.alias.empty")}
          </div>
        {/if}
      </div>
    {/if}
  </div>

  <div
    class="border-border/60 bg-card/40 rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <button
      type="button"
      class="hover:bg-muted/30 flex w-full items-center justify-between px-4 py-3 transition-colors"
      onclick={() => setBuffIconSectionExpanded(!buffIconSectionExpanded)}
    >
      <div class="text-left">
        <h2 class="text-foreground text-base font-semibold">
          {t("skillMonitor.buff.icon.title")}
        </h2>
      </div>
      <ChevronDown
        class="text-muted-foreground h-5 w-5 transition-transform duration-200 {buffIconSectionExpanded
          ? 'rotate-180'
          : ''}"
      />
    </button>

    {#if buffIconSectionExpanded}
      <div class="space-y-4 px-4 pb-4">
        <div class="space-y-2">
          <div class="text-muted-foreground text-xs">
            {t("skillMonitor.buff.icon.configuredCount", {
              count: configuredBuffIconIds.length,
            })}
          </div>
          <input
            class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-80"
            placeholder={t("skillMonitor.buff.icon.placeholder")}
            value={buffIconSearch}
            oninput={(event) =>
              setBuffIconSearch(
                (event.currentTarget as HTMLInputElement).value,
              )}
          />
        </div>

        {#if buffIconSearch.trim().length > 0}
          <div class="space-y-2">
            <div class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.icon.searchResults")}
            </div>
            <BuffSearchResultGrid
              items={buffIconSearchResults}
              {availableBuffMap}
              onSelect={(buffId) => setBuffIconEditingBuffId(buffId)}
              isSelected={(buffId) => buffIconEditingBuffId === buffId}
              getStatusLabel={buffIconStatusLabel}
              getIconSrc={getBuffIconPreviewSrc}
              emptyMessage={t("components.buffSearchResultGrid.empty")}
            />

            {#if buffIconEditingBuffId !== null}
              {@const previewSrc = getBuffIconPreviewSrc(buffIconEditingBuffId)}
              <div
                class="border-border/60 bg-muted/20 space-y-2 rounded-md border p-3"
              >
                <div class="flex items-center gap-3">
                  {#if previewSrc}
                    <img
                      src={previewSrc}
                      alt={getBuffDisplayName(buffIconEditingBuffId)}
                      class="border-border/40 bg-muted/20 size-10 rounded border object-contain"
                    />
                  {:else}
                    <div
                      class="border-border/40 bg-muted/20 text-muted-foreground flex size-10 items-center justify-center rounded border text-[10px]"
                    >
                      {t("skillMonitor.buff.icon.noIcon")}
                    </div>
                  {/if}
                  <div class="min-w-0 flex-1">
                    <div class="text-foreground truncate text-sm">
                      {getBuffDisplayName(buffIconEditingBuffId)}
                    </div>
                    <div class="text-muted-foreground truncate text-xs">
                      {t("skillMonitor.buff.alias.defaultWithId", {
                        name: getBuffDefaultName(buffIconEditingBuffId),
                        id: buffIconEditingBuffId,
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="border-border/60 hover:bg-muted/40 shrink-0 rounded border px-2 py-1 text-xs"
                    onclick={() => chooseBuffIconImage(buffIconEditingBuffId)}
                  >
                    {t("skillMonitor.buff.icon.choose")}
                  </button>
                  <button
                    type="button"
                    class="border-border/60 hover:bg-muted/40 shrink-0 rounded border px-2 py-1 text-xs disabled:opacity-50"
                    onclick={() => resetBuffIcon(buffIconEditingBuffId)}
                    disabled={!hasBuffIconOverride(buffIconEditingBuffId)}
                  >
                    {t("skillMonitor.buff.icon.reset")}
                  </button>
                </div>
              </div>
            {/if}
          </div>
        {:else if configuredBuffIconIds.length > 0}
          <div class="space-y-2">
            <div class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.icon.configuredTitle")}
            </div>
            <div class="space-y-2">
              {#each configuredBuffIconIds as buffId (buffId)}
                {@const previewSrc = getBuffIconPreviewSrc(buffId)}
                <div
                  class="border-border/60 bg-muted/20 rounded-md border p-3"
                >
                  <div class="flex items-center gap-3">
                    {#if previewSrc}
                      <img
                        src={previewSrc}
                        alt={getBuffDisplayName(buffId)}
                        class="border-border/40 bg-muted/20 size-10 rounded border object-contain"
                      />
                    {:else}
                      <div
                        class="border-border/40 bg-muted/20 text-muted-foreground flex size-10 items-center justify-center rounded border text-[10px]"
                      >
                        {t("skillMonitor.buff.icon.noIcon")}
                      </div>
                    {/if}
                    <div class="min-w-0 flex-1">
                      <div class="text-foreground truncate text-sm">
                        {getBuffDisplayName(buffId)}
                      </div>
                      <div class="text-muted-foreground truncate text-xs">
                        {t("skillMonitor.buff.alias.defaultWithId", {
                          name: getBuffDefaultName(buffId),
                          id: buffId,
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      class="border-border/60 hover:bg-muted/40 shrink-0 rounded border px-2 py-1 text-xs"
                      onclick={() => chooseBuffIconImage(buffId)}
                    >
                      {t("skillMonitor.buff.icon.choose")}
                    </button>
                    <button
                      type="button"
                      class="border-border/60 hover:bg-muted/40 shrink-0 rounded border px-2 py-1 text-xs"
                      onclick={() => resetBuffIcon(buffId)}
                    >
                      {t("skillMonitor.buff.icon.reset")}
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {:else}
          <div class="text-muted-foreground text-xs">
            {t("skillMonitor.buff.icon.empty")}
          </div>
        {/if}
      </div>
    {/if}
  </div>

  <div
    class="border-border/60 bg-card/40 space-y-4 rounded-lg border p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <div>
      <h2 class="text-foreground text-base font-semibold">
        {t("skillMonitor.buff.display.title")}
      </h2>
      <p class="text-muted-foreground text-xs">
        {t("skillMonitor.buff.display.description")}
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        class="rounded-lg border px-3 py-2 text-sm font-medium transition-colors {buffDisplayMode ===
        'individual'
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
        onclick={() => setBuffDisplayMode("individual")}
      >
        {t("skillMonitor.buff.display.individual")}
      </button>
      <button
        type="button"
        class="rounded-lg border px-3 py-2 text-sm font-medium transition-colors {buffDisplayMode ===
        'grouped'
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
        onclick={() => setBuffDisplayMode("grouped")}
      >
        {t("skillMonitor.buff.display.grouped")}
      </button>
    </div>
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        class="rounded-lg border px-3 py-2 text-sm font-medium transition-colors {textBuffPanelStyle.displayMode ===
        'modern'
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
        onclick={() => setTextBuffPanelDisplayMode("modern")}
      >
        {t("skillMonitor.buff.display.modernText")}
      </button>
      <button
        type="button"
        class="rounded-lg border px-3 py-2 text-sm font-medium transition-colors {textBuffPanelStyle.displayMode ===
        'classic'
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
        onclick={() => setTextBuffPanelDisplayMode("classic")}
      >
        {t("skillMonitor.buff.display.classicText")}
      </button>
    </div>
    <label class="text-muted-foreground block max-w-md text-xs">
      {t("skillMonitor.buff.display.maxTextBuffs", {
        count: textBuffMaxVisible,
      })}
      <input
        class="mt-1 w-full"
        type="range"
        min="1"
        max="20"
        step="1"
        value={textBuffMaxVisible}
        oninput={(event) =>
          setTextBuffMaxVisible(
            Number((event.currentTarget as HTMLInputElement).value),
          )}
      />
    </label>
    <div class="grid max-w-4xl grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      <label class="text-muted-foreground text-xs">
        {t("skillMonitor.style.gap", { value: textBuffPanelStyle.gap })}
        <input
          class="mt-1 w-full"
          type="range"
          min="0"
          max="24"
          step="1"
          value={textBuffPanelStyle.gap}
          oninput={(event) =>
            setTextBuffPanelGap(
              Number((event.currentTarget as HTMLInputElement).value),
            )}
        />
      </label>
      <label class="text-muted-foreground text-xs">
        {t("skillMonitor.style.fontSize", {
          value: textBuffPanelStyle.fontSize,
        })}
        <input
          class="mt-1 w-full"
          type="range"
          min="10"
          max="28"
          step="1"
          value={textBuffPanelStyle.fontSize}
          oninput={(event) =>
            setTextBuffPanelFontSize(
              Number((event.currentTarget as HTMLInputElement).value),
            )}
        />
      </label>
      {#if textBuffPanelStyle.displayMode === "modern"}
        <label class="text-muted-foreground text-xs">
          {t("skillMonitor.style.columnGap", {
            value: textBuffPanelStyle.columnGap,
          })}
          <input
            class="mt-1 w-full"
            type="range"
            min="0"
            max="240"
            step="1"
            value={textBuffPanelStyle.columnGap}
            oninput={(event) =>
              setTextBuffPanelColumnGap(
                Number((event.currentTarget as HTMLInputElement).value),
              )}
          />
        </label>
      {/if}
    </div>
    <div class="max-w-4xl">
      <PanelColorFields
        style={textBuffPanelStyle}
        schemePanel="textBuff"
        onchange={applyTextBuffPanelColors}
      />
    </div>
    <OverlayTextStyleFields
      textShadowEnabled={textBuffPanelStyle.textShadowEnabled}
      backgroundEnabled={textBuffPanelStyle.backgroundEnabled}
      backgroundOpacity={textBuffPanelStyle.backgroundOpacity}
      onTextShadowEnabled={setTextBuffPanelTextShadowEnabled}
      onBackgroundEnabled={setTextBuffPanelBackgroundEnabled}
      onBackgroundOpacity={setTextBuffPanelBackgroundOpacity}
      followBase={textBuffPanelStyle.followBase}
      onFollowBase={editor.setTextBuffPanelFollowBase}
      base={overlayTextStyle}
    />
  </div>

  <div
    class="border-border/60 bg-card/40 space-y-4 rounded-lg border p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <div class="space-y-2">
      <div class="text-foreground text-xs font-medium">
        {t("skillMonitor.buff.priority.globalTitle")}
      </div>
      <input
        class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-72"
        placeholder={t("skillMonitor.buff.priority.globalPlaceholder")}
        value={globalPrioritySearch}
        oninput={(event) =>
          setGlobalPrioritySearch(
            (event.currentTarget as HTMLInputElement).value,
          )}
      />
      {#if globalPrioritySearch.trim().length > 0}
        <BuffSearchResultGrid
          items={getFilteredGlobalPrioritySearchResults()}
          {availableBuffMap}
          onSelect={toggleGlobalPriority}
          getIconSrc={getBuffIconPreviewSrc}
          emptyMessage={t("skillMonitor.buff.priority.globalEmpty")}
          minColumnWidth={180}
        />
      {/if}
      <div class="space-y-1">
        {#each buffPriorityIds as buffId, idx (buffId)}
          <div
            class="border-border/60 bg-muted/20 flex items-center gap-2 rounded border px-2 py-1"
          >
            <span class="text-muted-foreground w-6 text-center text-xs"
              >{idx + 1}</span
            >
            <span class="text-foreground flex-1 truncate text-xs">
              {getBuffDisplayName(buffId)}
            </span>
            <button
              type="button"
              class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs"
              onclick={() => toggleGlobalPriority(buffId)}
              >{t("skillMonitor.common.remove")}</button
            >
            <button
              type="button"
              class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs disabled:opacity-50"
              onclick={() => moveGlobalPriority(buffId, "up")}
              disabled={idx === 0}>{t("skillMonitor.common.moveUp")}</button
            >
            <button
              type="button"
              class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs disabled:opacity-50"
              onclick={() => moveGlobalPriority(buffId, "down")}
              disabled={idx === buffPriorityIds.length - 1}
              >{t("skillMonitor.common.moveDown")}</button
            >
          </div>
        {/each}
      </div>
    </div>
  </div>

  <div
    class="border-border/60 bg-card/40 rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <button
      type="button"
      class="hover:bg-muted/30 flex w-full items-center justify-between gap-3 px-4 py-3 transition-colors"
      onclick={() => setBuffAlertSectionExpanded(!buffAlertSectionExpanded)}
    >
      <div class="min-w-0 text-left">
        <h2 class="text-foreground text-base font-semibold">
          {t("skillMonitor.buff.alert.title")}
        </h2>
        <p class="text-muted-foreground text-xs">
          {t("skillMonitor.buff.alert.description")}
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <span class="text-muted-foreground text-xs">
          {t("skillMonitor.buff.alert.configuredCount", {
            count: configuredAlertBuffIds.length,
          })}
        </span>
        <ChevronDown
          class="text-muted-foreground h-5 w-5 transition-transform duration-200 {buffAlertSectionExpanded
            ? 'rotate-180'
            : ''}"
        />
      </div>
    </button>

    {#if buffAlertSectionExpanded}
      <div class="space-y-4 px-4 pb-4">
        <input
          class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-72"
          placeholder={t("skillMonitor.buff.alert.addPlaceholder")}
          value={alertSearch}
          oninput={(event) =>
            setAlertSearch((event.currentTarget as HTMLInputElement).value)}
        />
        {#if alertSearch.trim().length > 0}
          <BuffSearchResultGrid
            items={getFilteredAlertSearchResults()}
            {availableBuffMap}
            onSelect={(buffId) => upsertBuffAlert(buffId, {})}
            getIconSrc={getBuffIconPreviewSrc}
            emptyMessage={t("skillMonitor.buff.alert.emptySearch")}
            minColumnWidth={180}
          />
        {/if}
        <div class="space-y-2">
          {#each configuredAlertBuffIds as buffId (buffId)}
            {@const rule = buffAlerts[String(buffId)]}
            {#if rule}
              <div
                class="border-border/60 bg-muted/20 space-y-3 rounded border p-3"
              >
                <div class="flex items-center justify-between gap-3">
                  <span class="text-foreground min-w-0 truncate text-sm">
                    {getBuffDisplayName(buffId)}
                  </span>
                  <button
                    type="button"
                    class="border-border/60 text-destructive hover:bg-destructive/10 rounded border px-2 py-1 text-xs"
                    onclick={() => removeBuffAlert(buffId)}
                  >
                    {t("skillMonitor.buff.alert.remove")}
                  </button>
                </div>
                <div
                  class="grid gap-3 md:grid-cols-[minmax(0,1fr)_160px_120px] md:items-center"
                >
                  <label class="text-muted-foreground text-xs">
                    {t("skillMonitor.buff.alert.threshold", {
                      seconds: rule.thresholdSeconds,
                    })}
                    <BuffAlertThresholdInput
                      class="border-border/60 bg-muted/30 text-foreground mt-1 w-full rounded border px-2 py-1 text-sm"
                      value={rule.thresholdSeconds}
                      onCommit={(seconds) =>
                        upsertBuffAlert(buffId, { thresholdSeconds: seconds })}
                    />
                  </label>
                  <div class="text-muted-foreground text-xs">
                    {t("skillMonitor.buff.alert.highlightColor")}
                    <ColorField
                      class="mt-1"
                      value={rule.highlightColor}
                      ariaLabel={t("skillMonitor.buff.alert.highlightColor")}
                      onchange={(highlightColor) =>
                        upsertBuffAlert(buffId, { highlightColor })}
                    />
                  </div>
                  <label
                    class="text-foreground flex items-center gap-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={rule.flash}
                      onchange={(event) =>
                        upsertBuffAlert(buffId, {
                          flash: (event.currentTarget as HTMLInputElement)
                            .checked,
                        })}
                    />
                    {t("skillMonitor.buff.alert.flash")}
                  </label>
                </div>
              </div>
            {/if}
          {:else}
            <div class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.alert.empty")}
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>

  <div
    class="border-border/60 bg-card/40 rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <button
      type="button"
      class="hover:bg-muted/30 flex w-full items-center justify-between gap-3 px-4 py-3 transition-colors"
      onclick={() => setVoiceBuffSectionExpanded(!voiceBuffSectionExpanded)}
    >
      <div class="min-w-0 text-left">
        <h2 class="text-foreground text-base font-semibold">
          {t("skillMonitor.buff.voice.title")}
        </h2>
        <p class="text-muted-foreground text-xs">
          {t("skillMonitor.buff.voice.description")}
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <span class="text-muted-foreground text-xs">
          {t("skillMonitor.buff.voice.configuredCount", {
            count: configuredVoiceBuffIds.length,
          })}
        </span>
        <ChevronDown
          class="text-muted-foreground h-5 w-5 transition-transform duration-200 {voiceBuffSectionExpanded
            ? 'rotate-180'
            : ''}"
        />
      </div>
    </button>

    {#if voiceBuffSectionExpanded}
      <div class="space-y-4 px-4 pb-4">
        <input
          class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-72"
          placeholder={t("skillMonitor.buff.voice.addPlaceholder")}
          value={voiceBuffSearch}
          oninput={(event) =>
            setVoiceBuffSearch((event.currentTarget as HTMLInputElement).value)}
        />
        {#if voiceBuffSearch.trim().length > 0}
          <BuffSearchResultGrid
            items={voiceBuffSearchResults}
            {availableBuffMap}
            onSelect={(buffId) => {
              voiceEditingBuffId = buffId;
              setVoiceBuffSearch("");
            }}
            getIconSrc={getBuffIconPreviewSrc}
            emptyMessage={t("skillMonitor.buff.voice.emptySearch")}
            minColumnWidth={180}
          />
        {/if}
        {#if pendingVoiceBuffId !== null}
          <div
            class="border-border/60 bg-muted/20 space-y-2 rounded border p-3"
          >
            <div class="text-foreground truncate text-sm font-medium">
              {getBuffDisplayName(pendingVoiceBuffId)}
            </div>
            <VoiceBindingControl
              subject={{ kind: "buff", buffId: pendingVoiceBuffId }}
            />
          </div>
        {/if}
        <div class="space-y-2">
          {#each configuredVoiceBuffIds as buffId (buffId)}
            <div
              class="border-border/60 bg-muted/20 space-y-2 rounded border p-3"
            >
              <div class="flex items-center justify-between gap-3">
                <span class="text-foreground min-w-0 truncate text-sm">
                  {getBuffDisplayName(buffId)}
                </span>
                <button
                  type="button"
                  class="border-border/60 text-destructive hover:bg-destructive/10 rounded border px-2 py-1 text-xs"
                  onclick={() => removeConfiguredVoiceBuff(buffId)}
                >
                  {t("skillMonitor.buff.voice.remove")}
                </button>
              </div>
              <VoiceBindingControl subject={{ kind: "buff", buffId }} />
            </div>
          {:else}
            {#if pendingVoiceBuffId === null}
              <div class="text-muted-foreground text-xs">
                {t("skillMonitor.buff.voice.empty")}
              </div>
            {/if}
          {/each}
        </div>
      </div>
    {/if}
  </div>

  {#if buffDisplayMode === "individual"}
    <div
      class="border-border/60 bg-card/40 space-y-4 rounded-lg border p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
    >
      <div>
        <h2 class="text-foreground text-base font-semibold">
          {t("skillMonitor.buff.category.title")}
        </h2>
      </div>
      <div class="flex flex-wrap gap-2">
        {#each buffCategoryDefinitions as category (category.key)}
          <button
            type="button"
            class="rounded-lg border px-3 py-2 text-sm font-medium transition-colors {isBuffCategorySelected(
              category.key,
            )
              ? 'bg-primary text-primary-foreground border-primary'
              : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
            onclick={() => toggleBuffCategory(category.key)}
          >
            {category.label} ({category.count})
          </button>
        {/each}
      </div>
      <div class="space-y-2">
        <div class="text-muted-foreground text-xs">
          {t("skillMonitor.buff.category.selectedTitle")}
        </div>
        <div class="flex flex-wrap gap-2">
          {#if selectedBuffCategories.length > 0}
            {#each selectedBuffCategories as category (category.key)}
              <button
                type="button"
                class="border-primary/60 bg-primary/10 text-foreground hover:bg-primary/15 rounded-md border px-3 py-1.5 text-xs"
                onclick={() => toggleBuffCategory(category.key)}
              >
                {category.label} ({category.count})
              </button>
            {/each}
          {:else}
            <div class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.category.empty")}
            </div>
          {/if}
        </div>
      </div>
    </div>

    <div
      class="border-border/60 bg-card/40 space-y-4 rounded-lg border p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
    >
      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 class="text-foreground text-base font-semibold">
            {t("skillMonitor.buff.all.title")}
          </h2>
          <p class="text-muted-foreground text-xs">
            {t("skillMonitor.buff.all.description")}
          </p>
        </div>
        {#if !individualMonitorAllGroup}
          <button
            type="button"
            class="border-border/60 text-foreground hover:bg-muted/40 rounded border px-3 py-2 text-xs transition-colors"
            onclick={addIndividualMonitorAll}
          >
            {t("skillMonitor.buff.all.add")}
          </button>
        {:else}
          <button
            type="button"
            class="border-border/60 text-destructive hover:bg-destructive/10 rounded border px-3 py-2 text-xs transition-colors"
            onclick={removeIndividualMonitorAll}
          >
            {t("skillMonitor.buff.all.remove")}
          </button>
        {/if}
      </div>
      {#if individualMonitorAllGroup}
        <div
          class="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-3"
        >
          <div class="flex flex-wrap items-center gap-2">
            <input
              class="border-border/60 bg-muted/30 text-foreground w-52 rounded border px-2 py-1.5 text-sm"
              value={individualMonitorAllGroup.name}
              placeholder={getIndividualAllGroupDisplayName(
                individualMonitorAllGroup,
              )}
              oninput={(event) =>
                updateIndividualMonitorAllGroup((curr) => ({
                  ...curr,
                  name:
                    (event.currentTarget as HTMLInputElement).value ||
                    curr.name,
                }))}
            />
            <span class="text-muted-foreground text-xs"
              >{t("skillMonitor.buff.all.fixed")}</span
            >
          </div>
          {@render buffGroupLayoutControls(
            individualMonitorAllGroup,
            updateIndividualMonitorAllGroup,
          )}
        </div>
      {/if}
    </div>
  {/if}

  {#if buffDisplayMode === "grouped"}
    <div
      class="border-border/60 bg-card/40 space-y-4 rounded-lg border p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
    >
      <div class="flex items-center justify-between gap-3">
        <div>
          <h2 class="text-foreground text-base font-semibold">
            {t("skillMonitor.buff.group.title")}
          </h2>
          <p class="text-muted-foreground text-xs">
            {t("skillMonitor.buff.group.description")}
          </p>
        </div>
        <button
          type="button"
          class="border-border/60 text-foreground hover:bg-muted/40 rounded border px-3 py-2 text-xs transition-colors"
          onclick={addBuffGroup}
        >
          {t("skillMonitor.buff.group.new")}
        </button>
      </div>

      <div class="space-y-3">
        {#each buffGroups as group, groupIndex (group.id)}
          <div
            class="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-3"
          >
            <div class="flex flex-wrap items-center gap-2">
              <input
                class="border-border/60 bg-muted/30 text-foreground w-52 rounded border px-2 py-1.5 text-sm"
                value={group.name}
                placeholder={getBuffGroupDisplayName(group, groupIndex)}
                oninput={(event) =>
                  updateBuffGroup(group.id, (curr) => ({
                    ...curr,
                    name:
                      (event.currentTarget as HTMLInputElement).value ||
                      curr.name,
                  }))}
              />
              <button
                type="button"
                class="border-border/60 text-destructive hover:bg-destructive/10 rounded border px-2 py-1 text-xs transition-colors"
                onclick={() => removeBuffGroup(group.id)}
              >
                {t("skillMonitor.buff.group.delete")}
              </button>
              <label
                class="text-foreground ml-auto flex items-center gap-2 text-xs"
              >
                <input
                  type="checkbox"
                  checked={group.monitorAll}
                  onchange={(event) =>
                    updateBuffGroup(group.id, (curr) => ({
                      ...curr,
                      monitorAll: (event.currentTarget as HTMLInputElement)
                        .checked,
                    }))}
                />
                {t("skillMonitor.buff.group.monitorAll")}
              </label>
            </div>

            <div class="space-y-2">
              <div class="flex flex-wrap gap-2">
                {#each buffCategoryDefinitions as category (category.key)}
                  <button
                    type="button"
                    class="rounded-md border px-3 py-1.5 text-xs transition-colors {hasCompleteBuffCategoryInGroup(
                      group,
                      category.key,
                    )
                      ? 'border-primary/60 bg-primary/10 text-foreground'
                      : 'border-border/60 bg-muted/20 text-muted-foreground hover:bg-muted/40 hover:text-foreground'}"
                    onclick={() =>
                      toggleBuffCategoryInGroup(group.id, category.key)}
                    disabled={group.monitorAll}
                  >
                    {hasCompleteBuffCategoryInGroup(group, category.key)
                      ? t("skillMonitor.buff.group.removeCategory", {
                          name: category.label,
                          count: category.count,
                        })
                      : t("skillMonitor.buff.group.addCategory", {
                          name: category.label,
                          count: category.count,
                        })}
                  </button>
                {/each}
              </div>
              <input
                class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-72"
                placeholder={t("skillMonitor.buff.group.placeholder")}
                value={getGroupSearchKeyword(group.id)}
                oninput={(event) =>
                  setGroupSearchKeyword(
                    group.id,
                    (event.currentTarget as HTMLInputElement).value,
                  )}
              />
              {#if getGroupSearchResults(group).length > 0}
                <BuffSearchResultGrid
                  items={getGroupSearchResults(group)}
                  {availableBuffMap}
                  onSelect={(buffId) => toggleBuffInGroup(group.id, buffId)}
                  getIconSrc={getBuffIconPreviewSrc}
                  emptyMessage={t("skillMonitor.buff.group.emptySearch")}
                  minColumnWidth={180}
                />
              {/if}

              {#if !group.monitorAll}
                <div class="space-y-2">
                  <div class="text-muted-foreground text-xs">
                    {t("skillMonitor.buff.group.joinedCount", {
                      count: group.buffIds.length,
                    })}
                  </div>
                  <div class="flex flex-wrap gap-2">
                    {#if group.buffIds.length > 0}
                      {#each group.buffIds as buffId (buffId)}
                        {@const iconSrc = getBuffIconPreviewSrc(buffId)}
                        {#if iconSrc}
                          <button
                            type="button"
                            class="border-border/60 bg-muted/20 hover:border-border hover:bg-muted/30 relative size-12 overflow-hidden rounded-md border"
                            title={t("skillMonitor.buff.group.removeTitle", {
                              name: getBuffDisplayName(buffId),
                            })}
                            onclick={() => toggleBuffInGroup(group.id, buffId)}
                          >
                            <img
                              src={iconSrc}
                              alt={getBuffDisplayName(buffId)}
                              class="h-full w-full object-contain"
                            />
                          </button>
                        {:else}
                          <button
                            type="button"
                            class="border-border/60 bg-muted/20 text-foreground hover:border-border hover:bg-muted/30 rounded-md border px-2 py-1 text-[11px]"
                            title={t("skillMonitor.buff.group.removeTitle", {
                              name: getBuffDisplayName(buffId),
                            })}
                            onclick={() => toggleBuffInGroup(group.id, buffId)}
                          >
                            {getBuffDisplayName(buffId)}
                          </button>
                        {/if}
                      {/each}
                    {:else}
                      <div class="text-muted-foreground text-xs">
                        {t("skillMonitor.buff.group.empty")}
                      </div>
                    {/if}
                  </div>
                </div>
              {/if}

              <div class="space-y-1">
                <div class="text-muted-foreground text-xs">
                  {t("skillMonitor.buff.priority.groupTitle")}
                </div>
                <input
                  class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-72"
                  placeholder={t("skillMonitor.buff.priority.groupPlaceholder")}
                  value={getGroupPrioritySearchKeyword(group.id)}
                  oninput={(event) =>
                    setGroupPrioritySearchKeyword(
                      group.id,
                      (event.currentTarget as HTMLInputElement).value,
                    )}
                />
                {#if getGroupPrioritySearchResults(group).length > 0}
                  <BuffSearchResultGrid
                    items={getGroupPrioritySearchResults(group)}
                    {availableBuffMap}
                    onSelect={(buffId) =>
                      togglePriorityInGroup(group.id, buffId)}
                    getIconSrc={getBuffIconPreviewSrc}
                    emptyMessage={t("skillMonitor.buff.priority.groupEmpty")}
                    minColumnWidth={180}
                  />
                {/if}
                {#each getGroupPriorityIds(group) as buffId, idx (buffId)}
                  <div
                    class="border-border/60 bg-muted/20 flex items-center gap-2 rounded border px-2 py-1"
                  >
                    <span class="text-muted-foreground w-6 text-center text-xs"
                      >{idx + 1}</span
                    >
                    <span class="text-foreground flex-1 truncate text-xs">
                      {getBuffDisplayName(buffId)}
                    </span>
                    <button
                      type="button"
                      class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs"
                      onclick={() => togglePriorityInGroup(group.id, buffId)}
                      >{t("skillMonitor.common.remove")}</button
                    >
                    <button
                      type="button"
                      class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                      onclick={() => moveGroupPriority(group.id, buffId, "up")}
                      disabled={idx === 0}
                      >{t("skillMonitor.common.moveUp")}</button
                    >
                    <button
                      type="button"
                      class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs disabled:opacity-50"
                      onclick={() =>
                        moveGroupPriority(group.id, buffId, "down")}
                      disabled={idx === getGroupPriorityIds(group).length - 1}
                      >{t("skillMonitor.common.moveDown")}</button
                    >
                  </div>
                {/each}
              </div>
              <div class="space-y-2">
                <div class="text-muted-foreground text-xs">
                  {t("skillMonitor.buff.group.layoutTitle")}
                </div>
                {@render buffGroupLayoutControls(
                  group,
                  (updater: (curr: BuffGroup) => BuffGroup) =>
                    updateBuffGroup(group.id, updater),
                )}
              </div>
            </div>
          </div>
        {/each}
      </div>

      <div class="border-border/60 bg-muted/20 space-y-2 rounded-md border p-3">
        <div class="text-muted-foreground text-xs">
          {t("skillMonitor.buff.group.previewTitle")}
        </div>
        <div class="space-y-2">
          {#each buffGroups as group, groupIndex (group.id)}
            <div class="border-border/50 rounded border p-2">
              <div class="text-foreground mb-2 text-xs">
                {getBuffGroupDisplayName(group, groupIndex)}{group.monitorAll
                  ? t("skillMonitor.buff.group.allSuffix")
                  : ""}
              </div>
              <div
                class="grid"
                style:grid-template-columns={`repeat(${Math.max(1, group.columns)}, minmax(0, ${group.iconSize / 2}px))`}
                style:gap={`${Math.max(0, group.gap / 2)}px`}
              >
                {#if group.monitorAll}
                  {#each availableBuffs.slice(0, Math.max(6, group.columns * group.rows)) as buff (buff.baseId)}
                    <img
                      src={getBuffIconPreviewSrc(buff.baseId) ??
                        `/images/buff/${buff.spriteFile}`}
                      alt={buff.name}
                      class="border-border/30 bg-muted/20 aspect-square w-full rounded border object-contain"
                    />
                  {/each}
                {:else}
                  {#each group.buffIds.slice(0, Math.max(6, group.columns * group.rows)) as buffId (buffId)}
                    {@const iconSrc = getBuffIconPreviewSrc(buffId)}
                    {#if iconSrc}
                      <img
                        src={iconSrc}
                        alt={getBuffDisplayName(buffId)}
                        class="border-border/30 bg-muted/20 aspect-square w-full rounded border object-contain"
                      />
                    {:else}
                      <div
                        class="border-border/30 bg-muted/20 aspect-square w-full rounded border"
                      ></div>
                    {/if}
                  {/each}
                {/if}
              </div>
            </div>
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>
