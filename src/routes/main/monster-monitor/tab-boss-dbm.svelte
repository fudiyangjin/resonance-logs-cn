<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import NameField from "$lib/components/monitor/NameField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import { lookupDbmDefaultName, searchDbmEntries } from "$lib/config/dbm-table";
  import { t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import { SETTINGS, ensureDbmAliases } from "$lib/settings-store";
  import { subjectHasBindings } from "$lib/voice-binding-subject.svelte.js";
  import MonsterPanelStyle from "./monster-panel-style.svelte";

  // The list is the name map: a listed skill always has a name (its
  // default until renamed); its voice binding leaves with it.
  const names = $derived(ensureDbmAliases(SETTINGS.monsterMonitor.state.dbmAliases));
  const ids = $derived(Object.keys(names).map(Number));

  let keyword = $state("");
  const results = $derived(
    keyword.trim()
      ? searchDbmEntries(keyword).filter((item) => !names[String(item.id)])
      : [],
  );
  const expandedIds = new SvelteSet<number>();

  function defaultName(id: number): string {
    return lookupDbmDefaultName(id) ?? `#${id}`;
  }

  function setName(id: number, name: string) {
    updateMonsterMonitor((state) => ({
      dbmAliases: { ...(state.dbmAliases ?? {}), [String(id)]: name },
    }));
  }

  function remove(id: number) {
    updateMonsterMonitor((state) => {
      const dbmAliases = { ...(state.dbmAliases ?? {}) };
      delete dbmAliases[String(id)];
      return { dbmAliases };
    });
    expandedIds.delete(id);
  }
</script>

<SettingsCard
  title={t("monsterMonitor.bossDbm.alias.title")}
  description={t("monsterMonitor.bossDbm.alias.description")}
>
  <input
    type="text"
    bind:value={keyword}
    placeholder={t("monsterMonitor.bossDbm.alias.searchPlaceholder")}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
  />
  {#if keyword.trim().length > 0}
    <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {#each results as item (item.id)}
        <button
          type="button"
          class="border-border/60 bg-muted/20 hover:bg-muted/40 flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors"
          onclick={() => setName(item.id, defaultName(item.id))}
        >
          <span class="min-w-0 truncate">{item.name}</span>
          <span class="text-muted-foreground shrink-0 text-xs">{item.id}</span>
        </button>
      {:else}
        <p class="text-muted-foreground text-sm">
          {t("monsterMonitor.bossDbm.alias.emptySearch")}
        </p>
      {/each}
    </div>
  {/if}

  <EntryList
    items={ids}
    key={(id) => id}
    empty={t("monsterMonitor.bossDbm.alias.empty")}
  >
    {#snippet row(id)}
      <EntryRow
        onremove={() => remove(id)}
        detailsActive={subjectHasBindings({ kind: "dbm", baseSkillId: id })}
        bind:expanded={
          () => expandedIds.has(id),
          (open) => (open ? expandedIds.add(id) : expandedIds.delete(id))
        }
      >
        <span class="text-muted-foreground w-24 shrink-0 text-xs">#{id}</span>
        <NameField
          class="min-w-40 flex-1"
          value={names[String(id)] ?? ""}
          placeholder={defaultName(id)}
          ariaLabel={t("monitorUi.name")}
          empty="restore"
          onchange={(name) => setName(id, name)}
        />
        {#snippet details()}
          <VoiceBindingControl subject={{ kind: "dbm", baseSkillId: id }} />
        {/snippet}
      </EntryRow>
    {/snippet}
  </EntryList>
</SettingsCard>

<MonsterPanelStyle
  panel="bossDbm"
  description={t("monsterMonitor.bossDbm.description")}
  columnGapMax={240}
/>
