<script lang="ts">
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import BuffAlertThresholdInput from "$lib/components/buff-alert-threshold-input.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import ColorField from "$lib/components/ColorField.svelte";
  import PanelStyleSection from "./panel-style-section.svelte";
  import ChevronDownIcon from "virtual:icons/lucide/chevron-down";
  import { t } from "$lib/i18n/index.svelte";
  import { blurOnEnter } from "$lib/utils.svelte";
  import type { MonsterMonitorEditor } from "./monster-monitor-editor.svelte";

  let { editor }: { editor: MonsterMonitorEditor } = $props();

  const alertSearchKeyword = $derived(editor.alertSearchKeyword);
  const alertSearchResults = $derived(editor.alertSearchResults);
  const allDisplayNameBuffIds = $derived(editor.allDisplayNameBuffIds);
  const availableBuffMap = $derived(editor.availableBuffMap);
  const buffAlerts = $derived(editor.buffAlerts);
  const buffAliases = $derived(editor.buffAliases);
  const buffIconSrc = $derived(editor.buffIconSrc);
  const buffName = $derived(editor.buffName);
  const buffPriorityIds = $derived(editor.buffPriorityIds);
  const configuredAlertBuffIds = $derived(editor.configuredAlertBuffIds);
  const configuredVoiceBuffIds = $derived(editor.configuredVoiceBuffIds);
  const defaultBuffName = $derived(editor.defaultBuffName);
  const globalBuffIds = $derived(editor.globalBuffIds);
  const isSelectedInCurrentTarget = $derived(editor.isSelectedInCurrentTarget);
  const monsterBuffVoiceScopeLabel = $derived(editor.monsterBuffVoiceScopeLabel);
  const monsterMonitor = $derived(editor.monsterMonitor);
  const monsterPanelStyle = $derived(editor.monsterPanelStyle);
  const moveMonsterBuffPriority = $derived(editor.moveMonsterBuffPriority);
  const prioritySearchKeyword = $derived(editor.prioritySearchKeyword);
  const prioritySearchResults = $derived(editor.prioritySearchResults);
  const removeBuff = $derived(editor.removeBuff);
  const removeMonsterBuffAlert = $derived(editor.removeMonsterBuffAlert);
  const removeMonsterBuffVoiceBinding = $derived(editor.removeMonsterBuffVoiceBinding);
  const resolveMonsterBuffSourceScope = $derived(editor.resolveMonsterBuffSourceScope);
  const searchKeyword = $derived(editor.searchKeyword);
  const searchResults = $derived(editor.searchResults);
  const searchStatusLabel = $derived(editor.searchStatusLabel);
  const searchTarget = $derived(editor.searchTarget);
  const selfAppliedBuffIds = $derived(editor.selfAppliedBuffIds);
  const setAlias = $derived(editor.setAlias);
  const setSelfAppliedMonitorAll = $derived(editor.setSelfAppliedMonitorAll);
  const toggleMonsterBuffPriority = $derived(editor.toggleMonsterBuffPriority);
  const toggleSelectedBuff = $derived(editor.toggleSelectedBuff);
  const updatePanelStyle = $derived(editor.updatePanelStyle);
  const upsertMonsterBuffAlert = $derived(editor.upsertMonsterBuffAlert);
  const voiceBuffSearch = $derived(editor.voiceBuffSearch);
  const voiceBuffSearchResults = $derived(editor.voiceBuffSearchResults);
  const voiceBuffSectionExpanded = $derived(editor.voiceBuffSectionExpanded);
  const voiceEditingBuffId = $derived(editor.voiceEditingBuffId);
