<!--
  Buff icons of the skill monitor: how they are laid out (one icon each, or
  grids), which buffs show, which show first, and the text panel for buffs
  without a game icon. A buff's name, icon, alert and voice are set in the
  buff settings (the ⚙ on a buff opens them here).
-->
<script lang="ts">
  import type {
    SkillProfileContent,
    BuffGroupContent,
  } from "$lib/profile-content";

  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import BuffChip from "$lib/components/buff-settings/BuffChip.svelte";
  import BuffSettingsDialog from "$lib/components/buff-settings/BuffSettingsDialog.svelte";
  import PriorityList from "$lib/components/buff-settings/PriorityList.svelte";
  import PanelStyleSection, {
    TEXT_ROW_FIELDS,
  } from "$lib/components/hud/PanelStyleSection.svelte";
  import MonitorAllSwitch from "$lib/components/monitor/MonitorAllSwitch.svelte";
  import NameField from "$lib/components/monitor/NameField.svelte";
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import SegmentedChoice from "$lib/components/monitor/SegmentedChoice.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import {
    buffDefinitionMap,
    buffIconSrc,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import { skillBuffSettings } from "$lib/buff-settings.svelte";
  import {
    DEFAULT_ICON_SIZE,
    ICON_SIZE_MAX,
    ICON_SIZE_MIN,
  } from "$lib/hud-layout/transform";
  import { readPanel, panelFieldControl } from "$lib/hud-layout/layouts.svelte";
  import {
    getBuffCategoryDefinitions,
    normalizeBuffCategoryKeys,
  } from "$lib/config/buff-name-table";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import { unique } from "$lib/list-ops";
  import {
    ensureOverlayTextStyle,
    type BuffDisplayMode,
    type TextBuffPanelDisplayMode,
    type TextBuffPanelStyle,
  } from "$lib/settings-store";
  import {
    addBuffGroup,
    clearIconPicks,
    groupHasCategory,
    patchBuffGroup,
    patchIconCatchAll,
    removeBuffGroup,
    setIconCatchAll,
    toggleBuffInGroup,
    toggleCategoryInGroup,
    toggleIconBuff,
    toggleIconCategory,
    togglePinnedBuff,
    type BuffGroupLayout,
  } from "$lib/skill-buff-display";
  import { ensureTextBuffPanelStyle } from "$lib/skill-monitor-normalize";
  import {
    activeProfileOrDefault,
    editActiveSkillProfile,
  } from "$lib/skill-monitor-profile.svelte.js";
  import BuffCompositeSection from "./buff-composite-section.svelte";

  const profile = $derived(activeProfileOrDefault());
  const mode = $derived<BuffDisplayMode>(
    profile.buffDisplayMode ?? "individual",
  );
  const iconIds = $derived(profile.monitoredBuffIds ?? []);
  const categories = $derived(
    normalizeBuffCategoryKeys(profile.monitoredBuffCategories),
  );
  const groups = $derived(profile.buffGroups);
  const catchAll = $derived(profile.individualMonitorAllGroup ?? null);
  const pins = $derived(unique(profile.buffPriorityIds ?? []));
  const textStyle = $derived(ensureTextBuffPanelStyle(profile));
  // The classic rows draw a thin bar under the text: no bar height, icon or
  // bar background.
  const modernText = $derived(textStyle.displayMode === "modern");
  const textMax = $derived(
    Math.max(1, Math.min(20, profile.textBuffMaxVisible ?? 10)),
  );
  const base = $derived(ensureOverlayTextStyle(profile.overlayTextStyle));
  const categoryDefinitions = getBuffCategoryDefinitions();

  const SHOW_FIELDS: readonly {
    key: "showName" | "showTime" | "showLayer";
    label: MessageKey;
  }[] = [
    { key: "showName", label: "skillMonitor.layoutControls.showName" },
    { key: "showTime", label: "skillMonitor.layoutControls.showTime" },
    { key: "showLayer", label: "skillMonitor.layoutControls.showLayer" },
  ];
  const TEXT_STYLES: readonly TextBuffPanelDisplayMode[] = [
    "modern",
    "classic",
  ];

  let keyword = $state("");
  let groupKeywords = $state<Record<string, string>>({});
  let settingsBuffId = $state<number | null>(null);
  let confirmClear = $state(false);
  let pendingGroupDelete = $state<BuffGroupContent | null>(null);
  let confirmGroupDelete = $state(false);

  const results = $derived(searchBuffs(keyword, { composites: true }));

  function edit(update: (profile: SkillProfileContent) => SkillProfileContent) {
    editActiveSkillProfile(update);
  }

  function setTextStyle(patch: Partial<TextBuffPanelStyle>) {
    edit((current) => ({
      ...current,
      textBuffPanelStyle: { ...ensureTextBuffPanelStyle(current), ...patch },
    }));
  }

  function groupName(group: BuffGroupContent, index: number): string {
    return (
      group.name.trim() ||
      t("skillMonitor.defaults.buffGroupName", { index: index + 1 })
    );
  }
