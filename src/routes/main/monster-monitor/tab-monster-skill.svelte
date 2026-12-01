<script lang="ts">
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import ChevronDownIcon from "virtual:icons/lucide/chevron-down";
  import MonsterSkillSearchGrid from "$lib/components/MonsterSkillSearchGrid.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import {
    lookupMonsterSkillDefaultName,
    searchMonsterSkills,
  } from "$lib/config/monster-skill-search";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import type { MonsterSkillEntryPatch } from "$lib/monster-skill-entries";
  import type {
    CustomPanelStyle,
    MonsterSkillWatchEntry,
  } from "$lib/settings-store";
  import { blurOnEnter } from "$lib/utils.svelte";
  import PanelStyleSection from "./panel-style-section.svelte";

  interface Props {
    monitorAll: boolean;
    onMonitorAllChange: (checked: boolean) => void;
    entries: MonsterSkillWatchEntry[];
    panelStyle: CustomPanelStyle;
    addEntry: (skillId: number) => void;
    updateEntry: (skillId: number, patch: MonsterSkillEntryPatch) => void;
    moveEntry: (skillId: number, direction: "up" | "down") => void;
    removeEntry: (skillId: number) => void;
    updatePanelStyle: <K extends keyof CustomPanelStyle>(
      key: K,
      value: CustomPanelStyle[K],
    ) => void;
  }

  let {
    monitorAll,
    onMonitorAllChange,
    entries,
    panelStyle,
    addEntry,
    updateEntry,
    moveEntry,
    removeEntry,
    updatePanelStyle,
  }: Props = $props();

  let searchKeyword = $state("");
  let voiceExpandedIds = $state<number[]>([]);

  const addedIds = $derived(new Set(entries.map((entry) => entry.skillId)));
  const aliases = $derived(
    Object.fromEntries(
      entries
        .filter((entry) => entry.label)
        .map((entry) => [String(entry.skillId), entry.label]),
    ),
  );
  const searchResults = $derived(
    searchMonsterSkills(searchKeyword, aliases, getLocale()),
  );

  function toggleVoiceExpanded(skillId: number) {
    voiceExpandedIds = voiceExpandedIds.includes(skillId)
      ? voiceExpandedIds.filter((existing) => existing !== skillId)
      : [...voiceExpandedIds, skillId];
  }

  function defaultName(skillId: number): string {
    return lookupMonsterSkillDefaultName(skillId, getLocale()) ?? `#${skillId}`;
  }

  function secondsText(entry: MonsterSkillWatchEntry): string {
    return String(Math.round(entry.displayMs / 100) / 10);
  }

  function commitSeconds(
    entry: MonsterSkillWatchEntry,
    input: HTMLInputElement,
  ) {
    const seconds = Number(input.value.trim());
    if (Number.isFinite(seconds) && seconds > 0) {
      updateEntry(entry.skillId, { displayMs: Math.round(seconds * 1000) });
    }
    // Show the stored (clamped) value, also after rejected input.
    input.value = secondsText(entry);
  }

  const inputClass =
    "border-border bg-background focus:border-primary rounded-lg border px-3 py-2 text-sm outline-none";
</script>

<section class="border-border/60 bg-card/60 space-y-5 rounded-xl border p-5">
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.monsterSkill.title")}
    </h2>
    <p class="text-muted-foreground text-sm">
      {t("monsterMonitor.monsterSkill.description")}
    </p>
  </div>
  <SettingsSwitch
    label={t("monsterMonitor.monsterSkill.monitorAll")}
    description={t("monsterMonitor.monsterSkill.monitorAllDesc")}
    checked={monitorAll}
    onCheckedChange={onMonitorAllChange}
  />
</section>