</script>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.buffSearch.title")}
    </h2>
  </div>

  <div class="flex flex-wrap gap-2">
    <button
      type="button"
      class="rounded-lg px-3 py-2 text-sm font-medium transition-colors {searchTarget ===
      'self'
        ? 'bg-primary text-primary-foreground'
        : 'bg-muted/40 text-foreground hover:bg-muted/60'}"
      onclick={() => {
        editor.searchTarget = "self";
      }}
    >
      {t("monsterMonitor.buffSearch.self")}
    </button>
    <button
      type="button"
      class="rounded-lg px-3 py-2 text-sm font-medium transition-colors {searchTarget ===
      'global'
        ? 'bg-primary text-primary-foreground'
        : 'bg-muted/40 text-foreground hover:bg-muted/60'}"
      onclick={() => {
        editor.searchTarget = "global";
      }}
    >
      {t("monsterMonitor.buffSearch.global")}
    </button>
  </div>

  <div class="space-y-3">
    <input
      type="text"
      bind:value={editor.searchKeyword}
      placeholder={searchTarget === "global"
        ? t("monsterMonitor.buffSearch.placeholderGlobal")
        : t("monsterMonitor.buffSearch.placeholderSelf")}
      class="border-border bg-background focus:border-primary w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
    />

    {#if searchKeyword.trim().length > 0}
      <BuffSearchResultGrid
        items={searchResults}
        {availableBuffMap}
        onSelect={toggleSelectedBuff}
        isSelected={isSelectedInCurrentTarget}
        getStatusLabel={searchStatusLabel}
        getIconSrc={buffIconSrc}
        emptyMessage={t("monsterMonitor.buffSearch.empty")}
      />
    {/if}
  </div>

  <div class="grid gap-4 xl:grid-cols-2">
    <div
      class="border-border/60 bg-background/50 space-y-3 rounded-lg border p-4"
    >
      <div>
        <div class="text-foreground text-sm font-semibold">
          {t("monsterMonitor.buffGroups.self.title")}
        </div>
        <div class="text-muted-foreground text-xs">
          {t("monsterMonitor.buffGroups.self.description")}
        </div>
      </div>
      <SettingsSwitch
        label={t("monsterMonitor.buffGroups.self.monitorAll")}
        description={t("monsterMonitor.buffGroups.self.monitorAllDesc")}
        checked={monsterMonitor.selfAppliedMonitorAll}
        onCheckedChange={setSelfAppliedMonitorAll}
      />
      {#if monsterMonitor.selfAppliedMonitorAll}
        <div class="text-muted-foreground text-xs">
          {t("monsterMonitor.buffGroups.self.monitorAllActive")}
        </div>
      {/if}
      {#if selfAppliedBuffIds.length > 0}
        <div
          class="flex flex-wrap gap-2"
          class:opacity-50={monsterMonitor.selfAppliedMonitorAll}
        >
          {#each selfAppliedBuffIds as buffId (buffId)}
            {@const iconSrc = buffIconSrc(buffId)}
            <button
              type="button"
              class="selected-buff"
              onclick={() => removeBuff("self", buffId)}
              title={t("monsterMonitor.buffGroups.removeTitle")}
            >
              {#if iconSrc}
                <img
                  src={iconSrc}
                  alt={buffName(buffId)}
                  class="bg-muted/20 h-8 w-8 rounded object-contain"
                />
              {/if}
              <span>{buffName(buffId)}</span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="text-muted-foreground text-xs">
          {t("monsterMonitor.buffGroups.empty")}
        </div>
      {/if}
    </div>

    <div
      class="border-border/60 bg-background/50 space-y-3 rounded-lg border p-4"
    >
      <div>
        <div class="text-foreground text-sm font-semibold">
          {t("monsterMonitor.buffGroups.global.title")}
        </div>
        <div class="text-muted-foreground text-xs">
          {t("monsterMonitor.buffGroups.global.description")}
        </div>
      </div>
      {#if globalBuffIds.length > 0}
        <div class="flex flex-wrap gap-2">
          {#each globalBuffIds as buffId (buffId)}
            {@const iconSrc = buffIconSrc(buffId)}
            <button
              type="button"
              class="selected-buff"
              onclick={() => removeBuff("global", buffId)}
              title={t("monsterMonitor.buffGroups.removeTitle")}
            >
              {#if iconSrc}
                <img
                  src={iconSrc}
                  alt={buffName(buffId)}
                  class="bg-muted/20 h-8 w-8 rounded object-contain"
                />
              {/if}
              <span>{buffName(buffId)}</span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="text-muted-foreground text-xs">
          {t("monsterMonitor.buffGroups.empty")}
        </div>
      {/if}
    </div>
  </div>
</section>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-2">
    <div class="text-foreground text-base font-semibold">
      {t("monsterMonitor.priority.title")}
    </div>
    <div class="text-muted-foreground text-xs">
      {t("monsterMonitor.priority.description")}
    </div>

    <input
      class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 mt-2 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-72"
      placeholder={t("monsterMonitor.priority.placeholder")}
      value={prioritySearchKeyword}
      oninput={(event) => {
        editor.prioritySearchKeyword = (event.currentTarget as HTMLInputElement)
          .value;
      }}
    />
    {#if prioritySearchKeyword.trim().length > 0}
      <BuffSearchResultGrid
        items={prioritySearchResults}
        {availableBuffMap}
        onSelect={toggleMonsterBuffPriority}
        getIconSrc={buffIconSrc}
        emptyMessage={t("monsterMonitor.priority.emptySearch")}
        minColumnWidth={180}
      />
    {/if}
    <div class="mt-3 space-y-1">
      {#each buffPriorityIds as buffId, idx (buffId)}
        <div
          class="border-border/60 bg-muted/20 flex items-center gap-2 rounded border px-2 py-1"
        >
          <span class="text-muted-foreground w-6 text-center text-xs"
            >{idx + 1}</span
          >
          <span class="text-foreground flex-1 truncate text-xs">
            {buffName(buffId)}
          </span>
          <button
            type="button"
            class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs"
            onclick={() => toggleMonsterBuffPriority(buffId)}
            >{t("monsterMonitor.priority.remove")}</button
          >
          <button
            type="button"
            class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs disabled:opacity-50"
            onclick={() => moveMonsterBuffPriority(buffId, "up")}
            disabled={idx === 0}
            >{t("monsterMonitor.priority.moveUp")}</button
          >
          <button
            type="button"
            class="border-border/60 hover:bg-muted/40 rounded border px-2 py-0.5 text-xs disabled:opacity-50"
            onclick={() => moveMonsterBuffPriority(buffId, "down")}
            disabled={idx === buffPriorityIds.length - 1}
            >{t("monsterMonitor.priority.moveDown")}</button
          >
        </div>
      {:else}
        <div class="text-xs text-muted-foreground py-2">
          {t("monsterMonitor.priority.empty")}
        </div>
      {/each}
    </div>
  </div>
</section>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.alert.title")}
    </h2>
    <p class="text-muted-foreground text-xs">
      {t("monsterMonitor.alert.description")}
    </p>
  </div>

  <input
    class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-72"
    placeholder={t("monsterMonitor.alert.addPlaceholder")}
    value={alertSearchKeyword}
    oninput={(event) => {
      editor.alertSearchKeyword = (event.currentTarget as HTMLInputElement).value;
    }}
  />
  {#if alertSearchKeyword.trim().length > 0}
    <BuffSearchResultGrid
      items={alertSearchResults}
      {availableBuffMap}
      onSelect={(buffId) => upsertMonsterBuffAlert(buffId, {})}
      getIconSrc={buffIconSrc}
      emptyMessage={t("monsterMonitor.alert.emptySearch")}
      minColumnWidth={180}
    />
  {/if}

  <div class="space-y-2">
    {#each configuredAlertBuffIds as buffId (buffId)}
      {@const rule = buffAlerts[String(buffId)]}
      {#if rule}
        <div
          class="border-border/60 bg-background/50 space-y-3 rounded-lg border p-4"
        >
          <div class="flex items-center justify-between gap-3">
            <span class="text-foreground min-w-0 truncate text-sm">
              {buffName(buffId)}
            </span>
            <button
              type="button"
              class="border-border/60 text-destructive hover:bg-destructive/10 rounded border px-2 py-1 text-xs"
              onclick={() => removeMonsterBuffAlert(buffId)}
            >
              {t("monsterMonitor.alert.remove")}
            </button>
          </div>
          <div
            class="grid gap-3 md:grid-cols-[minmax(0,1fr)_160px_120px] md:items-center"
          >
            <label class="text-muted-foreground text-xs">
              {t("monsterMonitor.alert.threshold", {
                seconds: rule.thresholdSeconds,
              })}
              <BuffAlertThresholdInput
                class="border-border/60 bg-muted/30 text-foreground mt-1 w-full rounded border px-2 py-1 text-sm"
                value={rule.thresholdSeconds}
                onCommit={(seconds) =>
                  upsertMonsterBuffAlert(buffId, {
                    thresholdSeconds: seconds,
                  })}
              />
            </label>
            <div class="text-muted-foreground text-xs">
              {t("monsterMonitor.alert.highlightColor")}
              <ColorField
                class="mt-1"
                value={rule.highlightColor}
                ariaLabel={t("monsterMonitor.alert.highlightColor")}
                onchange={(highlightColor) =>
                  upsertMonsterBuffAlert(buffId, { highlightColor })}
              />
            </div>
            <label class="text-foreground flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={rule.flash}
                onchange={(event) =>
                  upsertMonsterBuffAlert(buffId, {
                    flash: (event.currentTarget as HTMLInputElement)
                      .checked,
                  })}
              />
              {t("monsterMonitor.alert.flash")}
            </label>
          </div>
        </div>
      {/if}
    {:else}
      <div class="text-xs text-muted-foreground">
        {t("monsterMonitor.alert.empty")}
      </div>
    {/each}
  </div>
</section>

<section
  class="border-border/60 bg-card/60 overflow-hidden rounded-xl border"
>
  <button
    type="button"
    class="hover:bg-muted/30 flex w-full items-center justify-between gap-3 px-5 py-4 transition-colors"
    onclick={() => {
      editor.voiceBuffSectionExpanded = !voiceBuffSectionExpanded;
    }}
  >
    <div class="min-w-0 text-left">
      <h2 class="text-foreground text-base font-semibold">
        {t("monsterMonitor.buffVoice.title")}
      </h2>
      <p class="text-muted-foreground text-xs">
        {t("monsterMonitor.buffVoice.description")}
      </p>
    </div>
    <div class="flex shrink-0 items-center gap-3">
      <span class="text-muted-foreground text-xs">
        {t("monsterMonitor.buffVoice.configuredCount", {
          count: configuredVoiceBuffIds.length,
        })}
      </span>
      <ChevronDownIcon
        class="text-muted-foreground h-5 w-5 transition-transform duration-200 {voiceBuffSectionExpanded
          ? 'rotate-180'
          : ''}"
      />
    </div>
  </button>

  {#if voiceBuffSectionExpanded}
    <div class="space-y-4 px-5 pb-5">
      <input
        class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-72"
        placeholder={t("monsterMonitor.buffVoice.addPlaceholder")}
        value={voiceBuffSearch}
        oninput={(event) => {
          editor.voiceBuffSearch = (event.currentTarget as HTMLInputElement).value;
        }}
      />
      {#if voiceBuffSearch.trim().length > 0}
        <BuffSearchResultGrid
          items={voiceBuffSearchResults}
          {availableBuffMap}
          onSelect={(buffId) => {
            editor.voiceEditingBuffId = buffId;
            editor.voiceBuffSearch = "";
          }}
          getIconSrc={buffIconSrc}
          emptyMessage={t("monsterMonitor.buffVoice.emptySearch")}
          minColumnWidth={180}
        />
      {/if}

      {#if voiceEditingBuffId !== null && !configuredVoiceBuffIds.includes(voiceEditingBuffId)}
        {@const editingScope =
          resolveMonsterBuffSourceScope(voiceEditingBuffId)}
        {#if editingScope}
          <div
            class="border-border/60 bg-muted/20 space-y-2 rounded-lg border p-3"
          >
            <div class="flex items-center gap-2">
              <span
                class="text-foreground min-w-0 truncate text-sm font-medium"
              >
                {buffName(voiceEditingBuffId)}
              </span>
              <span
                class="bg-primary/10 text-primary shrink-0 rounded px-1.5 py-0.5 text-[11px]"
              >
                {monsterBuffVoiceScopeLabel(editingScope)}
              </span>
            </div>
            <VoiceBindingControl
              subject={{
                kind: "monsterBuff",
                buffId: voiceEditingBuffId,
                sourceScope: editingScope,
              }}
            />
          </div>
        {/if}
      {/if}

      <div class="space-y-2">
        {#each configuredVoiceBuffIds as buffId (buffId)}
          {@const sourceScope = resolveMonsterBuffSourceScope(buffId)}
          {#if sourceScope}
            <div
              class="border-border/60 bg-muted/20 space-y-2 rounded-lg border p-3"
            >
              <div class="flex items-center justify-between gap-3">
                <div class="flex min-w-0 items-center gap-2">
                  <span
                    class="text-foreground min-w-0 truncate text-sm font-medium"
                  >
                    {buffName(buffId)}
                  </span>
                  <span
                    class="bg-primary/10 text-primary shrink-0 rounded px-1.5 py-0.5 text-[11px]"
                  >
                    {monsterBuffVoiceScopeLabel(sourceScope)}
                  </span>
                </div>
                <button
                  type="button"
                  class="border-border/60 text-destructive hover:bg-destructive/10 shrink-0 rounded border px-2 py-1 text-xs"
                  onclick={() => removeMonsterBuffVoiceBinding(buffId)}
                >
                  {t("monsterMonitor.buffVoice.remove")}
                </button>
              </div>
              <VoiceBindingControl
                subject={{ kind: "monsterBuff", buffId, sourceScope }}
              />
            </div>
          {/if}
        {:else}
          {#if voiceEditingBuffId === null}
            <div class="text-muted-foreground text-xs">
              {t("monsterMonitor.buffVoice.empty")}
            </div>
          {/if}
        {/each}
      </div>
    </div>
  {/if}
</section>

<section
  class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5"
>
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.alias.title")}
    </h2>
  </div>

  {#if allDisplayNameBuffIds.length > 0}
    <div class="grid gap-3">
      {#each allDisplayNameBuffIds as buffId (buffId)}
        <div
          class="grid gap-2 md:grid-cols-[220px_minmax(0,1fr)] md:items-center"
        >
          <div class="text-foreground text-sm">
            {defaultBuffName(buffId)}
          </div>
          <input
            type="text"
            value={buffAliases[buffId] ?? ""}
            placeholder={defaultBuffName(buffId)}
            class="border-border bg-background focus:border-primary w-full rounded-lg border px-3 py-2 text-sm outline-none"
            {@attach blurOnEnter}
            onchange={(event) =>
              setAlias(
                buffId,
                (event.currentTarget as HTMLInputElement).value,
              )}
          />
        </div>
      {/each}
    </div>
  {:else}
    <div class="text-muted-foreground text-sm">
      {t("monsterMonitor.alias.empty")}
    </div>
  {/if}
</section>

<PanelStyleSection
  titleKey="monsterMonitor.style.panelTitle"
  panelStyle={monsterPanelStyle}
  updatePanelStyle={updatePanelStyle}
  schemePanel="monsterBuff"
/>


<style>
  .selected-buff {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: color-mix(in oklch, var(--muted) 60%, transparent);
    color: var(--foreground, #fff);
    font-size: 12px;
    cursor: pointer;
  }
  .selected-buff:hover {
    border-color: color-mix(in oklch, var(--primary) 60%, transparent);
    background: var(--muted);
  }
</style>
