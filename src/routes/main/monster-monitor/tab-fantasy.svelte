<script lang="ts">
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import MonitorAllSwitch from "$lib/components/monitor/MonitorAllSwitch.svelte";
  import NameField from "$lib/components/monitor/NameField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import {
    fantasyOptions,
    resolveFantasyDisplayName,
    searchFantasyOptions,
  } from "$lib/fantasy-icons";
  import { t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import { SETTINGS } from "$lib/settings-store";
  import FantasyVoiceSection from "./fantasy-voice-section.svelte";
  import MonsterPanelStyle from "./monster-panel-style.svelte";

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const whitelist = $derived(monster.fantasyWhitelistSkillIds ?? []);
  const aliases = $derived(monster.fantasyAliases ?? {});

  let keyword = $state("");
  const results = $derived(
    searchFantasyOptions(fantasyOptions(aliases), keyword, (skillId) =>
      whitelist.includes(skillId),
    ),
  );

  function add(skillId: number) {
    updateMonsterMonitor((state) => ({
      fantasyWhitelistSkillIds: [
        ...(state.fantasyWhitelistSkillIds ?? []),
        skillId,
      ].sort((a, b) => a - b),
    }));
  }

  /** A fantasy leaves the list with its name. */
  function remove(skillId: number) {
    updateMonsterMonitor((state) => {
      const fantasyAliases = { ...(state.fantasyAliases ?? {}) };
      delete fantasyAliases[String(skillId)];
      return {
        fantasyWhitelistSkillIds: (state.fantasyWhitelistSkillIds ?? []).filter(
          (id) => id !== skillId,
        ),
        fantasyAliases,
      };
    });
  }

  function rename(skillId: number, name: string) {
    updateMonsterMonitor((state) => {
      const fantasyAliases = { ...(state.fantasyAliases ?? {}) };
      if (name) fantasyAliases[String(skillId)] = name;
      else delete fantasyAliases[String(skillId)];
      return { fantasyAliases };
    });
  }
</script>

<SettingsCard
  title={t("monsterMonitor.fantasy.title")}
  description={t("monsterMonitor.fantasy.description")}
>
  <MonitorAllSwitch
    checked={monster.fantasyShowAll}
    onchange={(checked) =>
      updateMonsterMonitor(() => ({ fantasyShowAll: checked }))}
    label={t("monsterMonitor.fantasy.showAll")}
  >
    <div class="space-y-3">
      <input
        type="text"
        bind:value={keyword}
        placeholder={t("monsterMonitor.fantasy.placeholder")}
        class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
      />
      {#if keyword.trim().length > 0}
        <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {#each results as item (item.skillId)}
            <button
              type="button"
              class="border-border/60 bg-muted/20 hover:bg-muted/40 flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors"
              onclick={() => add(item.skillId)}
            >
              <span class="min-w-0 truncate">{item.label}</span>
              <span class="text-muted-foreground shrink-0 text-xs">
                {item.skillId}
              </span>
            </button>
          {:else}
            <p class="text-muted-foreground text-sm">
              {t("monsterMonitor.fantasy.emptySearch")}
            </p>
          {/each}
        </div>
      {/if}

      <EntryList
        items={whitelist}
        key={(skillId) => skillId}
        empty={t("monsterMonitor.fantasy.empty")}
      >
        {#snippet row(skillId)}
          <EntryRow onremove={() => remove(skillId)}>
            <span class="text-muted-foreground w-16 shrink-0 text-xs">
              #{skillId}
            </span>
            <NameField
              class="min-w-40 flex-1"
              value={aliases[String(skillId)] ?? ""}
              placeholder={resolveFantasyDisplayName(skillId)}
              ariaLabel={t("monitorUi.name")}
              onchange={(name) => rename(skillId, name)}
            />
          </EntryRow>
        {/snippet}
      </EntryList>
    </div>
  </MonitorAllSwitch>
</SettingsCard>

<FantasyVoiceSection />

<MonsterPanelStyle panel="fantasy" showProgress={false} />
