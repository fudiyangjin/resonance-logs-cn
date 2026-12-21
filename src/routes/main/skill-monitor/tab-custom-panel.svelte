<!--
  Custom panels: text rows for buffs and counters, rings for counters,
  and the season panel (factor slots or season nodes). A buff or counter
  slot sits in one panel at most.
-->
<script lang="ts">
  import type {
    CustomPanelContent,
    SkillProfileContent,
  } from "$lib/profile-content";

  import { onMount } from "svelte";
  import ChevronDownIcon from "virtual:icons/lucide/chevron-down";
  import CirclePlusIcon from "virtual:icons/lucide/circle-plus";
  import PencilIcon from "virtual:icons/lucide/pencil";
  import PlusIcon from "virtual:icons/lucide/plus";
  import SettingsIcon from "virtual:icons/lucide/settings-2";
  import Trash2Icon from "virtual:icons/lucide/trash-2";
  import Volume2Icon from "virtual:icons/lucide/volume-2";
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import BuffSettingsDialog from "$lib/components/buff-settings/BuffSettingsDialog.svelte";
  import PanelStyleSection, {
    TEXT_ROW_FIELDS,
  } from "$lib/components/hud/PanelStyleSection.svelte";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import NameField from "$lib/components/monitor/NameField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import { commands } from "$lib/bindings";
  import {
    buffDefinitionMap,
    buffDisplayName,
    buffIconSrc,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import { skillBuffSettings } from "$lib/buff-settings.svelte";
  import {
    addCustomPanelEntry,
    addCustomPanelGroup,
    findPanelOf,
    hasFactorPanel,
    moveCounterToPanel,
    moveCustomPanelEntry,
    patchCustomPanelEntry,
    patchCustomPanelGroup,
    removeCustomPanelEntry,
    removeCustomPanelGroup,
    removeUserCounterRule,
    saveUserCounterRule,
    type PanelEntrySource,
  } from "$lib/custom-panel-edits";
  import {
    canShowCounterRings,
    ensureCustomPanelContent,
  } from "$lib/custom-panel-utils";
  import { t } from "$lib/i18n/index.svelte";
  import {
    ensureOverlayTextStyle,
    type InlineBuffEntry,
    type UserCounterRule,
  } from "$lib/settings-store";
  import {
    ensureUserCounterRules,
    getCounterDisplayLabel,
    getCounterRules,
    getSlotTemplates,
    isUserCounterRuleActive,
    resolveSeasonPanelMode,
    resolveUserCounterRulesToPresets,
    type CounterRulePreset,
  } from "$lib/skill-mappings";
  import { ensureFactorSlotLabels } from "$lib/skill-monitor-normalize";
  import {
    activeProfileOrDefault,
    editActiveSkillProfile,
  } from "$lib/skill-monitor-profile.svelte.js";
  import { subjectHasBindings } from "$lib/voice-binding-subject.svelte.js";
  import CounterRuleEditor from "./counter-rule-editor.svelte";

  const profile = $derived(activeProfileOrDefault());
  const groups = $derived(ensureCustomPanelContent(profile));
  const presetRules = $derived(getCounterRules());
  const userRules = $derived(ensureUserCounterRules(profile.userCounterRules));
  const allRules = $derived([
    ...presetRules,
    ...resolveUserCounterRulesToPresets(profile.userCounterRules),
  ]);
  const base = $derived(ensureOverlayTextStyle(profile.overlayTextStyle));
  const factorPanelExists = $derived(hasFactorPanel(groups));

  let selectedId = $state<string | null>(null);
  const selected = $derived(
    groups.find((group) => group.id === selectedId) ?? groups[0] ?? null,
  );
  const selectedIndex = $derived(
    selected ? groups.findIndex((group) => group.id === selected.id) : -1,
  );
  const APPEARANCES = ["text", "ring"] as const;
  const controlsId = $props.id();
  const isRing = $derived(selected?.appearance === "ring");
  const moveDestinations = $derived(
    groups.filter(
      (group) => group.kind === "manual" && group.id !== selected?.id,
    ),
  );

  let keyword = $state("");
  const results = $derived(searchBuffs(keyword, { composites: true }));
  let settingsBuffId = $state<number | null>(null);
  /** The counter rule open in its editor; `"new"` while creating one. */
  let editingRuleId = $state<number | "new" | null>(null);
  let pendingRuleDelete = $state<UserCounterRule | null>(null);
  let confirmRuleDelete = $state(false);
  let pendingGroupDelete = $state<CustomPanelContent | null>(null);
  let confirmGroupDelete = $state(false);
  let voiceOpen = $state<string[]>([]);
  let factorSlotSearch = $state("");

  // `main` never subscribes to `live-status`; the season id is read once.
  let seasonId = $state(0);
  const seasonMode = $derived(resolveSeasonPanelMode(seasonId));
  onMount(() => {
    void commands.getLiveStatus().then((result) => {
      if (result.status === "ok") seasonId = result.data.seasonId;
    });
  });

  function edit(update: (profile: SkillProfileContent) => SkillProfileContent) {
    editActiveSkillProfile(update);
  }

  function panelName(group: CustomPanelContent, index: number): string {
    return (
      group.name.trim() ||
      t("skillMonitor.defaults.customPanelGroupName", { index: index + 1 })
    );
  }

  function kindLabel(group: CustomPanelContent): string {
    if (group.kind !== "seasonCultivateFactor") {
      return group.appearance === "ring"
        ? t("skillMonitor.customPanel.kind.ring")
        : t("skillMonitor.customPanel.kind.manual");
    }
    return seasonMode === "node"
      ? t("skillMonitor.customPanel.kind.seasonNode")
      : t("skillMonitor.customPanel.kind.factor");
  }

  function addGroup(kind: CustomPanelContent["kind"]) {
    const before = new Set(groups.map((group) => group.id));
    edit((current) => addCustomPanelGroup(current, kind));
    const added = ensureCustomPanelContent(activeProfileOrDefault()).find(
      (group) => !before.has(group.id),
    );
    if (added) selectedId = added.id;
  }

  /** Where `source` already shows, as a status label; `null` if nowhere. */
  function placedLabel(source: PanelEntrySource): string | null {
    const panel = findPanelOf(groups, source);
    if (!panel) return null;
    return panel.id === selected?.id
      ? t("skillMonitor.customPanel.status.currentGroupAdded")
      : t("skillMonitor.customPanel.status.alreadyIn", {
          name: panelName(panel, groups.indexOf(panel)),
        });
  }

  function counterLabel(entry: InlineBuffEntry): string {
    return getCounterDisplayLabel({
      sourceId: entry.sourceId,
      counterSlotId: entry.counterSlotId,
      ruleName: allRules.find((rule) => rule.ruleId === entry.sourceId)?.name,
    });
  }

  function addCounter(rule: CounterRulePreset, slotId: number) {
    if (!selected) return;
    const label = getCounterDisplayLabel({
      sourceId: rule.ruleId,
      counterSlotId: slotId,
      ruleName: rule.name,
    });
    edit((current) =>
      addCustomPanelEntry(
        current,
        selected.id,
        { sourceType: "counter", sourceId: rule.ruleId, counterSlotId: slotId },
        label,
      ),
    );
  }

  function moveCounter(
    from: string,
    entry: InlineBuffEntry,
    to: string | null,
  ) {
    edit((current) => moveCounterToPanel(current, from, entry.id, to));
    const target = findPanelOf(
      ensureCustomPanelContent(activeProfileOrDefault()),
      entry,
    );
    if (target) selectedId = target.id;
  }

  function setStyle(patch: Partial<CustomPanelContent["style"]>) {
    if (!selected) return;
    const { id, style } = selected;
    edit((current) =>
      patchCustomPanelGroup(current, id, { style: { ...style, ...patch } }),
    );
  }

  function setFactorSlotLabel(slotTemplateId: string, name: string) {
    edit((current) => {
      const next = ensureFactorSlotLabels(current.factorSlotLabels);
      if (name) next[slotTemplateId] = name;
      else delete next[slotTemplateId];
      return { ...current, factorSlotLabels: next };
    });
  }

  function toggleVoice(key: string) {
    voiceOpen = voiceOpen.includes(key)
      ? voiceOpen.filter((item) => item !== key)
      : [...voiceOpen, key];
  }

  /** Counter cards: presets, then every user rule (invalid ones flagged). */
  const counterCards = $derived([
    ...presetRules.map((rule) => ({ rule, userRule: null, active: true })),
    ...userRules.map((rule) => ({
      rule: rule as CounterRulePreset,
      userRule: rule,
      active: isUserCounterRuleActive(rule),
    })),
  ]);
  const factorSlotLabels = $derived(
    ensureFactorSlotLabels(profile.factorSlotLabels),
  );
  const slotTemplates = $derived(getSlotTemplates());
  const filteredSlotTemplates = $derived.by(() => {
    const needle = factorSlotSearch.trim().toLowerCase();
    if (!needle) return [];
    return slotTemplates.filter(
      (template) =>
        template.name.toLowerCase().includes(needle) ||
        template.description.toLowerCase().includes(needle) ||
        template.slotTemplateId.toLowerCase().includes(needle),
    );
  });
  const namedSlots = $derived(
    Object.entries(factorSlotLabels)
      .map(([slotTemplateId, label]) => ({
        slotTemplateId,
        label,
        name:
          slotTemplates.find((item) => item.slotTemplateId === slotTemplateId)
            ?.name ?? slotTemplateId,
      }))
      .sort((left, right) => left.name.localeCompare(right.name)),
  );

  const smallButton =
    "border-border/60 text-foreground hover:bg-muted/50 flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40";
  const iconButton =
    "flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border transition-colors";
  const inputClass =
    "border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none";
</script>

<SettingsCard
  title={t("skillMonitor.customPanel.title")}
  description={t("skillMonitor.customPanel.description")}
>
  {#snippet actions()}
    <button
      type="button"
      class={smallButton}
      onclick={() => addGroup("manual")}
    >
      <PlusIcon class="h-3.5 w-3.5" aria-hidden="true" />
      {t("skillMonitor.customPanel.new")}
    </button>
    <button
      type="button"
      class={smallButton}
      disabled={factorPanelExists}
      title={factorPanelExists ? t("customPanel.factorExists") : undefined}
      onclick={() => addGroup("seasonCultivateFactor")}
    >
      <PlusIcon class="h-3.5 w-3.5" aria-hidden="true" />
      {t("skillMonitor.customPanel.newFactor")}
    </button>
  {/snippet}
  {#if groups.length === 0}
    <p
      class="border-border/60 text-muted-foreground rounded-lg border border-dashed px-3 py-4 text-center text-sm"
    >
      {t("skillMonitor.customPanel.empty")}
    </p>
  {:else}
    <div class="grid grid-cols-1 gap-2 lg:grid-cols-2">
      {#each groups as group, index (group.id)}
        {@const isSelected = group.id === selected?.id}
        <div
          class="flex items-center gap-2 rounded-lg border px-3 py-2 transition-colors {isSelected
            ? 'border-primary bg-primary/10'
            : 'border-border/60 bg-muted/20'}"
        >
          <button
            type="button"
            class="min-w-0 flex-1 cursor-pointer text-left"
            aria-pressed={isSelected}
            onclick={() => (selectedId = group.id)}
          >
            <div class="text-foreground truncate text-sm font-medium">
              {panelName(group, index)}
            </div>
            <div class="text-muted-foreground text-xs">
              {kindLabel(group)}
              {#if group.kind === "manual"}
                · {t("skillMonitor.customPanel.entryCount", {
                  count: group.entries.length,
                })}
              {/if}
            </div>
          </button>
          <button
            type="button"
            class="{iconButton} border-border/60 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={t("skillMonitor.common.delete")}
            title={t("skillMonitor.common.delete")}
            onclick={() => {
              pendingGroupDelete = group;
              confirmGroupDelete = true;
            }}
          >
            <Trash2Icon class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      {/each}
    </div>
  {/if}
</SettingsCard>

{#if selected && selected.kind === "manual"}
  {@const panel = selected}
  {@const allowRings = canShowCounterRings(panel)}
  <SettingsCard title={panelName(panel, selectedIndex)}>
    <div class="flex flex-wrap items-end gap-4">
      <label
        class="text-muted-foreground flex max-w-sm flex-[1_1_16rem] flex-col gap-1 text-xs"
      >
        {t("skillMonitor.customPanel.groupName")}
        <NameField
          value={panel.name}
          placeholder={t("skillMonitor.defaults.customPanelGroupName", {
            index: selectedIndex + 1,
          })}
          ariaLabel={t("skillMonitor.customPanel.groupName")}
          onchange={(name) =>
            edit((current) =>
              patchCustomPanelGroup(current, panel.id, { name }),
            )}
        />
      </label>
      <fieldset
        aria-describedby={!allowRings || isRing
          ? `${controlsId}-appearance`
          : undefined}
      >
        <legend class="text-muted-foreground mb-1 text-xs">
          {t("skillMonitor.customPanel.appearance")}
        </legend>
        <div class="flex gap-2">
          {#each APPEARANCES as appearance (appearance)}
            {@const disabled = appearance === "ring" && !allowRings}
            <label
              class="flex items-center gap-1.5 rounded-md border px-3 py-1 text-sm transition-colors {disabled
                ? 'border-border/60 text-muted-foreground cursor-not-allowed opacity-60'
                : (panel.appearance ?? 'text') === appearance
                  ? 'border-primary bg-primary/10 text-foreground cursor-pointer'
                  : 'border-border/60 text-foreground hover:bg-muted/50 cursor-pointer'}"
            >
              <input
                type="radio"
                class="accent-primary"
                name={controlsId}
                value={appearance}
                {disabled}
                checked={(panel.appearance ?? "text") === appearance}
                onchange={() =>
                  edit((current) =>
                    patchCustomPanelGroup(current, panel.id, { appearance }),
                  )}
              />
              {t(`skillMonitor.customPanel.appearance.${appearance}`)}
            </label>
          {/each}
        </div>
      </fieldset>
    </div>
    {#if !allowRings || isRing}
      <p id="{controlsId}-appearance" class="text-muted-foreground text-xs">
        {t(
          isRing
            ? "skillMonitor.customPanel.appearance.ringHint"
            : "skillMonitor.customPanel.appearance.buffHint",
        )}
      </p>
    {/if}
    {#if !isRing}
      <div class="space-y-2">
        <label class="text-muted-foreground flex flex-col gap-1 text-xs">
          {t("skillMonitor.customPanel.addBuff")}
          <input
            type="text"
            bind:value={keyword}
            placeholder={t("skillMonitor.customPanel.addBuffPlaceholder")}
            class="{inputClass} sm:w-80"
          />
        </label>
        {#if keyword.trim().length > 0}
          <BuffSearchResultGrid
            items={results}
            availableBuffMap={buffDefinitionMap()}
            onSelect={(buffId) =>
              edit((current) =>
                addCustomPanelEntry(
                  current,
                  panel.id,
                  { sourceType: "buff", sourceId: buffId },
                  "",
                ),
              )}
            isDisabled={(buffId) =>
              placedLabel({ sourceType: "buff", sourceId: buffId }) !== null}
            getStatusLabel={(buffId) =>
              placedLabel({ sourceType: "buff", sourceId: buffId })}
            getIconSrc={buffIconSrc}
            emptyMessage={t("skillMonitor.customPanel.noMatchingBuff")}
          />
        {/if}
      </div>
    {/if}
    <EntryList
      items={panel.entries}
      key={(entry) => entry.id}
      empty={t("skillMonitor.customPanel.entries.empty")}
      onreorder={(entry, to) =>
        edit((current) =>
          moveCustomPanelEntry(current, panel.id, entry.id, to),
        )}
    >
      {#snippet row(entry)}
        <EntryRow
          onremove={() =>
            edit((current) =>
              removeCustomPanelEntry(current, panel.id, entry.id),
            )}
        >
          {#if entry.sourceType === "buff"}
            {@const iconSrc = buffIconSrc(entry.sourceId)}
            {#if iconSrc}
              <img
                src={iconSrc}
                alt=""
                class="size-7 shrink-0 rounded object-contain"
              />
            {/if}
            <span class="text-foreground min-w-32 flex-1 truncate text-sm">
              {buffDisplayName(entry.sourceId)}
            </span>
            <label
              class="text-muted-foreground flex shrink-0 cursor-pointer items-center gap-2 text-xs"
            >
              <input
                type="checkbox"
                class="accent-primary"
                checked={entry.format === "active"}
                onchange={(event) =>
                  edit((current) =>
                    patchCustomPanelEntry(current, panel.id, entry.id, {
                      format: event.currentTarget.checked ? "active" : "timer",
                    }),
                  )}
              />
              {t("skillMonitor.customPanel.entries.stateOnly")}
            </label>
            <button
              type="button"
              class="{iconButton} border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              aria-label={t("buffSettings.settings")}
              title={t("buffSettings.settings")}
              onclick={() => (settingsBuffId = entry.sourceId)}
            >
              <SettingsIcon class="h-4 w-4" aria-hidden="true" />
            </button>
          {:else}
            <NameField
              class="min-w-32 flex-1"
              value={entry.label}
              placeholder={counterLabel({ ...entry, label: "" })}
              ariaLabel={t("skillMonitor.customPanel.entries.labelPlaceholder")}
              onchange={(label) =>
                edit((current) =>
                  patchCustomPanelEntry(current, panel.id, entry.id, { label }),
                )}
            />
            <label
              class="text-muted-foreground flex shrink-0 cursor-pointer items-center gap-2 text-xs"
              title={t("skillMonitor.customPanel.hideWhenZeroHint")}
            >
              <input
                type="checkbox"
                class="accent-primary"
                checked={entry.hideWhenZero === true}
                aria-describedby={entry.hideWhenZero
                  ? `${controlsId}-zero`
                  : undefined}
                onchange={(event) =>
                  edit((current) =>
                    patchCustomPanelEntry(current, panel.id, entry.id, {
                      hideWhenZero: event.currentTarget.checked,
                    }),
                  )}
              />
              {t("skillMonitor.customPanel.hideWhenZero")}
            </label>
            {#if !isRing || panel.entries.length > 1}
              <button
                type="button"
                class="{smallButton} min-h-8"
                onclick={() => moveCounter(panel.id, entry, null)}
              >
                <CirclePlusIcon class="size-3.5" aria-hidden="true" />
                {t("skillMonitor.customPanel.counter.splitToRing")}
              </button>
            {/if}
            {#if moveDestinations.length > 0}
              <Popover.Root>
                <Popover.Trigger class="{smallButton} min-h-8">
                  {t("skillMonitor.customPanel.counter.moveTo")}
                  <ChevronDownIcon class="size-3.5" aria-hidden="true" />
                </Popover.Trigger>
                <Popover.Content
                  align="end"
                  class="max-h-64 w-64 overflow-y-auto p-1"
                  aria-label={t("skillMonitor.customPanel.counter.moveTo")}
                >
                  {#each moveDestinations as destination (destination.id)}
                    <Popover.Close
                      class="hover:bg-muted focus-visible:bg-muted flex w-full cursor-pointer items-center justify-between gap-3 rounded px-2 py-2 text-left text-sm"
                      onclick={() =>
                        moveCounter(panel.id, entry, destination.id)}
                    >
                      <span class="min-w-0 wrap-anywhere">
                        {panelName(destination, groups.indexOf(destination))}
                      </span>
                      <span class="text-muted-foreground shrink-0 text-xs">
                        {kindLabel(destination)}
                      </span>
                    </Popover.Close>
                  {/each}
                </Popover.Content>
              </Popover.Root>
            {/if}
          {/if}
        </EntryRow>
      {/snippet}
    </EntryList>
    {#if panel.entries.some((entry) => entry.hideWhenZero)}
      <p id="{controlsId}-zero" class="text-muted-foreground text-xs">
        {t("skillMonitor.customPanel.hideWhenZeroHint")}
      </p>
    {/if}
  </SettingsCard>

  <SettingsCard
    title={t("skillMonitor.customPanel.counter.title")}
    description={t("skillMonitor.customPanel.counter.description")}
  >
    {#snippet actions()}
      <button
        type="button"
        class={smallButton}
        aria-expanded={editingRuleId === "new"}
        onclick={() => (editingRuleId = editingRuleId === "new" ? null : "new")}
      >
        <PlusIcon class="h-3.5 w-3.5" aria-hidden="true" />
        {t("skillMonitor.customPanel.counterEditor.new")}
      </button>
    {/snippet}
    {#if editingRuleId !== null}
      {#key editingRuleId}
        <CounterRuleEditor
          rule={typeof editingRuleId === "number"
            ? (userRules.find((rule) => rule.ruleId === editingRuleId) ?? null)
            : null}
          presets={presetRules}
          classKey={profile.selectedClass}
          onsave={(body, ruleId) => {
            edit((current) =>
              saveUserCounterRule(current, body, ruleId, presetRules),
            );
            editingRuleId = null;
          }}
          oncancel={() => (editingRuleId = null)}
        />
      {/key}
    {/if}
    <div class="grid grid-cols-1 gap-2 md:grid-cols-2">
      {#each counterCards as card, cardIndex (`${cardIndex}:${card.rule.ruleId}`)}
        {@const rule = card.rule}
        <!-- Index in the keys: a hand-edited rule may repeat ids. -->
        {#each rule.effectSlots as slot, slotIndex (`${slotIndex}:${slot.slotId}`)}
          {@const source = {
            sourceType: "counter" as const,
            sourceId: rule.ruleId,
            counterSlotId: slot.slotId,
          }}
          {@const placed = placedLabel(source)}
          {@const voiceKey = `${rule.ruleId}:${slot.slotId}`}
          {@const voiceSubject = {
            kind: "counterSlot" as const,
            ruleId: rule.ruleId,
            slotId: slot.slotId,
          }}
          {@const voiceConfigured = subjectHasBindings(voiceSubject)}
          <div
            class="rounded-lg border px-3 py-2 transition-colors {placed
              ? 'border-primary bg-primary/10'
              : 'border-border/60 bg-muted/20'}"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="text-foreground truncate text-sm font-medium">
                  {rule.name}{rule.effectSlots.length > 1
                    ? ` #${slot.slotId}`
                    : ""}
                </div>
                <div class="text-muted-foreground mt-1 flex gap-1 text-xs">
                  <span
                    class="border-border/60 bg-muted/30 rounded border px-1.5 py-0.5"
                  >
                    {card.userRule
                      ? t("skillMonitor.common.custom")
                      : t("skillMonitor.common.preset")}
                  </span>
                  {#if !card.active}
                    <span
                      class="border-destructive/50 text-destructive rounded border px-1.5 py-0.5"
                      title={t(
                        "skillMonitor.customPanel.counterEditor.inactiveTitle",
                      )}
                    >
                      {t("skillMonitor.customPanel.counterEditor.inactive")}
                    </span>
                  {/if}
                </div>
              </div>
              <div class="flex shrink-0 items-center gap-1">
                {#if card.userRule}
                  {@const userRule = card.userRule}
                  <button
                    type="button"
                    class="{iconButton} {editingRuleId === rule.ruleId
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground'}"
                    aria-label={t(
                      "skillMonitor.customPanel.counterEditor.edit",
                    )}
                    title={t("skillMonitor.customPanel.counterEditor.edit")}
                    onclick={() => (editingRuleId = rule.ruleId)}
                  >
                    <PencilIcon class="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="{iconButton} border-border/60 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label={t("skillMonitor.common.delete")}
                    title={t("skillMonitor.common.delete")}
                    onclick={() => {
                      pendingRuleDelete = userRule;
                      confirmRuleDelete = true;
                    }}
                  >
                    <Trash2Icon class="h-4 w-4" aria-hidden="true" />
                  </button>
                {/if}
                {#if card.active}
                  <button
                    type="button"
                    class="{iconButton} {voiceConfigured
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border/60 text-muted-foreground hover:bg-muted/50 hover:text-foreground'}"
                    aria-expanded={voiceOpen.includes(voiceKey)}
                    aria-label={t(
                      voiceConfigured
                        ? "skillMonitor.customPanel.counter.voiceConfigured"
                        : "skillMonitor.customPanel.counter.voiceConfigure",
                    )}
                    title={t(
                      voiceConfigured
                        ? "skillMonitor.customPanel.counter.voiceConfigured"
                        : "skillMonitor.customPanel.counter.voiceConfigure",
                    )}
                    onclick={() => toggleVoice(voiceKey)}
                  >
                    <Volume2Icon class="h-4 w-4" aria-hidden="true" />
                  </button>
                {/if}
                <button
                  type="button"
                  class="border-border/60 min-h-8 max-w-44 cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed {placed
                    ? 'text-primary'
                    : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'}"
                  disabled={placed !== null || !card.active}
                  onclick={() => addCounter(rule, slot.slotId)}
                >
                  {placed ?? t("skillMonitor.customPanel.counter.add")}
                </button>
              </div>
            </div>
            {#if card.active && voiceOpen.includes(voiceKey)}
              <div class="border-border/40 mt-2 border-t pt-2">
                <VoiceBindingControl subject={voiceSubject} />
              </div>
            {/if}
          </div>
        {/each}
      {/each}
    </div>
  </SettingsCard>
{:else if selected}
  {@const panel = selected}
  <SettingsCard title={kindLabel(panel)}>
    {#if seasonMode === "node"}
      <p class="text-muted-foreground text-xs">
        {t("skillMonitor.customPanel.factorSlots.seasonNodeNotice")}
      </p>
    {:else if seasonMode === "factor"}
      <p class="text-muted-foreground text-xs">
        {t("skillMonitor.customPanel.factorSlots.description")}
      </p>
      <label
        class="text-foreground flex cursor-pointer items-center gap-2 text-sm"
      >
        <input
          type="checkbox"
          class="accent-primary"
          checked={panel.hideZeroCounters === true}
          onchange={(event) =>
            edit((current) =>
              patchCustomPanelGroup(current, panel.id, {
                hideZeroCounters: event.currentTarget.checked,
              }),
            )}
        />
        {t("skillMonitor.customPanel.hideWhenZero")}
      </label>
      {#each namedSlots as slot (slot.slotTemplateId)}
        <div class="flex items-center gap-2">
          <span class="text-muted-foreground w-40 shrink-0 truncate text-xs">
            {slot.name}
          </span>
          <NameField
            class="flex-1"
            value={slot.label}
            placeholder={t(
              "skillMonitor.customPanel.factorSlots.customNamePlaceholder",
            )}
            ariaLabel={slot.name}
            onchange={(name) => setFactorSlotLabel(slot.slotTemplateId, name)}
          />
        </div>
      {/each}
      <input
        type="text"
        bind:value={factorSlotSearch}
        placeholder={t(
          "skillMonitor.customPanel.factorSlots.searchPlaceholder",
        )}
        class="{inputClass} sm:w-80"
      />
      {#if factorSlotSearch.trim().length > 0}
        {#each filteredSlotTemplates as template (template.slotTemplateId)}
          <div
            class="border-border/60 bg-muted/20 space-y-2 rounded-lg border p-3"
          >
            <div class="text-foreground text-sm font-medium">
              {template.name}
            </div>
            {#if template.description}
              <div class="text-muted-foreground text-xs">
                {template.description}
              </div>
            {/if}
            <NameField
              class="w-full"
              value={factorSlotLabels[template.slotTemplateId] ?? ""}
              placeholder={t(
                "skillMonitor.customPanel.factorSlots.customNamePlaceholder",
              )}
              ariaLabel={template.name}
              onchange={(name) =>
                setFactorSlotLabel(template.slotTemplateId, name)}
            />
          </div>
        {:else}
          <p class="text-muted-foreground text-sm">
            {t("skillMonitor.customPanel.factorSlots.noMatch")}
          </p>
        {/each}
      {/if}
    {:else}
      <p class="text-muted-foreground text-xs">
        {t("customPanel.seasonUnknown")}
      </p>
    {/if}
  </SettingsCard>
{/if}

{#if selected}
  {#key selected.id}
    <PanelStyleSection
      style={selected.style}
      layoutId={isRing ? undefined : `game:customPanel:${selected.id}`}
      {base}
      onchange={setStyle}
      fields={isRing ? ["fontSize", "columnGap"] : TEXT_ROW_FIELDS}
      schemePanel="customGroup"
      groupIndex={Math.max(0, selectedIndex)}
      rowPanel={isRing ? "ring" : "customGroup"}
      iconToggle={!isRing}
      showTrack
    />
  {/key}
{/if}

<BuffSettingsDialog bind:buffId={settingsBuffId} page={skillBuffSettings} />

<ConfirmDialog
  bind:open={confirmGroupDelete}
  title={t("customPanel.deleteTitle", {
    name: pendingGroupDelete
      ? panelName(pendingGroupDelete, groups.indexOf(pendingGroupDelete))
      : "",
  })}
  description={t("customPanel.deleteDescription")}
  confirmText={t("common.delete")}
  cancelText={t("common.cancel")}
  onconfirm={() => {
    const target = pendingGroupDelete;
    if (target) edit((current) => removeCustomPanelGroup(current, target.id));
  }}
  oncancel={() => (pendingGroupDelete = null)}
/>

<ConfirmDialog
  bind:open={confirmRuleDelete}
  title={t("skillMonitor.customPanel.counterEditor.deleteTitle", {
    name: pendingRuleDelete?.name ?? "",
  })}
  description={t("skillMonitor.customPanel.counterEditor.deleteDescription", {
    count: pendingRuleDelete?.effectSlots.length ?? 0,
  })}
  confirmText={t("common.delete")}
  cancelText={t("common.cancel")}
  onconfirm={() => {
    const target = pendingRuleDelete;
    if (!target) return;
    edit((current) => removeUserCounterRule(current, target.ruleId));
    if (editingRuleId === target.ruleId) editingRuleId = null;
  }}
  oncancel={() => (pendingRuleDelete = null)}
/>
