<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
  import {
    SETTINGS,
    TEAMMATE_CD_DISPLAY_MODES,
    TEAMMATE_CD_SLOT_KINDS,
    TEAMMATE_CD_SLOT_LIMITS,
    TEAMMATE_CD_SLOT_SIDES,
    TEAMMATE_DETAIL_SCALE,
    ensureOverlayTextStyle,
    ensureTeammateCdPanelStyle,
    isTeammateDeadRowPlacement,
    normalizeTeammateCdDutySkills,
    normalizeTeammateCdSkills,
    teammateInspectionKey,
    type TeammateCdFiveSlots,
    type TeammateCdPanelStyle,
    type TeammateCdSkillMap,
    type TeammateCdSlotLayout,
    type TeammateCdTwentySlots,
  } from "$lib/settings-store";
  import SkillIcon from "$lib/components/skill-icon.svelte";
  import {
    getClassConfigs,
    getDutySkills,
    getSkillsByClass,
    skillBgColour,
    type DutySkillGroup,
    type SkillDefinition,
  } from "$lib/skill-mappings";
  import OverlayTextStyleFields from "$lib/components/hud/overlay-text-style-fields.svelte";
  import ColorField from "$lib/components/ColorField.svelte";
  import HudSchemeChips from "$lib/components/HudSchemeChips.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import RangeField from "$lib/components/monitor/RangeField.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import { moveItem } from "$lib/list-ops";

  const classConfigs = $derived(getClassConfigs());
  const selection = $derived(
    normalizeTeammateCdSkills(SETTINGS.monsterMonitor.state.teammateCdSkills),
  );
  const panelStyle = $derived(
    ensureTeammateCdPanelStyle(
      SETTINGS.monsterMonitor.state.teammateCdPanelStyle,
    ),
  );

  let selectedClassKey = $state("");
  const activeClassKey = $derived(
    selectedClassKey || classConfigs[0]?.classKey || "",
  );
  const classSkills = $derived(getSkillsByClass(activeClassKey));
  const selectedIds = $derived(selection[activeClassKey] ?? []);
  const classSkillById = $derived(
    new Map(classSkills.map((skill) => [skill.skillId, skill])),
  );

  // Duty skills are picked once for every class; each teammate shows the
  // ones their class learns (teammates that do not share: the ones learned).
  const DUTY_GROUPS: readonly DutySkillGroup[] = [
    "attack",
    "survival",
    "support",
    "encyclopedia",
  ];
  const dutySkills = $derived(getDutySkills());
  const dutySkillById = $derived(
    new Map(dutySkills.map((skill) => [skill.skillId, skill])),
  );
  const dutyIds = $derived(
    normalizeTeammateCdDutySkills(
      SETTINGS.monsterMonitor.state.teammateCdDutySkills,
    ),
  );

  function writeDuty(ids: number[]) {
    updateMonsterMonitor(() => ({ teammateCdDutySkills: ids }));
  }

  function toggled(ids: readonly number[], skillId: number): number[] {
    return ids.includes(skillId)
      ? ids.filter((id) => id !== skillId)
      : [...ids, skillId];
  }

  function writeSelection(classKey: string, ids: number[]) {
    updateMonsterMonitor((state) => {
      const next: TeammateCdSkillMap = normalizeTeammateCdSkills(
        state.teammateCdSkills,
      );
      if (ids.length > 0) {
        next[classKey] = ids;
      } else {
        delete next[classKey];
      }
      return { teammateCdSkills: next };
    });
  }

  function toggleClassSkill(skillId: number) {
    writeSelection(activeClassKey, toggled(selectedIds, skillId));
  }

  function moveClassSkill(skillId: number, to: number) {
    writeSelection(activeClassKey, moveItem(selectedIds, skillId, to));
  }

  function toggleDuty(skillId: number) {
    writeDuty(toggled(dutyIds, skillId));
  }

  function moveDuty(skillId: number, to: number) {
    writeDuty(moveItem(dutyIds, skillId, to));
  }

  function updateStyle<K extends keyof TeammateCdPanelStyle>(
    key: K,
    value: TeammateCdPanelStyle[K],
  ) {
    updateMonsterMonitor((state) => ({
      teammateCdPanelStyle: ensureTeammateCdPanelStyle({
        ...state.teammateCdPanelStyle,
        [key]: value,
      }),
    }));
  }

  const selectClass =
    "border-border/60 bg-background/60 text-foreground focus:border-primary rounded-md border px-2 py-1.5 text-sm outline-none";

  const rangeFields = [
    { key: "iconSize", min: 20, max: 72 },
    { key: "iconGap", min: 0, max: 24 },
    { key: "rowGap", min: 0, max: 24 },
    { key: "nameColumnWidth", min: 0, max: 240 },
    { key: "fontSize", min: 10, max: 28 },
  ] as const;

  const slotLayout = $derived(panelStyle.slots);
  const slotIconFields = ["iconSize", "iconGap"] as const;
  const editKind = $derived(slotLayout.previewKind);

  function updateSlots(
    patch: (slots: TeammateCdSlotLayout) => TeammateCdSlotLayout,
  ) {
    updateMonsterMonitor((state) => {
      const style = ensureTeammateCdPanelStyle(state.teammateCdPanelStyle);
      return {
        teammateCdPanelStyle: ensureTeammateCdPanelStyle({
          ...style,
          slots: patch(style.slots),
        }),
      };
    });
  }

  const columns = [
    { kind: "five", side: "side", gap: "firstIconGap" },
    { kind: "twenty", side: "leftSide", gap: "leftFirstIconGap" },
    { kind: "twenty", side: "rightSide", gap: "rightFirstIconGap" },
  ] as const;
  const activeColumns = $derived(
    columns.filter((column) => column.kind === editKind),
  );
  const [minFirstGap, maxFirstGap] = TEAMMATE_CD_SLOT_LIMITS.firstIconGap;

  type Column = (typeof columns)[number];
  type GridFields = TeammateCdFiveSlots & TeammateCdTwentySlots;

  function updateColumn<K extends Column["side"] | Column["gap"]>(
    kind: Column["kind"],
    key: K,
    value: GridFields[K],
  ) {
    updateSlots((slots) => ({
      ...slots,
      [kind]: { ...slots[kind], [key]: value },
    }));
  }
