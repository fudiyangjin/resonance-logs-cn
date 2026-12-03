<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import IdSearchResultGrid, {
    type IdSearchResultItem,
  } from "$lib/components/IdSearchResultGrid.svelte";
  import MonsterSkillSearchGrid from "$lib/components/MonsterSkillSearchGrid.svelte";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import NameField from "$lib/components/monitor/NameField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import type { RecentRosterMonster } from "$lib/bindings";
  import { resolveMonsterName } from "$lib/config/game-names";
  import {
    lookupMonsterSkillDefaultName,
    searchMonsterSkills,
  } from "$lib/config/monster-skill-search";
  import {
    monsterSkillIdsOf,
    monsterSkillTiming,
  } from "$lib/config/monster-skill-timing";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import {
    addRosterSkillEntry,
    ensureRosterSkillEntries,
    MAX_ROSTER_SKILL_ENTRIES,
    moveRosterSkillEntry,
    patchRosterSkillEntry,
    removeRosterSkillEntry,
    rosterSkillCooldownMs,
    rosterSkillFirstCastMs,
  } from "$lib/roster-skill-entries";
  import { SETTINGS, type RosterSkillEntry } from "$lib/settings-store";
  import { blurOnEnter } from "$lib/utils.svelte";
  import { subjectHasBindings } from "$lib/voice-binding-subject.svelte.js";

  interface Props {
    recent: RecentRosterMonster[];
    /** Re-reads the recent monsters (shared with the block section). */
    onRefresh: () => void;
  }

  let { recent, onRefresh }: Props = $props();

  const entries = $derived(
    ensureRosterSkillEntries(SETTINGS.monsterMonitor.state.rosterSkillEntries),
  );
  const watchedIds = $derived(new Set(entries.map((entry) => entry.skillId)));
  const full = $derived(entries.length >= MAX_ROSTER_SKILL_ENTRIES);

  let expandedMonsterId = $state<number | null>(null);
  let searchKeyword = $state("");
  const expandedIds = new SvelteSet<number>();

  function edit(update: (entries: RosterSkillEntry[]) => RosterSkillEntry[]) {
    updateMonsterMonitor((state) => ({
      rosterSkillEntries: update(
        ensureRosterSkillEntries(state.rosterSkillEntries),
      ),
    }));
  }

  function add(skillId: number) {
    edit((list) => addRosterSkillEntry(list, skillId));
  }

  function remove(skillId: number) {
    edit((list) => removeRosterSkillEntry(list, skillId));
    expandedIds.delete(skillId);
  }

  function skillName(skillId: number): string {
    return lookupMonsterSkillDefaultName(skillId, getLocale()) ?? `#${skillId}`;
  }

  function timingSummary(skillId: number): string {
    const timing = monsterSkillTiming(skillId);
    const parts: string[] = [];
    if (timing.cooldownSeconds > 0) {
      parts.push(
        t("monsterMonitor.roster.skills.cooldown", {
          seconds: timing.cooldownSeconds,
        }),
      );
    }
    if (timing.battleStart === "never") {
      parts.push(t("monsterMonitor.roster.skills.battleStartNever"));
    } else if (timing.battleStart) {
      parts.push(
        t("monsterMonitor.roster.skills.battleStart", {
          from: timing.battleStart[0],
          to: timing.battleStart[1],
        }),
      );
    }
    if (timing.singSeconds > 0) {
      parts.push(
        t("monsterMonitor.roster.skills.sing", {
          seconds: timing.singSeconds,
        }),
      );
    }
    if (timing.danger) parts.push(t("monsterMonitor.roster.skills.danger"));
    return parts.length > 0
      ? parts.join(" · ")
      : t("monsterMonitor.roster.skills.noTiming");
  }

  const recentItems = $derived(
    recent.map(
      (monster): IdSearchResultItem => ({
        key: String(monster.monsterId),
        name: resolveMonsterName(monster.monsterId),
        detail: `#${monster.monsterId}`,
      }),
    ),
  );

  /** Table skills plus the ones seen cast this run (AI-scripted skills). */
  const expandedSkillIds = $derived.by(() => {
    if (expandedMonsterId === null) return [];
    const seen =
      recent.find((monster) => monster.monsterId === expandedMonsterId)
        ?.skillIds ?? [];
    return Array.from(
      new Set([...monsterSkillIdsOf(expandedMonsterId), ...seen]),
    ).sort((a, b) => a - b);
  });

  const searchResults = $derived(
    searchMonsterSkills(searchKeyword, {}, getLocale()),
  );

  /** Whether "ready in" has a moment to speak ahead of: a cooldown (the
   * table's or the user's) or a battle-start window. */
  function hasReadyTiming(entry: RosterSkillEntry): boolean {
    const timing = monsterSkillTiming(entry.skillId);
    return (
      rosterSkillCooldownMs(entry.cooldownSeconds, timing) > 0 ||
      rosterSkillFirstCastMs(timing) !== null
    );
  }

  function cooldownText(entry: RosterSkillEntry): string {
    return entry.cooldownSeconds === undefined
      ? ""
      : String(entry.cooldownSeconds);
  }

  function commitCooldown(entry: RosterSkillEntry, input: HTMLInputElement) {
    const text = input.value.trim();
    const seconds = Number(text);
    if (text === "") {
      edit((list) =>
        patchRosterSkillEntry(list, entry.skillId, { cooldownSeconds: null }),
      );
    } else if (Number.isFinite(seconds) && seconds > 0) {
      edit((list) =>
        patchRosterSkillEntry(list, entry.skillId, {
          cooldownSeconds: seconds,
        }),
      );
    }
    // Show the stored (clamped) value, also after rejected input.
    input.value = cooldownText(entry);
  }

  const inputClass =
    "border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary rounded-md border px-2 py-1 text-sm outline-none";
