<script lang="ts">
  import { SvelteSet } from "svelte/reactivity";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import NameField from "$lib/components/monitor/NameField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import {
    createEntryFromEntityDurationPreset,
    getEntityDurationPresets,
  } from "$lib/config/entity-duration-presets";
  import {
    createEntityDurationEntry,
    ensureEntityDurationEntries,
    isValidEntityId,
    moveEntityDurationEntry,
    patchEntityDurationEntry,
    type EntityDurationEntryPatch,
  } from "$lib/entity-duration-entries";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import {
    SETTINGS,
    type EntityDurationEntry,
    type EntityDurationScope,
  } from "$lib/settings-store";
  import { blurOnEnter } from "$lib/utils.svelte";
  import { subjectHasBindings } from "$lib/voice-binding-subject.svelte.js";
  import MonsterPanelStyle from "./monster-panel-style.svelte";

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const entries = $derived(
    ensureEntityDurationEntries(monster.entityDurationEntries),
  );
  const presets = $derived(getEntityDurationPresets(getLocale()));
  const monitoredIds = $derived(new Set(entries.map((e) => e.monsterId)));

  let manualIdText = $state("");
  let manualLabel = $state("");
  let manualSecondsText = $state("");
  let manualScope = $state<EntityDurationScope>("self");
  let manualMerge = $state(false);
  let manualIdInvalid = $state(false);
  const expandedIds = new SvelteSet<string>();

  const inputClass =
    "border-border/60 bg-background/60 text-foreground focus:border-primary rounded-md border px-2 py-1.5 text-sm outline-none";

  /** Edits the list; a second entry for the same entity is dropped. */
  function edit(
    update: (entries: EntityDurationEntry[]) => readonly EntityDurationEntry[],
  ) {
    updateMonsterMonitor((state) => ({
      entityDurationEntries: ensureEntityDurationEntries(
        update(ensureEntityDurationEntries(state.entityDurationEntries)),
      ),
    }));
  }

  function patch(id: string, change: EntityDurationEntryPatch) {
    edit((list) =>
      list.map((entry) =>
        entry.id === id ? patchEntityDurationEntry(entry, change) : entry,
      ),
    );
  }

  function remove(id: string) {
    edit((list) => list.filter((entry) => entry.id !== id));
    expandedIds.delete(id);
  }

  function parseSeconds(text: string): number | undefined {
    const trimmed = text.trim();
    if (!trimmed) return undefined;
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
    return Math.round(seconds * 1000);
  }

  function submitManual() {
    const id = Number(manualIdText.trim());
    if (!isValidEntityId(id)) {
      manualIdInvalid = true;
      return;
    }
    manualIdInvalid = false;
    const durationMs = parseSeconds(manualSecondsText);
    const entry = createEntityDurationEntry({
      monsterId: id,
      label: manualLabel,
      scope: manualScope,
      merge: manualMerge,
      ...(durationMs !== undefined ? { durationMs } : {}),
    });
    edit((list) => [...list, entry]);
    manualIdText = "";
    manualLabel = "";
    manualSecondsText = "";
  }

  function secondsText(entry: EntityDurationEntry): string {
    return entry.durationMs === undefined
      ? ""
      : String(Math.round(entry.durationMs / 100) / 10);
  }
</script>

