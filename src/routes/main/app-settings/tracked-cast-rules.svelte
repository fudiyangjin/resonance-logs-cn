<script lang="ts">
  /**
   * Editor of the recorded local casts ("持续技能") in app settings →
   * 历史记录. Global (`SETTINGS.historyRecording.casts`), and only fights
   * recorded after a change use it.
   */
  import { SETTINGS } from "$lib/settings-store";
  import {
    ensureTrackedCasts,
    trackedCastNames,
    trackedCastSkillOptions,
  } from "$lib/history-recording";
  import { getClassConfigs } from "$lib/skill-mappings";
  import { t } from "$lib/i18n/index.svelte";

  const CUSTOM = -1;
  const classes = $derived(getClassConfigs());
  let classId = $state(0);
  let chosen = $state(0);
  let customId = $state<number | undefined>();
  const profession = $derived(
    classes.find((c) => c.classId === classId) ?? classes[0],
  );
  const casts = $derived(
    ensureTrackedCasts(SETTINGS.historyRecording.state.casts),
  );
  const names = $derived(trackedCastNames());
  const available = $derived(
    (profession ? trackedCastSkillOptions(profession) : []).filter(
      (s) => !casts.includes(s.skillId),
    ),
  );
  const selectedId = $derived(
    chosen === CUSTOM
      ? CUSTOM
      : (available.find((s) => s.skillId === chosen)?.skillId ??
          available[0]?.skillId ??
          CUSTOM),
  );
  const candidate = $derived(selectedId === CUSTOM ? customId : selectedId);
  const canAdd = $derived(
    candidate !== undefined &&
      Number.isInteger(candidate) &&
      candidate > 0 &&
      candidate <= 2147483647 &&
      !casts.includes(candidate),
  );

  function save(next: number[]) {
    SETTINGS.historyRecording.state.casts = ensureTrackedCasts(next);
  }

  function add() {
    if (!canAdd || candidate === undefined) return;
    save([...casts, candidate]);
    customId = undefined;
  }
</script>

<div class="space-y-2 text-sm">
  <p class="text-muted-foreground text-xs">{t("burst.recordHint")}</p>
  <div class="flex flex-wrap items-center gap-2">
    <select
      class="bg-background rounded border p-1"
      aria-label={t("burst.class")}
      value={profession?.classId}
      onchange={(e) => {
        classId = Number(e.currentTarget.value);
        chosen = 0;
      }}
    >
      {#each classes as c (c.classId)}<option value={c.classId}>
          {c.className}
        </option>{/each}
    </select>
    <select
      class="bg-background rounded border p-1"
      aria-label={t("burst.cast")}
      value={selectedId}
      onchange={(e) => (chosen = Number(e.currentTarget.value))}
    >
      {#each available as s (s.skillId)}<option value={s.skillId}>
          {s.name} · {s.skillId}
        </option>{/each}
      <option value={CUSTOM}>{t("burst.castId")}</option>
    </select>
    {#if selectedId === CUSTOM}
      <input
        aria-label={t("burst.castId")}
        class="bg-background w-32 rounded border px-2 py-1"
        type="number"
        min="1"
        max="2147483647"
        step="1"
        bind:value={customId}
        placeholder={t("burst.castId")}
      />
    {/if}
    <button class="rounded border px-2 py-1" disabled={!canAdd} onclick={add}>
      {t("burst.add")}
    </button>
  </div>
  {#each casts as skillId (skillId)}
    <div class="flex items-center gap-2 border-t py-2">
      <span class="min-w-0 flex-1">
        {names.get(skillId) ?? skillId} · {skillId}
      </span>
      <button
        class="text-muted-foreground hover:text-foreground"
        onclick={() => save(casts.filter((id) => id !== skillId))}
      >
        {t("burst.remove")}
      </button>
    </div>
  {:else}<p class="text-muted-foreground">{t("burst.emptyRules")}</p>{/each}
</div>