</script>

{#snippet chip(buffId: number, onremove: () => void)}
  <BuffChip
    {buffId}
    pinned={pins.includes(buffId)}
    onpin={() => edit((current) => togglePinnedBuff(current, buffId))}
    onsettings={() => (settingsBuffId = buffId)}
    {onremove}
  />
{/snippet}

{#snippet layoutFields(
  layoutId: string,
  layout: BuffGroupLayout,
  onchange: (patch: Partial<BuffGroupLayout>) => void,
)}
  <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
    <RangeField
      label={t("skillBuff.layout.iconSize")}
      value={readPanel(layoutId).iconSize ?? DEFAULT_ICON_SIZE}
      min={ICON_SIZE_MIN}
      max={ICON_SIZE_MAX}
      onchange={panelFieldControl(layoutId, "iconSize").onchange}
    />
    <RangeField
      label={t("skillBuff.layout.columns")}
      value={layout.columns}
      min={1}
      max={12}
      unit=""
      onchange={(columns) => onchange({ columns })}
    />
    <RangeField
      label={t("skillBuff.layout.rows")}
      value={layout.rows}
      min={1}
      max={12}
      unit=""
      onchange={(rows) => onchange({ rows })}
    />
    <RangeField
      label={t("skillBuff.layout.gap")}
      value={layout.gap}
      min={0}
      max={16}
      onchange={(gap) => onchange({ gap })}
    />
  </div>
  <div class="flex flex-wrap gap-4 text-xs">
    {#each SHOW_FIELDS as field (field.key)}
      <label class="text-foreground flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          class="accent-primary"
          checked={layout[field.key]}
          onchange={(event) =>
            onchange({ [field.key]: event.currentTarget.checked })}
        />
        {t(field.label)}
      </label>
    {/each}
  </div>
{/snippet}

<SettingsCard>
  <SegmentedChoice
    label={t("skillBuff.mode.label")}
    value={mode}
    options={[
      {
        value: "individual",
        label: t("skillBuff.mode.individual"),
        description: t("skillBuff.mode.individualHint"),
      },
      {
        value: "grouped",
        label: t("skillBuff.mode.grouped"),
        description: t("skillBuff.mode.groupedHint"),
      },
    ]}
    onchange={(buffDisplayMode) =>
      edit((current) => ({ ...current, buffDisplayMode }))}
  />
</SettingsCard>

{#if mode === "individual"}
  <SettingsCard
    title={t("skillBuff.icons.title")}
    description={t("skillBuff.icons.description")}
  >
    {#snippet actions()}
      <button
        type="button"
        class="border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
        disabled={iconIds.length === 0 && categories.length === 0}
        onclick={() => (confirmClear = true)}
      >
        {t("skillMonitor.common.clear")}
      </button>
    {/snippet}
    <input
      type="text"
      bind:value={keyword}
      placeholder={t("skillMonitor.buff.placeholder")}
      class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none sm:w-72"
    />
    {#if keyword.trim().length > 0}
      <BuffSearchResultGrid
        items={results}
        availableBuffMap={buffDefinitionMap()}
        onSelect={(buffId) =>
          edit((current) => toggleIconBuff(current, buffId))}
        isSelected={(buffId) => iconIds.includes(buffId)}
        getIconSrc={buffIconSrc}
        emptyMessage={t("components.buffSearchResultGrid.empty")}
      />
    {/if}
    {#if iconIds.length > 0}
      <div class="flex flex-wrap gap-2">
        {#each iconIds as buffId (buffId)}
          {@render chip(buffId, () =>
            edit((current) => toggleIconBuff(current, buffId)),
          )}
        {/each}
      </div>
    {:else}
      <p
        class="border-border/60 text-muted-foreground rounded-lg border border-dashed px-3 py-4 text-center text-sm"
      >
        {t("skillBuff.icons.empty")}
      </p>
    {/if}

    <div class="border-border/40 space-y-2 border-t pt-3">
      <div>
        <div class="text-foreground text-sm font-medium">
          {t("skillBuff.categories.title")}
        </div>
        <p class="text-muted-foreground text-xs">
          {t("skillBuff.categories.hint")}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        {#each categoryDefinitions as category (category.key)}
          {@const selected = categories.includes(category.key)}
          <button
            type="button"
            class="cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition-colors {selected
              ? 'bg-primary text-primary-foreground border-primary'
              : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
            aria-pressed={selected}
            onclick={() =>
              edit((current) => toggleIconCategory(current, category.key))}
          >
            {category.label} ({category.count})
          </button>
        {/each}
      </div>
    </div>
  </SettingsCard>

  <SettingsCard>
    <SettingsSwitch
      label={t("skillBuff.catchAll.label")}
      description={t("skillBuff.catchAll.description")}
      checked={catchAll !== null}
      onCheckedChange={(on) => edit((current) => setIconCatchAll(current, on))}
    />
    {#if catchAll}
      {@render layoutFields("game:individualAllGroup", catchAll, (patch) =>
        edit((current) => patchIconCatchAll(current, patch)),
      )}
    {/if}
  </SettingsCard>
{:else}
  <SettingsCard
    title={t("skillBuff.groups.title")}
    description={t("skillBuff.groups.description")}
  >
    {#snippet actions()}
      <button
        type="button"
        class="border-border/60 text-foreground hover:bg-muted/50 cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors"
        onclick={() => edit(addBuffGroup)}
      >
        {t("skillMonitor.buff.group.new")}
      </button>
    {/snippet}
    {#each groups as group, index (group.id)}
      {@const groupKeyword = groupKeywords[group.id] ?? ""}
      <div class="border-border/60 bg-muted/10 space-y-3 rounded-lg border p-3">
        <div class="flex flex-wrap items-center gap-2">
          <NameField
            class="w-52"
            value={group.name}
            placeholder={groupName(group, index)}
            ariaLabel={t("monitorUi.name")}
            onchange={(name) =>
              edit((current) => patchBuffGroup(current, group.id, { name }))}
          />
          <button
            type="button"
            class="border-border/60 text-destructive hover:bg-destructive/10 ml-auto cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors"
            onclick={() => {
              pendingGroupDelete = group;
              confirmGroupDelete = true;
            }}
          >
            {t("skillMonitor.buff.group.delete")}
          </button>
        </div>
        <MonitorAllSwitch
          checked={group.monitorAll}
          onchange={(monitorAll) =>
            edit((current) =>
              patchBuffGroup(current, group.id, { monitorAll }),
            )}
          label={t("skillBuff.groups.monitorAll")}
          description={t("skillBuff.groups.monitorAllDesc")}
        >
          <div class="space-y-2">
            <div class="flex flex-wrap gap-2">
              {#each categoryDefinitions as category (category.key)}
                {@const has = groupHasCategory(group, category.key)}
                <button
                  type="button"
                  class="cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors {has
                    ? 'border-primary/60 bg-primary/10 text-foreground'
                    : 'border-border/60 bg-muted/20 text-muted-foreground hover:bg-muted/40 hover:text-foreground'}"
                  aria-pressed={has}
                  onclick={() =>
                    edit((current) =>
                      toggleCategoryInGroup(current, group.id, category.key),
                    )}
                >
                  {category.label} ({category.count})
                </button>
              {/each}
            </div>
            <input
              type="text"
              value={groupKeyword}
              oninput={(event) =>
                (groupKeywords = {
                  ...groupKeywords,
                  [group.id]: event.currentTarget.value,
                })}
              placeholder={t("skillMonitor.buff.group.placeholder")}
              class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none sm:w-72"
            />
            {#if groupKeyword.trim().length > 0}
              <BuffSearchResultGrid
                items={searchBuffs(groupKeyword, { composites: true })}
                availableBuffMap={buffDefinitionMap()}
                onSelect={(buffId) =>
                  edit((current) =>
                    toggleBuffInGroup(current, group.id, buffId),
                  )}
                isSelected={(buffId) => group.buffIds.includes(buffId)}
                getIconSrc={buffIconSrc}
                emptyMessage={t("skillMonitor.buff.group.emptySearch")}
                minColumnWidth={180}
              />
            {/if}
            {#if group.buffIds.length > 0}
              <div class="flex flex-wrap gap-2">
                {#each group.buffIds as buffId (buffId)}
                  {@render chip(buffId, () =>
                    edit((current) =>
                      toggleBuffInGroup(current, group.id, buffId),
                    ),
                  )}
                {/each}
              </div>
            {:else}
              <p class="text-muted-foreground text-xs">
                {t("skillMonitor.buff.group.empty")}
              </p>
            {/if}
          </div>
        </MonitorAllSwitch>
        {@render layoutFields(`game:buffGroup:${group.id}`, group, (patch) =>
          edit((current) => patchBuffGroup(current, group.id, patch)),
        )}
      </div>
    {:else}
      <p
        class="border-border/60 text-muted-foreground rounded-lg border border-dashed px-3 py-4 text-center text-sm"
      >
        {t("skillBuff.groups.empty")}
      </p>
    {/each}
  </SettingsCard>
{/if}

<BuffCompositeSection />

<PriorityList
  ids={pins}
  composites
  onchange={(buffPriorityIds) =>
    edit((current) => ({ ...current, buffPriorityIds }))}
/>

<SettingsCard
  title={t("skillBuff.text.title")}
  description={t("skillBuff.text.description")}
>
  <div class="grid gap-4 md:grid-cols-2">
    <SegmentedChoice
      label={t("skillBuff.text.style")}
      value={textStyle.displayMode}
      options={TEXT_STYLES.map((value) => ({
        value,
        label: t(`skillBuff.text.${value}`),
      }))}
      onchange={(displayMode) => setTextStyle({ displayMode })}
    />
    <RangeField
      label={t("skillBuff.text.max")}
      value={textMax}
      min={1}
      max={20}
      unit=""
      onchange={(textBuffMaxVisible) =>
        edit((current) => ({ ...current, textBuffMaxVisible }))}
    />
  </div>
</SettingsCard>

<PanelStyleSection
  style={textStyle}
  layoutId="game:textBuffPanel"
  {base}
  onchange={setTextStyle}
  fields={modernText ? TEXT_ROW_FIELDS : ["fontSize", "gap", "rowWidth"]}
  schemePanel="textBuff"
  rowPanel="textBuff"
  iconToggle={modernText}
  showTrack={modernText}
/>

<BuffSettingsDialog bind:buffId={settingsBuffId} page={skillBuffSettings} />

<ConfirmDialog
  bind:open={confirmClear}
  title={t("skillBuff.icons.clearTitle")}
  description={t("skillBuff.icons.clearDescription")}
  confirmText={t("skillMonitor.common.clear")}
  cancelText={t("common.cancel")}
  onconfirm={() => edit(clearIconPicks)}
/>

<ConfirmDialog
  bind:open={confirmGroupDelete}
  title={t("skillBuff.groups.deleteTitle", {
    name: pendingGroupDelete
      ? groupName(
          pendingGroupDelete,
          groups.findIndex((group) => group.id === pendingGroupDelete?.id),
        )
      : "",
  })}
  description={t("skillBuff.groups.deleteDescription")}
  confirmText={t("common.delete")}
  cancelText={t("common.cancel")}
  onconfirm={() => {
    const target = pendingGroupDelete;
    if (target) edit((current) => removeBuffGroup(current, target.id));
  }}
  oncancel={() => (pendingGroupDelete = null)}
/>