<SettingsCard title={t("monsterMonitor.entityDuration.addTitle")}>
  <h3 class="text-foreground text-sm font-medium">
    {t("monsterMonitor.entityDuration.presetsTitle")}
  </h3>
  <div class="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
    {#each presets as preset (preset.key)}
      {@const added = monitoredIds.has(preset.monsterId)}
      <button
        type="button"
        class="border-border/60 bg-muted/20 hover:bg-muted/40 flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50"
        disabled={added}
        onclick={() =>
          edit((list) => [
            ...list,
            createEntryFromEntityDurationPreset(preset),
          ])}
      >
        {#if preset.imagePath}
          <img
            src={preset.imagePath}
            alt=""
            class="h-9 w-9 shrink-0 rounded-md object-cover"
          />
        {/if}
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-foreground truncate font-medium"
            >{preset.label}</span
          >
          <span class="text-muted-foreground text-xs">
            #{preset.monsterId}
            {#if preset.durationMs !== undefined}
              · {Math.round(preset.durationMs / 1000)}s
            {/if}
            · {preset.scope === "any"
              ? t("monsterMonitor.entityDuration.scope.any")
              : t("monsterMonitor.entityDuration.scope.self")}
            {#if preset.merge}
              · {t("monsterMonitor.entityDuration.merge")}
            {/if}
          </span>
        </span>
        {#if added}
          <span class="text-muted-foreground shrink-0 text-xs">
            {t("monsterMonitor.entityDuration.presetAdded")}
          </span>
        {/if}
      </button>
    {/each}
  </div>

  <h3
    class="text-foreground border-border/40 border-t pt-3 text-sm font-medium"
  >
    {t("monsterMonitor.entityDuration.manualTitle")}
  </h3>
  <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
    <label class="flex flex-col gap-1 text-xs">
      <span class="text-muted-foreground">
        {t("monsterMonitor.entityDuration.monsterId")}
      </span>
      <input
        type="text"
        inputmode="numeric"
        class={inputClass}
        bind:value={manualIdText}
        placeholder="179903"
        aria-invalid={manualIdInvalid}
        aria-describedby={manualIdInvalid ? "entity-id-error" : undefined}
      />
    </label>
    <label class="flex flex-col gap-1 text-xs">
      <span class="text-muted-foreground">
        {t("monsterMonitor.entityDuration.label")}
      </span>
      <input type="text" class={inputClass} bind:value={manualLabel} />
    </label>
    <label class="flex flex-col gap-1 text-xs">
      <span class="text-muted-foreground">
        {t("monsterMonitor.entityDuration.durationSeconds")}
      </span>
      <input
        type="text"
        inputmode="decimal"
        class={inputClass}
        bind:value={manualSecondsText}
        placeholder="35"
      />
    </label>
    <label class="flex flex-col gap-1 text-xs">
      <span class="text-muted-foreground">
        {t("monsterMonitor.entityDuration.scope")}
      </span>
      <select class={inputClass} bind:value={manualScope}>
        <option value="self">
          {t("monsterMonitor.entityDuration.scope.self")}
        </option>
        <option value="any">
          {t("monsterMonitor.entityDuration.scope.any")}
        </option>
      </select>
    </label>
  </div>
  <label class="text-foreground flex items-center gap-2 text-xs">
    <input type="checkbox" class="accent-primary" bind:checked={manualMerge} />
    {t("monsterMonitor.entityDuration.merge")}
    <span class="text-muted-foreground">
      {t("monsterMonitor.entityDuration.mergeHint")}
    </span>
  </label>
  <p class="text-muted-foreground text-xs">
    {t("monsterMonitor.entityDuration.durationHint")}
  </p>
  {#if manualIdInvalid}
    <p id="entity-id-error" class="text-destructive text-xs" role="alert">
      {t("monsterMonitor.entityDuration.invalidId")}
    </p>
  {/if}
  <button
    type="button"
    class="bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer rounded-lg px-3 py-2 text-sm font-medium transition-colors"
    onclick={submitManual}
  >
    {t("monsterMonitor.entityDuration.add")}
  </button>
</SettingsCard>

<SettingsCard
  title={t("monsterMonitor.entityDuration.title")}
  description={t("monsterMonitor.entityDuration.description")}
>
  <SettingsSwitch
    label={t("monsterMonitor.entityDuration.monitorAll")}
    description={t("monsterMonitor.entityDuration.monitorAllDesc")}
    checked={monster.entityDurationMonitorAll === true}
    onCheckedChange={(checked) =>
      updateMonsterMonitor(() => ({ entityDurationMonitorAll: checked }))}
  />

  <EntryList
    items={entries}
    key={(entry) => entry.id}
    empty={t("monsterMonitor.entityDuration.empty")}
  >
    {#snippet row(entry, index)}
      <EntryRow
        {index}
        count={entries.length}
        onmove={(direction) =>
          edit((list) => moveEntityDurationEntry(list, entry.id, direction))}
        onremove={() => remove(entry.id)}
        shown={!entry.hidden}
        onshownchange={(shown) => patch(entry.id, { hidden: !shown })}
        detailsActive={subjectHasBindings({
          kind: "entity",
          monsterId: entry.monsterId,
          scope: entry.scope,
        })}
        bind:expanded={
          () => expandedIds.has(entry.id),
          (open) =>
            open ? expandedIds.add(entry.id) : expandedIds.delete(entry.id)
        }
      >
        <span class="text-muted-foreground w-20 shrink-0 text-xs">
          #{entry.monsterId}
        </span>
        <NameField
          class="min-w-32 flex-1"
          value={entry.label}
          placeholder={t("monsterMonitor.entityDuration.label")}
          ariaLabel={t("monsterMonitor.entityDuration.label")}
          onchange={(label) => patch(entry.id, { label })}
        />
        <input
          type="text"
          inputmode="decimal"
          class="{inputClass} w-24"
          aria-label={t("monsterMonitor.entityDuration.durationSeconds")}
          value={secondsText(entry)}
          placeholder={t("monsterMonitor.entityDuration.noDuration")}
          {@attach blurOnEnter}
          onchange={(event) => {
            const durationMs = parseSeconds(event.currentTarget.value);
            patch(entry.id, { durationMs: durationMs ?? null });
          }}
        />
        <select
          class="{inputClass} w-28"
          aria-label={t("monsterMonitor.entityDuration.scope")}
          value={entry.scope}
          onchange={(event) =>
            patch(entry.id, {
              scope: event.currentTarget.value === "any" ? "any" : "self",
            })}
        >
          <option value="self">
            {t("monsterMonitor.entityDuration.scope.self")}
          </option>
          <option value="any">
            {t("monsterMonitor.entityDuration.scope.any")}
          </option>
        </select>
        <label
          class="text-foreground flex shrink-0 items-center gap-2 text-xs"
          title={t("monsterMonitor.entityDuration.mergeHint")}
        >
          <input
            type="checkbox"
            class="accent-primary"
            checked={entry.merge === true}
            onchange={(event) =>
              patch(entry.id, { merge: event.currentTarget.checked })}
          />
          {t("monsterMonitor.entityDuration.merge")}
        </label>
        {#snippet details()}
          <p class="text-muted-foreground text-xs">
            {t("monsterMonitor.entityDuration.voice.hint")}
          </p>
          <VoiceBindingControl
            subject={{
              kind: "entity",
              monsterId: entry.monsterId,
              scope: entry.scope,
            }}
          />
        {/snippet}
      </EntryRow>
    {/snippet}
  </EntryList>
</SettingsCard>

<MonsterPanelStyle panel="entityDuration" columnGapMax={240} />
