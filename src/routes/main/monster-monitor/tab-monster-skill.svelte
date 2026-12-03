<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import MonsterSkillSearchGrid from "$lib/components/MonsterSkillSearchGrid.svelte";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import NameField from "$lib/components/monitor/NameField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import {
    lookupMonsterSkillDefaultName,
    searchMonsterSkills,
  } from "$lib/config/monster-skill-search";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import {
    addMonsterSkillEntry,
    ensureMonsterSkillEntries,
    moveMonsterSkillEntry,
    patchMonsterSkillEntry,
    removeMonsterSkillEntry,
  } from "$lib/monster-skill-entries";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import { SETTINGS, type MonsterSkillWatchEntry } from "$lib/settings-store";
  import { blurOnEnter } from "$lib/utils.svelte";
  import { subjectHasBindings } from "$lib/voice-binding-subject.svelte.js";
  import MonsterPanelStyle from "./monster-panel-style.svelte";

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const entries = $derived(
    ensureMonsterSkillEntries(monster.monsterSkillEntries),
  );

  let keyword = $state("");
  const expandedIds = new SvelteSet<number>();

  const addedIds = $derived(new Set(entries.map((entry) => entry.skillId)));
  const names = $derived(
    Object.fromEntries(
      entries
        .filter((entry) => entry.label)
        .map((entry) => [String(entry.skillId), entry.label]),
    ),
  );
  const results = $derived(searchMonsterSkills(keyword, names, getLocale()));

  function edit(
    update: (
      entries: MonsterSkillWatchEntry[],
    ) => readonly MonsterSkillWatchEntry[],
  ) {
    updateMonsterMonitor((state) => ({
      monsterSkillEntries: ensureMonsterSkillEntries(
        update(ensureMonsterSkillEntries(state.monsterSkillEntries)),
      ),
    }));
  }

  function remove(skillId: number) {
    edit((list) => removeMonsterSkillEntry(list, skillId));
    expandedIds.delete(skillId);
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
      edit((list) =>
        patchMonsterSkillEntry(list, entry.skillId, {
          displayMs: Math.round(seconds * 1000),
        }),
      );
    }
    // Show the stored (clamped) value, also after rejected input.
    input.value = secondsText(entry);
  }
</script>

<SettingsCard
  title={t("monsterMonitor.monsterSkill.title")}
  description={t("monsterMonitor.monsterSkill.description")}
>
  <SettingsSwitch
    label={t("monsterMonitor.monsterSkill.monitorAll")}
    description={t("monsterMonitor.monsterSkill.monitorAllDesc")}
    checked={monster.monsterSkillMonitorAll === true}
    onCheckedChange={(checked) =>
      updateMonsterMonitor(() => ({ monsterSkillMonitorAll: checked }))}
  />

  <input
    type="text"
    bind:value={keyword}
    placeholder={t("monsterMonitor.monsterSkill.searchPlaceholder")}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
  />
  <p class="text-muted-foreground text-xs">
    {t("monsterMonitor.monsterSkill.searchHint")}
  </p>
  {#if keyword.trim().length > 0}
    <MonsterSkillSearchGrid
      items={results}
      onSelect={(skillId) =>
        edit((list) => addMonsterSkillEntry(list, skillId))}
      isAdded={(skillId) => addedIds.has(skillId)}
      emptyMessage={t("monsterMonitor.monsterSkill.emptySearch")}
    />
  {/if}

  <EntryList
    items={entries}
    key={(entry) => entry.skillId}
    empty={t("monsterMonitor.monsterSkill.empty")}
  >
    {#snippet row(entry, index)}
      <EntryRow
        {index}
        count={entries.length}
        onmove={(direction) =>
          edit((list) => moveMonsterSkillEntry(list, entry.skillId, direction))}
        onremove={() => remove(entry.skillId)}
        shown={!entry.hidden}
        onshownchange={(shown) =>
          edit((list) =>
            patchMonsterSkillEntry(list, entry.skillId, { hidden: !shown }),
          )}
        detailsActive={subjectHasBindings({
          kind: "monsterSkill",
          skillId: entry.skillId,
        })}
        bind:expanded={
          () => expandedIds.has(entry.skillId),
          (open) =>
            open
              ? expandedIds.add(entry.skillId)
              : expandedIds.delete(entry.skillId)
        }
      >
        <span class="text-muted-foreground w-24 shrink-0 text-xs">
          #{entry.skillId}
        </span>
        <NameField
          class="min-w-40 flex-1"
          value={entry.label}
          placeholder={defaultName(entry.skillId)}
          ariaLabel={t("monitorUi.name")}
          onchange={(label) =>
            edit((list) =>
              patchMonsterSkillEntry(list, entry.skillId, { label }),
            )}
        />
        <label
          class="text-muted-foreground flex shrink-0 items-center gap-2 text-xs"
        >
          {t("monsterMonitor.monsterSkill.displaySeconds")}
          <input
            type="text"
            inputmode="decimal"
            class="border-border/60 bg-background/60 text-foreground focus:border-primary w-16 rounded-md border px-2 py-1 text-sm outline-none"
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
            class="accent-primary"
            checked={entry.countdown === true}
            onchange={(event) =>
              edit((list) =>
                patchMonsterSkillEntry(list, entry.skillId, {
                  countdown: event.currentTarget.checked,
                }),
              )}
          />
          {t("monsterMonitor.monsterSkill.countdown")}
        </label>
        {#snippet details()}
          <VoiceBindingControl
            subject={{ kind: "monsterSkill", skillId: entry.skillId }}
          />
        {/snippet}
      </EntryRow>
    {/snippet}
  </EntryList>
</SettingsCard>

<MonsterPanelStyle panel="monsterSkill" columnGapMax={240} />
