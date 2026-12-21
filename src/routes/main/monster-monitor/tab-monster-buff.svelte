<!--
  Target buffs: the buffs watched on the boss (the ones the player applied,
  or anyone's), which show first, and the panel's look. A buff's name,
  alert and voice are set in the buff settings (⚙ opens them here).
-->
<script lang="ts">
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import BuffChip from "$lib/components/buff-settings/BuffChip.svelte";
  import BuffSettingsDialog from "$lib/components/buff-settings/BuffSettingsDialog.svelte";
  import PriorityList from "$lib/components/buff-settings/PriorityList.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import PanelStyleSection, {
    TEXT_ROW_FIELDS,
  } from "$lib/components/hud/PanelStyleSection.svelte";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import {
    createMonsterBuffContent,
    DEFAULT_MONSTER_BUFF_PANEL,
    indexMonsterBuffs,
    removeMonsterBuffPanel,
    setMonsterBuffEntry,
    type MonsterBuffScope,
  } from "$lib/monster-buff-panels";
  import type { MonsterBuffContent } from "$lib/profile-content";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import {
    buffDefinitionMap,
    buffIconSrc,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import { monsterBuffSettings } from "$lib/buff-settings.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { toggle, unique } from "$lib/list-ops";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import { SETTINGS } from "$lib/settings-store";

  const monster = $derived(SETTINGS.monsterMonitor.state);
  const pins = $derived(unique(monster.buffPriorityIds ?? []));

  const panels = $derived(monster.monsterBuffPanels);
  const members = $derived(indexMonsterBuffs(panels));
  let selectedId = $state(DEFAULT_MONSTER_BUFF_PANEL);
  const panel = $derived(panels.find((p) => p.id === selectedId) ?? panels[0]!);
  const belongsHere = (buffId: number) =>
    (members.get(buffId)?.panel.id ?? DEFAULT_MONSTER_BUFF_PANEL) === panel?.id;
  const panelPins = $derived(pins.filter(belongsHere));
  function setPins(next: number[]) {
    let at = 0;
    const merged: number[] = [];
    for (const id of pins) {
      if (!belongsHere(id)) merged.push(id);
      else if (at < next.length) merged.push(next[at++]!);
    }
    updateMonsterMonitor(() => ({
      buffPriorityIds: [...merged, ...next.slice(at)],
    }));
  }
  let confirmDelete = $state(false);
  let deleting = $state<{
    profileId: string;
    panel: MonsterBuffContent;
  } | null>(null);
  const panelName = (p: MonsterBuffContent) =>
    p.name || t("monsterBuffPanel.default");
  function addPanel() {
    const id = crypto.randomUUID();
    const name = t("skillMonitor.defaults.customPanelGroupName", {
      index: panels.length + 1,
    });
    const next = createMonsterBuffContent(panel.style, id, name);
    updateMonsterMonitor((state) => ({
      monsterBuffPanels: [...state.monsterBuffPanels, next],
    }));
    selectedId = id;
  }
  function patchBuffPanel(
    id: string,
    patch: Partial<Pick<MonsterBuffContent, "name" | "style">>,
  ) {
    updateMonsterMonitor((state) => ({
      monsterBuffPanels: state.monsterBuffPanels.map((p) =>
        p.id === id ? { ...p, ...patch } : p,
      ),
    }));
  }
  let keywords = $state<Record<MonsterBuffScope, string>>({
    self: "",
    global: "",
  });
  let settingsBuffId = $state<number | null>(null);

  function toggleIn(list: MonsterBuffScope, buffId: number) {
    const existing = members.get(buffId);
    const scope =
      existing && existing.panel.id !== panel.id
        ? existing.scope
        : existing?.scope === list
          ? null
          : list;
    updateMonsterMonitor((state) => ({
      monsterBuffPanels: setMonsterBuffEntry(
        state.monsterBuffPanels,
        buffId,
        panel.id,
        scope,
      ),
    }));
  }

  function statusLabel(list: MonsterBuffScope, buffId: number): string | null {
    const member = members.get(buffId);
    if (!member) return null;
    if (member.panel.id !== panel.id)
      return t("monsterBuffPanel.moveHere", { name: panelName(member.panel) });
    const current = member.scope;
    if (current === list) {
      return list === "self"
        ? t("monsterMonitor.buffSearch.status.addedSelf")
        : t("monsterMonitor.buffSearch.status.addedGlobal");
    }
    return current === "self"
      ? t("monsterMonitor.buffSearch.status.currentSelf")
      : t("monsterMonitor.buffSearch.status.currentGlobal");
  }
</script>

{#snippet picker(list: MonsterBuffScope, ids: readonly number[])}
  {@const keyword = keywords[list]}
  <input
    aria-label={t(
      list === "self"
        ? "monsterMonitor.buffGroups.self.title"
        : "monsterMonitor.buffGroups.global.title",
    )}
    type="text"
    value={keyword}
    oninput={(event) =>
      (keywords = { ...keywords, [list]: event.currentTarget.value })}
    placeholder={list === "self"
      ? t("monsterMonitor.buffSearch.placeholderSelf")
      : t("monsterMonitor.buffSearch.placeholderGlobal")}
    class="border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary w-full rounded-lg border px-3 py-2 text-sm transition-colors outline-none"
  />
  {#if keyword.trim().length > 0}
    <BuffSearchResultGrid
      items={searchBuffs(keyword)}
      availableBuffMap={buffDefinitionMap()}
      onSelect={(buffId) => toggleIn(list, buffId)}
      isSelected={(buffId) => ids.includes(buffId)}
      getStatusLabel={(buffId) => statusLabel(list, buffId)}
      getIconSrc={buffIconSrc}
      emptyMessage={t("monsterMonitor.buffSearch.empty")}
      minColumnWidth={180}
    />
  {/if}
  {#if ids.length > 0}
    <div class="flex flex-wrap gap-2">
      {#each ids as buffId (buffId)}
        <BuffChip
          {buffId}
          pinned={pins.includes(buffId)}
          onpin={() =>
            updateMonsterMonitor((state) => ({
              buffPriorityIds: toggle(
                unique(state.buffPriorityIds ?? []),
                buffId,
              ),
            }))}
          onsettings={() => (settingsBuffId = buffId)}
          onremove={() => toggleIn(list, buffId)}
        />
      {/each}
    </div>
  {:else}
    <p class="text-muted-foreground text-xs">
      {t("monsterMonitor.buffGroups.empty")}
    </p>
  {/if}
{/snippet}

<SettingsCard title={t("monsterBuffPanel.panels")}>
  <div class="flex flex-wrap items-center gap-2">
    {#each panels as item (item.id)}
      <button
        type="button"
        aria-pressed={item.id === panel?.id}
        class="border-border rounded-md border px-3 py-1.5 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10"
        onclick={() => (selectedId = item.id)}
      >
        {panelName(item)}
        <span class="text-muted-foreground">({item.entries.length})</span>
      </button>
    {/each}
    <button
      type="button"
      class="text-primary rounded-md px-3 py-1.5 text-sm"
      onclick={addPanel}>{t("monsterBuffPanel.add")}</button
    >
  </div>
  <SettingsSwitch
    checked={monster.selfAppliedMonitorAll}
    onCheckedChange={(selfAppliedMonitorAll) =>
      updateMonsterMonitor(() => ({ selfAppliedMonitorAll }))}
    label={t("monsterMonitor.buffGroups.self.monitorAll")}
    description={t("monsterBuffPanel.discovery")}
  />
</SettingsCard>

{#if panel}
  {#if panel.id !== DEFAULT_MONSTER_BUFF_PANEL}
    <div class="flex flex-wrap items-center gap-2">
      <input
        aria-label={t("skillMonitor.customPanel.groupName")}
        class="border-border bg-background min-w-0 rounded-md border px-3 py-1.5 text-sm"
        value={panel.name}
        onchange={(e) => {
          const name = e.currentTarget.value.trim() || panel.name;
          e.currentTarget.value = name;
          patchBuffPanel(panel.id, { name });
        }}
      />
      <button
        type="button"
        class="text-destructive rounded-md px-3 py-1.5 text-sm"
        onclick={() => {
          deleting = { profileId: monster.mirroredProfileId, panel };
          confirmDelete = true;
        }}>{t("common.delete")}</button
      >
    </div>
  {/if}
  <div class="grid gap-6 xl:grid-cols-2">
    <SettingsCard
      title={t("monsterMonitor.buffGroups.self.title")}
      description={t("monsterMonitor.buffGroups.self.description")}
    >
      {@render picker(
        "self",
        panel.entries.filter((e) => e.scope === "self").map((e) => e.buffId),
      )}
    </SettingsCard>

    <SettingsCard
      title={t("monsterMonitor.buffGroups.global.title")}
      description={t("monsterMonitor.buffGroups.global.description")}
    >
      {@render picker(
        "global",
        panel.entries.filter((e) => e.scope === "global").map((e) => e.buffId),
      )}
    </SettingsCard>
  </div>

  <PriorityList
    ids={panelPins}
    description={t("monsterBuffPanel.priority")}
    accepts={belongsHere}
    onchange={setPins}
  />

  {#key panel.id}
    <PanelStyleSection
      layoutId={`monster:buff:${panel.id}`}
      style={panel.style}
      base={monster.hudTextStyle}
      onchange={(patch) =>
        patchBuffPanel(panel.id, { style: { ...panel.style, ...patch } })}
      rowPanel="monsterBuff"
      schemePanel="monsterBuff"
      fields={TEXT_ROW_FIELDS}
      iconToggle
      showTrack
    />
  {/key}
  <ConfirmDialog
    bind:open={confirmDelete}
    title={t("customPanel.deleteTitle", {
      name: deleting ? panelName(deleting.panel) : "",
    })}
    description={t("monsterBuffPanel.delete", {
      count: deleting?.panel.entries.length ?? 0,
    })}
    confirmText={t("common.delete")}
    cancelText={t("common.cancel")}
    onconfirm={() => {
      const target = deleting;
      if (!target || monster.mirroredProfileId !== target.profileId) return;
      updateMonsterMonitor((state) => ({
        monsterBuffPanels: removeMonsterBuffPanel(
          state.monsterBuffPanels,
          target.panel.id,
        ),
      }));
      selectedId = DEFAULT_MONSTER_BUFF_PANEL;
    }}
  />
{/if}

<BuffSettingsDialog bind:buffId={settingsBuffId} page={monsterBuffSettings} />