</script>

<SettingsCard
  title={t("monsterMonitor.roster.skills.title")}
  description={t("monsterMonitor.roster.skills.description")}
>
  <ul class="text-muted-foreground list-disc space-y-0.5 pl-5 text-xs">
    <li>{t("monsterMonitor.roster.skills.caveatReady")}</li>
    <li>{t("monsterMonitor.roster.skills.caveatScripted")}</li>
    <li>{t("monsterMonitor.roster.skills.caveatInterrupt")}</li>
  </ul>

  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-foreground text-sm font-medium">
        {t("monsterMonitor.roster.skills.fromRecent")}
      </h3>
      <button
        type="button"
        class="border-border/60 text-foreground hover:bg-muted/50 cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors"
        onclick={onRefresh}
      >
        {t("monsterMonitor.roster.refresh")}
      </button>
    </div>
    <p class="text-muted-foreground text-xs">
      {t("monsterMonitor.roster.skills.fromRecentHint")}
    </p>
    <IdSearchResultGrid
      items={recentItems}
      onSelect={(key) => (expandedMonsterId = Number(key))}
      isAdded={(key) => Number(key) === expandedMonsterId}
      addedLabel={t("monsterMonitor.roster.skills.expanded")}
      emptyMessage={t("monsterMonitor.roster.recentEmpty")}
    />
    {#if expandedMonsterId !== null}
      <div class="border-border/60 space-y-1.5 rounded-lg border p-2.5">
        <div class="text-foreground text-sm font-medium">
          {resolveMonsterName(expandedMonsterId)}
        </div>
        {#each expandedSkillIds as skillId (skillId)}
          <label
            class="border-border/60 bg-muted/20 flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-sm"
          >
            <input
              type="checkbox"
              class="accent-primary"
              checked={watchedIds.has(skillId)}
              disabled={!watchedIds.has(skillId) && full}
              onchange={(event) =>
                event.currentTarget.checked ? add(skillId) : remove(skillId)}
            />
            <span class="text-foreground min-w-0 truncate">
              {skillName(skillId)}
              <span class="text-muted-foreground text-xs">#{skillId}</span>
            </span>
            <span class="text-muted-foreground ml-auto shrink-0 text-xs">
              {timingSummary(skillId)}
            </span>
          </label>
        {:else}
          <p class="text-muted-foreground text-sm">
            {t("monsterMonitor.roster.skills.monsterNoSkills")}
          </p>
        {/each}
      </div>
    {/if}
  </div>

  <div class="space-y-2">
    <h3 class="text-foreground text-sm font-medium">
      {t("monsterMonitor.roster.skills.searchTitle")}
    </h3>
    <input
      type="text"
      bind:value={searchKeyword}
      placeholder={t("monsterMonitor.monsterSkill.searchPlaceholder")}
      class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
    />
    {#if searchKeyword.trim().length > 0}
      <MonsterSkillSearchGrid
        items={searchResults}
        onSelect={add}
        isAdded={(skillId) => watchedIds.has(skillId) || full}
        emptyMessage={t("monsterMonitor.monsterSkill.emptySearch")}
      />
    {/if}
  </div>

  <div class="border-border/40 border-t pt-3">
    <EntryList
      items={entries}
      key={(entry) => entry.skillId}
      empty={t("monsterMonitor.roster.skills.empty")}
    >
      {#snippet row(entry, index)}
        <EntryRow
          {index}
          count={entries.length}
          onmove={(direction) =>
            edit((list) =>
              moveRosterSkillEntry(list, entry.skillId, direction),
            )}
          onremove={() => remove(entry.skillId)}
          detailsActive={subjectHasBindings({
            kind: "rosterSkill",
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
          <div class="min-w-40 flex-1">
            <div class="text-foreground truncate text-sm">
              {skillName(entry.skillId)}
              <span class="text-muted-foreground text-xs">#{entry.skillId}</span
              >
            </div>
            <div class="text-muted-foreground truncate text-xs">
              {timingSummary(entry.skillId)}
            </div>
          </div>
          <NameField
            class="w-28"
            value={entry.label}
            placeholder={t("monsterMonitor.roster.skills.label")}
            ariaLabel={t("monsterMonitor.roster.skills.label")}
            onchange={(label) =>
              edit((list) =>
                patchRosterSkillEntry(list, entry.skillId, { label }),
              )}
          />
          <label
            class="text-muted-foreground flex shrink-0 items-center gap-2 text-xs"
            title={t("monsterMonitor.roster.skills.cooldownHint")}
          >
            {t("monsterMonitor.roster.skills.customCooldown")}
            <input
              type="text"
              inputmode="decimal"
              class="{inputClass} w-20"
              value={cooldownText(entry)}
              placeholder={t("monsterMonitor.roster.skills.tableCooldown")}
              {@attach blurOnEnter}
              onchange={(event) => commitCooldown(entry, event.currentTarget)}
            />
          </label>
          {#snippet details()}
            <p class="text-muted-foreground text-xs">
              {t("monsterMonitor.roster.skills.voiceHint")}
            </p>
            {#if !hasReadyTiming(entry)}
              <p class="text-xs text-amber-600 dark:text-amber-400">
                {t("monsterMonitor.roster.skills.voiceNoTiming")}
              </p>
            {/if}
            <VoiceBindingControl
              subject={{ kind: "rosterSkill", skillId: entry.skillId }}
            />
          {/snippet}
        </EntryRow>
      {/snippet}
    </EntryList>
  </div>
</SettingsCard>