</script>

{#snippet skillGrid(
  skills: readonly SkillDefinition[],
  selected: readonly number[],
  onToggle: (skillId: number) => void,
)}
  <div class="grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2">
    {#each skills as skill (skill.skillId)}
      {@const isSelected = selected.includes(skill.skillId)}
      <button
        type="button"
        class="flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[11px] transition-colors {isSelected
          ? 'border-primary bg-primary/15 text-foreground'
          : 'border-border/60 bg-muted/20 text-muted-foreground hover:bg-muted/40'}"
        title={skill.name}
        onclick={() => onToggle(skill.skillId)}
      >
        <div
          class="size-10 overflow-hidden rounded"
          class:opacity-50={!isSelected}
        >
          <SkillIcon
            imagePath={skill.imagePath}
            alt={skill.name}
            colour={skillBgColour(skill.skillId)}
          />
        </div>
        <span class="w-full truncate text-center">{skill.name}</span>
      </button>
    {/each}
  </div>
{/snippet}

{#snippet orderList(
  ids: readonly number[],
  skillOf: (skillId: number) => SkillDefinition | undefined,
  onMove: (skillId: number, to: number) => void,
  onRemove: (skillId: number) => void,
)}
  <div class="flex flex-wrap gap-2">
    {#each ids as skillId, index (skillId)}
      {@const skill = skillOf(skillId)}
      <div
        class="border-border/60 bg-muted/20 flex items-center gap-1 rounded-lg border p-1"
      >
        {#if skill}
          <div class="size-8 overflow-hidden rounded" title={skill.name}>
            <SkillIcon
              imagePath={skill.imagePath}
              alt={skill.name}
              colour={skillBgColour(skill.skillId)}
            />
          </div>
        {:else}
          <span class="text-muted-foreground px-1 text-xs">#{skillId}</span>
        {/if}
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground px-1 text-xs disabled:opacity-30"
          disabled={index === 0}
          title={t("monsterMonitor.teammateCd.moveUp")}
          onclick={() => onMove(skillId, index - 1)}>←</button
        >
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground px-1 text-xs disabled:opacity-30"
          disabled={index === ids.length - 1}
          title={t("monsterMonitor.teammateCd.moveDown")}
          onclick={() => onMove(skillId, index + 1)}>→</button
        >
        <button
          type="button"
          class="text-muted-foreground hover:text-destructive px-1 text-xs"
          title={t("monsterMonitor.teammateCd.remove")}
          onclick={() => onRemove(skillId)}>×</button
        >
      </div>
    {/each}
  </div>
{/snippet}

<SettingsCard
  title={t("monsterMonitor.teammateCd.title")}
  description={t("monsterMonitor.teammateCd.description")}
>
  <SettingsSwitch
    label={t("monsterMonitor.teammateCd.showFantasies")}
    description={t("monsterMonitor.teammateCd.showFantasiesDescription")}
    checked={SETTINGS.monsterMonitor.state.teammateCdShowFantasies === true}
    onCheckedChange={(checked) =>
      updateMonsterMonitor(() => ({ teammateCdShowFantasies: checked }))}
  />

  <div class="space-y-3">
    <div class="space-y-1">
      <div class="text-foreground text-sm font-medium">
        {t("monsterMonitor.teammateCd.duty.title")}
      </div>
      <p class="text-muted-foreground text-xs">
        {t("monsterMonitor.teammateCd.duty.hint")}
      </p>
    </div>
    {#each DUTY_GROUPS as group (group)}
      <div class="space-y-1.5">
        <div class="text-muted-foreground text-xs font-medium">
          {t(`skillMonitor.skillCd.duty.${group}`)}
        </div>
        {@render skillGrid(
          dutySkills.filter((skill) => skill.group === group),
          dutyIds,
          toggleDuty,
        )}
      </div>
    {/each}
    <div class="text-foreground text-sm font-medium">
      {t("monsterMonitor.teammateCd.selectedOrder", { count: dutyIds.length })}
    </div>
    {#if dutyIds.length === 0}
      <p class="text-muted-foreground text-xs">
        {t("monsterMonitor.teammateCd.duty.empty")}
      </p>
    {:else}
      {@render orderList(
        dutyIds,
        (skillId) => dutySkillById.get(skillId),
        moveDuty,
        toggleDuty,
      )}
    {/if}
  </div>

  <div class="space-y-1">
    <div class="text-foreground text-sm font-medium">
      {t("monsterMonitor.teammateCd.classSkills")}
    </div>
    <p class="text-muted-foreground text-xs">
      {t("monsterMonitor.teammateCd.classSkills.hint")}
    </p>
  </div>

  <div class="flex flex-wrap gap-2">
    {#each classConfigs as config (config.classKey)}
      {@const count = selection[config.classKey]?.length ?? 0}
      <button
        type="button"
        class="rounded-lg border px-3 py-2 text-sm font-medium transition-colors {activeClassKey ===
        config.classKey
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
        onclick={() => (selectedClassKey = config.classKey)}
      >
        {config.className}{count > 0 ? ` (${count})` : ""}
      </button>
    {/each}
  </div>

  <div class="space-y-2">
    <div class="text-foreground text-sm font-medium">
      {t("monsterMonitor.teammateCd.pickSkills")}
    </div>
    {@render skillGrid(classSkills, selectedIds, toggleClassSkill)}
  </div>

  <div class="space-y-2">
    <div class="text-foreground text-sm font-medium">
      {t("monsterMonitor.teammateCd.selectedOrder", {
        count: selectedIds.length,
      })}
    </div>
    {#if selectedIds.length === 0}
      <p class="text-muted-foreground text-xs">
        {t("monsterMonitor.teammateCd.emptyClass")}
      </p>
    {:else}
      {@render orderList(
        selectedIds,
        (skillId) => classSkillById.get(skillId),
        moveClassSkill,
        toggleClassSkill,
      )}
    {/if}
  </div>
</SettingsCard>

<SettingsCard title={t("monsterMonitor.teammateCd.displayTitle")}>
  <div class="flex flex-wrap gap-2">
    {#each TEAMMATE_CD_DISPLAY_MODES as mode (mode)}
      <button
        type="button"
        class="rounded-lg border px-3 py-2 text-sm font-medium transition-colors {panelStyle.displayMode ===
        mode
          ? 'bg-primary text-primary-foreground border-primary'
          : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
        onclick={() => updateStyle("displayMode", mode)}
      >
        {t(`monsterMonitor.teammateCd.mode.${mode}`)}
      </button>
    {/each}
  </div>
  <p class="text-muted-foreground text-xs">
    {t(`monsterMonitor.teammateCd.mode.${panelStyle.displayMode}.hint`)}
  </p>

  {#if panelStyle.displayMode === "slots"}
    {@const inspectionKey = teammateInspectionKey()}
    <p class="text-muted-foreground text-xs">
      {t("monsterMonitor.teammateCd.slots.autoHint")}
    </p>

    <a
      href="/main/app-settings?tab=shortcuts#inspectTeammate"
      class="flex items-center gap-3 rounded-md px-3 py-2.5 hover:bg-popover/50"
    >
      <div class="flex-1">
        <div class="text-sm font-medium">
          {t("settings.shortcuts.inspectTeammate")}
        </div>
        <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {inspectionKey
            ? t("monsterMonitor.teammateCd.slots.inspectHint")
            : t("monsterMonitor.teammateCd.slots.inspectUnbound")}
        </p>
      </div>
      <span class="shrink-0 rounded-md border px-3 py-1 text-sm uppercase">
        {inspectionKey || t("settings.shortcuts.unbound")}
      </span>
    </a>

    <SettingsSwitch
      label={t("monsterMonitor.teammateCd.slots.showSpec")}
      description={t("monsterMonitor.teammateCd.slots.showSpecDescription")}
      checked={slotLayout.showSpec}
      onCheckedChange={(checked) =>
        updateSlots((slots) => ({ ...slots, showSpec: checked }))}
    />
  {/if}
</SettingsCard>

<SettingsCard
  title={t("monsterMonitor.teammateCd.styleTitle")}
  collapsible
  open={false}
>
  {#if panelStyle.displayMode === "slots"}
    <RangeField
      label={t("monsterMonitor.teammateCd.style.detailScale")}
      value={slotLayout.detailScalePercent}
      {...TEAMMATE_DETAIL_SCALE}
      unit="%"
      onchange={(detailScalePercent) =>
        updateSlots((slots) => ({ ...slots, detailScalePercent }))}
    />

    <div class="flex flex-wrap items-center gap-2">
      <span class="text-foreground text-sm font-medium">
        {t("monsterMonitor.teammateCd.slots.editKind")}
      </span>
      {#each TEAMMATE_CD_SLOT_KINDS as kind (kind)}
        <button
          type="button"
          class="rounded-lg border px-3 py-1.5 text-sm transition-colors {editKind ===
          kind
            ? 'bg-primary text-primary-foreground border-primary'
            : 'bg-muted/30 text-foreground border-border/60 hover:bg-muted/50'}"
          onclick={() =>
            updateSlots((slots) => ({ ...slots, previewKind: kind }))}
        >
          {t(`monsterOverlay.teammateCd.slotKind.${kind}`)}
        </button>
      {/each}
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      {#each activeColumns as column (column.side)}
        <div class="grid content-start gap-3">
          <label class="flex flex-col gap-1.5 text-xs">
            <span class="text-muted-foreground">
              {t(`monsterMonitor.teammateCd.slots.${column.side}`)}
            </span>
            <select
              class={selectClass}
              value={column.kind === "five"
                ? slotLayout.five[column.side]
                : slotLayout.twenty[column.side]}
              onchange={(event) => {
                const value = event.currentTarget.value;
                const side = TEAMMATE_CD_SLOT_SIDES.find(
                  (side) => side === value,
                );
                if (side) updateColumn(column.kind, column.side, side);
              }}
            >
              {#each TEAMMATE_CD_SLOT_SIDES as side (side)}
                <option value={side}>
                  {t(`monsterMonitor.teammateCd.slots.side.${side}`)}
                </option>
              {/each}
            </select>
          </label>
          <RangeField
            label={t(`monsterMonitor.teammateCd.slots.${column.gap}`)}
            value={column.kind === "five"
              ? slotLayout.five[column.gap]
              : slotLayout.twenty[column.gap]}
            min={minFirstGap}
            max={maxFirstGap}
            onchange={(value) => updateColumn(column.kind, column.gap, value)}
          />
        </div>
      {/each}
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      {#each slotIconFields as key (key)}
        {@const [min, max] = TEAMMATE_CD_SLOT_LIMITS[key]}
        <RangeField
          label={t(`monsterMonitor.teammateCd.style.${key}`)}
          value={slotLayout[key]}
          {min}
          {max}
          onchange={(value) =>
            updateSlots((slots) => ({ ...slots, [key]: value }))}
        />
      {/each}
    </div>
  {:else}
    <div class="grid gap-4 lg:grid-cols-3">
      {#each rangeFields as field (field.key)}
        <RangeField
          label={t(`monsterMonitor.teammateCd.style.${field.key}`)}
          value={panelStyle[field.key]}
          min={field.min}
          max={field.max}
          onchange={(value) => updateStyle(field.key, value)}
        />
      {/each}

      <label class="flex flex-col gap-1.5 text-xs">
        <span class="text-muted-foreground">
          {t("monsterMonitor.style.deadRowPlacement")}
        </span>
        <select
          class={selectClass}
          value={panelStyle.deadRowPlacement}
          onchange={(event) => {
            const placement = (event.currentTarget as HTMLSelectElement).value;
            if (isTeammateDeadRowPlacement(placement)) {
              updateStyle("deadRowPlacement", placement);
            }
          }}
        >
          <option value="last"
            >{t("monsterMonitor.style.deadRowPlacement.last")}</option
          >
          <option value="first"
            >{t("monsterMonitor.style.deadRowPlacement.first")}</option
          >
          <option value="keep"
            >{t("monsterMonitor.style.deadRowPlacement.keep")}</option
          >
        </select>
      </label>

      <label
        class="text-foreground flex cursor-pointer items-center gap-2 self-end text-xs"
      >
        <input
          type="checkbox"
          class="accent-primary"
          checked={panelStyle.showClassIcon}
          onchange={(event) =>
            updateStyle(
              "showClassIcon",
              (event.currentTarget as HTMLInputElement).checked,
            )}
        />
        {t("monsterMonitor.teammateCd.style.showClassIcon")}
      </label>
    </div>

    <div class="space-y-2">
      <HudSchemeChips
        panel="teammateCd"
        style={panelStyle}
        onapply={(patch) => {
          if (patch.nameColor) updateStyle("nameColor", patch.nameColor);
        }}
      />
      <div class="grid gap-x-4 gap-y-0.5 md:grid-cols-2">
        <ColorField
          label={t("monsterMonitor.style.nameColor")}
          value={panelStyle.nameColor}
          onchange={(hex) => updateStyle("nameColor", hex)}
        />
        <ColorField
          label={t("monsterMonitor.style.deadNameColor")}
          value={panelStyle.deadNameColor}
          onchange={(hex) => updateStyle("deadNameColor", hex)}
        />
      </div>
    </div>

    <OverlayTextStyleFields
      textShadowEnabled={panelStyle.textShadowEnabled}
      backgroundEnabled={panelStyle.backgroundEnabled}
      backgroundOpacity={panelStyle.backgroundOpacity}
      onTextShadowEnabled={(value) => updateStyle("textShadowEnabled", value)}
      onBackgroundEnabled={(value) => updateStyle("backgroundEnabled", value)}
      onBackgroundOpacity={(value) => updateStyle("backgroundOpacity", value)}
      followBase={panelStyle.followBase}
      onFollowBase={(value) => updateStyle("followBase", value)}
      base={ensureOverlayTextStyle(SETTINGS.monsterMonitor.state.hudTextStyle)}
    />
  {/if}
</SettingsCard>