<section class="border-border/60 bg-card/60 space-y-4 rounded-xl border p-5">
  <h3 class="text-foreground text-sm font-semibold">
    {t("monsterMonitor.monsterSkill.searchTitle")}
  </h3>
  <input
    type="text"
    bind:value={searchKeyword}
    placeholder={t("monsterMonitor.monsterSkill.searchPlaceholder")}
    class="{inputClass} w-full py-2.5"
  />
  <p class="text-muted-foreground text-xs">
    {t("monsterMonitor.monsterSkill.searchHint")}
  </p>
  {#if searchKeyword.trim().length > 0}
    <MonsterSkillSearchGrid
      items={searchResults}
      onSelect={addEntry}
      isAdded={(skillId) => addedIds.has(skillId)}
      emptyMessage={t("monsterMonitor.monsterSkill.emptySearch")}
    />
  {/if}
</section>

<section class="border-border/60 bg-card/60 space-y-4 rounded-xl border p-5">
  <h3 class="text-foreground text-sm font-semibold">
    {t("monsterMonitor.monsterSkill.listTitle")}
  </h3>
  {#if entries.length === 0}
    <p class="text-muted-foreground text-sm">
      {t("monsterMonitor.monsterSkill.empty")}
    </p>
  {:else}
    <div class="space-y-2">
      {#each entries as entry, index (entry.skillId)}
        <div class="teammate-order-row flex-wrap">
          <span class="text-muted-foreground w-24 shrink-0 text-xs"
            >#{entry.skillId}</span
          >
          <span
            class="text-muted-foreground min-w-0 flex-1 truncate text-xs"
            title={defaultName(entry.skillId)}
          >
            {defaultName(entry.skillId)}
          </span>
          <input
            type="text"
            class="{inputClass} w-36"
            value={entry.label}
            placeholder={t("monsterMonitor.monsterSkill.label")}
            {@attach blurOnEnter}
            onchange={(event) =>
              updateEntry(entry.skillId, {
                label: event.currentTarget.value,
              })}
          />
          <label
            class="text-muted-foreground flex shrink-0 items-center gap-2 text-xs"
          >
            {t("monsterMonitor.monsterSkill.displaySeconds")}
            <input
              type="text"
              inputmode="decimal"
              class="{inputClass} w-20"
              value={secondsText(entry)}
              {@attach blurOnEnter}
              onchange={(event) => commitSeconds(entry, event.currentTarget)}
            />
          </label>
          <label
            class="text-foreground flex shrink-0 items-center gap-2 text-xs"
            title={t("monsterMonitor.monsterSkill.countdownHint")}
          >
            <input
              type="checkbox"
              checked={entry.countdown === true}
              onchange={(event) =>
                updateEntry(entry.skillId, {
                  countdown: event.currentTarget.checked,
                })}
            />
            {t("monsterMonitor.monsterSkill.countdown")}
          </label>
          <button
            type="button"
            class="order-button"
            disabled={index === 0}
            onclick={() => moveEntry(entry.skillId, "up")}
          >
            {t("monsterMonitor.priority.moveUp")}
          </button>
          <button
            type="button"
            class="order-button"
            disabled={index === entries.length - 1}
            onclick={() => moveEntry(entry.skillId, "down")}
          >
            {t("monsterMonitor.priority.moveDown")}
          </button>
          <button
            type="button"
            class="order-button danger"
            onclick={() => removeEntry(entry.skillId)}
          >
            {t("monsterMonitor.priority.remove")}
          </button>
          <button
            type="button"
            class="text-muted-foreground hover:text-foreground flex basis-full items-center justify-between gap-2 px-1 text-xs"
            onclick={() => toggleVoiceExpanded(entry.skillId)}
          >
            <span>{t("monsterMonitor.monsterSkill.voice.title")}</span>
            <ChevronDownIcon
              class="h-3.5 w-3.5 shrink-0 transition-transform duration-200 {voiceExpandedIds.includes(
                entry.skillId,
              )
                ? 'rotate-180'
                : ''}"
            />
          </button>
          {#if voiceExpandedIds.includes(entry.skillId)}
            <div class="basis-full">
              <VoiceBindingControl
                subject={{ kind: "monsterSkill", skillId: entry.skillId }}
              />
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</section>

<PanelStyleSection
  titleKey="monsterMonitor.monsterSkill.styleTitle"
  {panelStyle}
  {updatePanelStyle}
  schemePanel="monsterSkill"
  columnGapMax={240}
/>

<style>
  .teammate-order-row {
    display: flex;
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
