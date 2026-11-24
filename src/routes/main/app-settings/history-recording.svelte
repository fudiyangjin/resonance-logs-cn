<script lang="ts">
  /**
   * App settings → 历史记录: what history records beyond the combat facts,
   * for the burst review. Global (`SETTINGS.historyRecording`): it never
   * changes with a loadout or skill monitor profile, and only fights
   * recorded after a change use it.
   */
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import {
    getAvailableBuffDefinitions,
    lookupBuffMeta,
    resolveBuffDisplayName,
    searchBuffCandidates,
  } from "$lib/config/buff-name-table";
  import { buffIconSourceId, ensureBuffComposites } from "$lib/buff-composites";
  import { ensureBuffIconOverrides, resolveBuffIconSrc } from "$lib/buff-icons";
  import { buffIconDirUrlPrefix } from "$lib/buff-icon-dir.svelte";
  import { buildConfiguredBuffPlan } from "$lib/buff-monitor-plan";
  import { activeProfile } from "$lib/skill-monitor-profile.svelte.js";
  import {
    HISTORY_BUILTIN_BUFFS,
    MAX_HISTORY_BUFFS,
    ensureRecordedBuffIds,
  } from "$lib/history-recording";
  import { SETTINGS, getSkillBuffDisplayAliases } from "$lib/settings-store";
  import { t } from "$lib/i18n/index.svelte";
  import TrackedCastRules from "./tracked-cast-rules.svelte";

  let search = $state("");

  const aliases = $derived(getSkillBuffDisplayAliases());
  const composites = $derived(
    ensureBuffComposites(SETTINGS.skillMonitor.state.buffComposites),
  );
  const iconOverrides = $derived(
    ensureBuffIconOverrides(SETTINGS.skillMonitor.state.buffIconOverrides),
  );
  const availableBuffMap = $derived(
    new Map(getAvailableBuffDefinitions().map((buff) => [buff.baseId, buff])),
  );
  const buffIds = $derived(
    ensureRecordedBuffIds(SETTINGS.historyRecording.state.buffIds),
  );
  const chosen = $derived(new Set(buffIds));
  const atLimit = $derived(buffIds.length >= MAX_HISTORY_BUFFS);
  const results = $derived(searchBuffCandidates(search, aliases, composites));
  /** The coverage list is recorded too, while its profile is enabled. */
  const coverage = $derived(buildConfiguredBuffPlan(activeProfile()));

  function iconSrc(buffId: number): string | null {
    return resolveBuffIconSrc(
      buffId,
      lookupBuffMeta(buffIconSourceId(buffId, composites))?.spriteFile,
      iconOverrides,
      buffIconDirUrlPrefix(),
    );
  }

  function save(next: number[]) {
    SETTINGS.historyRecording.state.buffIds = ensureRecordedBuffIds(next);
  }

  function toggle(buffId: number) {
    if (chosen.has(buffId)) save(buffIds.filter((id) => id !== buffId));
    else if (!atLimit) save([...buffIds, buffId]);
  }
</script>

<div class="space-y-3">
  <p class="text-muted-foreground text-xs">
    {t("historyRecording.description")}
  </p>

  <section
    class="border-border/60 bg-card/40 rounded-lg border px-4 py-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <h2 class="text-foreground mb-2 text-base font-semibold">
      {t("historyRecording.casts.title")}
    </h2>
    <TrackedCastRules />
  </section>

  <section
    class="border-border/60 bg-card/40 rounded-lg border px-4 py-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)] space-y-3"
  >
    <div class="space-y-1">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-foreground text-base font-semibold">
          {t("historyRecording.buffs.title")}
        </h2>
        <span class="text-muted-foreground text-xs tabular-nums">
          {t("historyRecording.buffs.count", {
            count: buffIds.length,
            max: MAX_HISTORY_BUFFS,
          })}
        </span>
      </div>
      <p class="text-muted-foreground text-xs">
        {t("historyRecording.buffs.description")}
      </p>
    </div>

    <input
      class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-80"
      type="text"
      placeholder={t("historyRecording.buffs.search")}
      bind:value={search}
    />
    {#if search.trim()}
      <BuffSearchResultGrid
        items={results}
        {availableBuffMap}
        onSelect={toggle}
        isSelected={(buffId) => chosen.has(buffId)}
        isDisabled={(buffId) => atLimit && !chosen.has(buffId)}
        getStatusLabel={(buffId) =>
          chosen.has(buffId) ? t("historyRecording.buffs.added") : null}
        getIconSrc={iconSrc}
      />
      {#if atLimit}
        <p class="text-xs text-amber-400">
          {t("historyRecording.buffs.limit", { max: MAX_HISTORY_BUFFS })}
        </p>
      {/if}
    {/if}

    {#if buffIds.length === 0}
      <p class="text-muted-foreground text-xs">
        {t("historyRecording.buffs.empty")}
      </p>
    {:else}
      <ul class="flex flex-wrap gap-2">
        {#each buffIds as buffId (buffId)}
          <li
            class="border-border/60 bg-muted/20 flex items-center gap-2 rounded-lg border px-2 py-1 text-sm"
          >
            {#if iconSrc(buffId)}
              <img src={iconSrc(buffId)} alt="" class="size-5 rounded-sm" />
            {/if}
            <span class="text-foreground">
              {resolveBuffDisplayName(buffId, aliases)}
              <span class="text-muted-foreground text-xs">#{buffId}</span>
            </span>
            <button
              type="button"
              class="text-muted-foreground hover:text-foreground text-xs"
              aria-label={t("historyRecording.buffs.remove") +
                " " +
                resolveBuffDisplayName(buffId, aliases)}
              onclick={() => toggle(buffId)}
            >
              ✕
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if coverage.enabled && coverage.timelineIds.length}
      <p class="text-muted-foreground border-border/60 border-t pt-2 text-xs">
        {t("historyRecording.coverage", {
          count: coverage.timelineIds.length,
        })}
      </p>
    {/if}
  </section>

  <section
    class="border-border/60 bg-card/40 rounded-lg border px-4 py-3 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)] space-y-2"
  >
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-foreground text-base font-semibold">
        {t("historyRecording.builtin.title")}
      </h2>
      <span class="text-muted-foreground text-xs tabular-nums">
        {HISTORY_BUILTIN_BUFFS.length}
      </span>
    </div>
    <p class="text-muted-foreground text-xs">
      {t("historyRecording.builtin.description", { max: MAX_HISTORY_BUFFS })}
    </p>
    <details class="text-xs">
      <summary class="text-muted-foreground cursor-pointer">
        {t("historyRecording.builtin.show")}
      </summary>
      <ul class="mt-2 flex flex-wrap gap-1.5">
        {#each HISTORY_BUILTIN_BUFFS as buffId (buffId)}
          <li
            class="border-border/60 bg-muted/20 flex items-center gap-1 rounded border px-1.5 py-0.5"
            title={`#${buffId}`}
          >
            {#if iconSrc(buffId)}
              <img src={iconSrc(buffId)} alt="" class="size-4 rounded-sm" />
            {/if}
            {resolveBuffDisplayName(buffId, aliases)}
          </li>
        {/each}
      </ul>
    </details>
  </section>
</div>
