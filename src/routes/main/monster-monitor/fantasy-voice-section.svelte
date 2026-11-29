<script lang="ts">
  /**
   * @file The teammate fantasy tab's voice list: fantasies announced when a
   * teammate (not the local player) casts them. The list is its own — the
   * panel's whitelist and display switch play no part. Picking a fantasy
   * opens its editor; nothing is written until its event is switched on
   * inside `VoiceBindingControl`, and "remove" deletes its binding.
   */
  import ChevronDownIcon from "virtual:icons/lucide/chevron-down";
  import { SvelteSet } from "svelte/reactivity";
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
  // The fantasy whose editor was opened last: a pending editor until its
  // event is switched on, then an (expanded) row of the configured list.
  let editingId = $state<number | null>(null);
  const expandedIds = new SvelteSet<number>();

  const pendingId = $derived(
    editingId !== null && !configuredIds.includes(editingId) ? editingId : null,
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

  function toggle(skillId: number) {
    if (!expandedIds.delete(skillId)) expandedIds.add(skillId);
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

{#snippet heading(skillId: number)}
  <span class="text-foreground min-w-0 flex-1 truncate text-sm font-medium">
    {labels.get(skillId) ?? `#${skillId}`}
  </span>
  <span class="text-muted-foreground shrink-0 text-xs">{skillId}</span>
{/snippet}

<section class="border-border/60 bg-card/60 space-y-4 rounded-xl border p-5">
  <div class="space-y-1">
    <h2 class="text-foreground text-base font-semibold">
      {t("monsterMonitor.fantasy.voice.title")}
    </h2>
    <p class="text-muted-foreground text-sm">
      {t("monsterMonitor.fantasy.voice.description")}
    </p>
  </div>

  <div class="space-y-3">
    <input
      type="text"
      bind:value={keyword}
      placeholder={t("monsterMonitor.fantasy.voice.search")}
      class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm outline-none transition-colors"
    />
    {#if keyword.trim().length > 0}
      <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {#each results as item (item.skillId)}
          <button
            type="button"
            class="border-border/60 bg-muted/20 hover:bg-muted/40 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors"
            onclick={() => open(item.skillId)}
          >
            <span class="min-w-0 truncate">{item.label}</span>
            <span class="text-muted-foreground shrink-0 text-xs"
              >{item.skillId}</span
            >
          </button>
        {/each}
      </div>
      {#if results.length === 0}
        <p class="text-muted-foreground text-sm">
          {t("monsterMonitor.fantasy.emptySearch")}
        </p>
      {/if}
    {/if}
  </div>

  {#if pendingId !== null}
    <div class="border-border/60 bg-muted/20 space-y-2 rounded-lg border p-3">
      <div class="flex items-center gap-3">
        {@render heading(pendingId)}
      </div>
      <VoiceBindingControl
        subject={{ kind: "teammateFantasy", skillId: pendingId }}
      />
    </div>
  {/if}

  <div class="space-y-2">
    {#each configuredIds as skillId (skillId)}
      {@const expanded = expandedIds.has(skillId)}
      <div class="border-border/60 bg-muted/20 space-y-2 rounded-lg border p-3">
        <div class="flex items-center gap-3">
          <button
            type="button"
            class="text-muted-foreground hover:text-foreground flex min-w-0 flex-1 items-center gap-3 text-left text-xs"
            onclick={() => toggle(skillId)}
          >
            {@render heading(skillId)}
            <ChevronDownIcon
              class="h-3.5 w-3.5 shrink-0 transition-transform duration-200 {expanded
                ? 'rotate-180'
                : ''}"
            />
          </button>
          <button
            type="button"
            class="border-border/60 text-destructive hover:bg-destructive/10 shrink-0 rounded border px-2 py-1 text-xs"
            onclick={() => remove(skillId)}
          >
            {t("monsterMonitor.fantasy.voice.remove")}
          </button>
        </div>
        {#if expanded}
          <VoiceBindingControl subject={{ kind: "teammateFantasy", skillId }} />
        {/if}
      </div>
    {:else}
      {#if pendingId === null}
        <p class="text-muted-foreground text-sm">
          {t("monsterMonitor.fantasy.voice.empty")}
        </p>
      {/if}
    {/each}
  </div>
</section>
