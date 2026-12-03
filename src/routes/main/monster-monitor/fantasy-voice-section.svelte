<script lang="ts">
  /**
   * @file The teammate fantasy tab's voice list: fantasies announced when a
   * teammate (not the local player) casts them. The list is its own — the
   * panel's whitelist and display switch play no part. Picking a fantasy
   * opens its editor; nothing is written until its event is switched on
   * inside `VoiceBindingControl`, and "remove" deletes its binding.
   */
  import { SvelteSet } from "svelte/reactivity";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import { fantasyOptions, searchFantasyOptions } from "$lib/fantasy-icons";
  import { t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import {
    ensureTeammateFantasyVoiceConfigs,
    SETTINGS,
  } from "$lib/settings-store";
  import { teammateFantasyConfigIds } from "$lib/voice/subjects/teammate-fantasy";

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const choices = $derived(fantasyOptions(monster.fantasyAliases));
  const configuredIds = $derived(teammateFantasyConfigIds(monster));
  const labels = $derived(
    new Map(choices.map((item) => [item.skillId, item.label])),
  );

  let keyword = $state("");
  // The fantasy whose editor was opened last: a pending row until its
  // event is switched on, then a row of the configured list.
  let editingId = $state<number | null>(null);
  const expandedIds = new SvelteSet<number>();

  const pendingId = $derived(
    editingId !== null && !configuredIds.includes(editingId) ? editingId : null,
  );
  const rows = $derived(
    pendingId === null ? configuredIds : [pendingId, ...configuredIds],
  );
  const results = $derived(
    searchFantasyOptions(choices, keyword, (skillId) =>
      configuredIds.includes(skillId),
    ),
  );

  function open(skillId: number) {
    editingId = skillId;
    expandedIds.add(skillId);
    keyword = "";
  }

  function remove(skillId: number) {
    updateMonsterMonitor((state) => {
      const next = {
        ...ensureTeammateFantasyVoiceConfigs(state.teammateFantasyVoiceConfigs),
      };
      delete next[String(skillId)];
      return { teammateFantasyVoiceConfigs: next };
    });
    expandedIds.delete(skillId);
    if (editingId === skillId) editingId = null;
  }
</script>

<SettingsCard
  title={t("monsterMonitor.fantasy.voice.title")}
  description={t("monsterMonitor.fantasy.voice.description")}
>
  <input
    type="text"
    bind:value={keyword}
    placeholder={t("monsterMonitor.fantasy.voice.search")}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
  />
  {#if keyword.trim().length > 0}
    <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {#each results as item (item.skillId)}
        <button
          type="button"
          class="border-border/60 bg-muted/20 hover:bg-muted/40 flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors"
          onclick={() => open(item.skillId)}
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
    items={rows}
    key={(skillId) => skillId}
    empty={t("monsterMonitor.fantasy.voice.empty")}
  >
    {#snippet row(skillId)}
      <EntryRow
        onremove={skillId === pendingId ? undefined : () => remove(skillId)}
        detailsActive={skillId !== pendingId}
        bind:expanded={
          () => expandedIds.has(skillId),
          (open) => (open ? expandedIds.add(skillId) : expandedIds.delete(skillId))
        }
      >
        <span class="text-foreground min-w-0 flex-1 truncate text-sm">
          {labels.get(skillId) ?? `#${skillId}`}
        </span>
        <span class="text-muted-foreground shrink-0 text-xs">{skillId}</span>
        {#snippet details()}
          <VoiceBindingControl subject={{ kind: "teammateFantasy", skillId }} />
        {/snippet}
      </EntryRow>
    {/snippet}
  </EntryList>
</SettingsCard>
