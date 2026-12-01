/* eslint-disable svelte/prefer-svelte-reactivity -- the Sets/Maps here are
   per-call lookup tables, never kept as state. */
/**
 * @file State and edits of the monster-monitor page, shared by its tabs.
 * Created once per page mount.
 */
import type { MonsterBuffSourceScope } from "$lib/bindings";
import {
  getBuffCategoryDefinitions,
  getBuffCategoryLabel,
  getAvailableBuffDefinitions,
  lookupBuffMeta,
  lookupDefaultBuffName,
  resolveBuffDisplayName,
  searchBuffsByName,
  type BuffCategoryKey,
  type BuffDefinition,
  type BuffNameInfo,
} from "$lib/config/buff-name-table";
import { ensureBuffIconOverrides, resolveBuffIconSrc } from "$lib/buff-icons";
import { buffIconDirUrlPrefix } from "$lib/buff-icon-dir.svelte";
import {
  searchDbmEntries,
  lookupDbmDefaultName,
  type DbmSearchItem,
} from "$lib/config/dbm-table";
import { fantasyOptions, searchFantasyOptions } from "$lib/fantasy-icons";
import { t } from "$lib/i18n/index.svelte";
import {
  SETTINGS,
  createDefaultBuffAlertRule,
  createDefaultMonsterOverlayVisibility,
  ensureBuffAlerts,
  ensureBuffVoiceConfigs,
  ensureDbmAliases,
  ensureTeammatePanelStyle,
  getGlobalBuffAliases,
  type CustomPanelStyle,
  type EntityDurationEntry,
  type MonsterRosterOptions,
  type RosterPanelStyle,
  type RosterSkillEntry,
  type MonsterSkillWatchEntry,
  type TeammateBuffColumnKey,
  type TeammateBuffColumnStyle,
  type TeammatePanelStyle,
  type BuffAlertRule,
  type MonsterOverlayVisibility,
} from "$lib/settings-store";
import {
  orderedTeammateColumns,
  patchTeammateColumns,
  syncTeammateColumnOrder,
  withTeammateBuffColumnStyle,
  type TeammateColumnRef,
} from "$lib/teammate-buff-columns";
import { updateMonsterMonitor } from "$lib/monster-monitor-profile.svelte.js";
import {
  normalizeCustomPanelStyle,
  normalizeRosterPanelStyle,
} from "$lib/skill-monitor-normalize";
import { resolveMonsterBuffSourceScope as resolveScopeIn } from "$lib/voice/association";
import {
  createEntryFromEntityDurationPreset,
  getEntityDurationPresets,
  type EntityDurationPreset,
} from "$lib/config/entity-duration-presets";
import {
  createEntityDurationEntry,
  ensureEntityDurationEntries,
  moveEntityDurationEntry,
  patchEntityDurationEntry,
  type EntityDurationEntryInput,
  type EntityDurationEntryPatch,
} from "$lib/entity-duration-entries";
import {
  addMonsterSkillEntry,
  ensureMonsterSkillEntries,
  moveMonsterSkillEntry,
  patchMonsterSkillEntry,
  removeMonsterSkillEntry,
  type MonsterSkillEntryPatch,
} from "$lib/monster-skill-entries";
import { getLocale } from "$lib/i18n/index.svelte";
import { ensureRosterSkillEntries } from "$lib/roster-skill-entries";
import {
  ensureRosterBlockedMonsterIds,
  normalizeMonsterRosterOptions,
} from "$lib/monster-roster-settings";

export function createMonsterMonitorEditor() {
  type SearchTarget = "global" | "self";
  type TeammateColumnItem = TeammateColumnRef & { label: string };

  const availableBuffDefinitions = getAvailableBuffDefinitions();
  const availableBuffMap = new Map<number, BuffDefinition>(
    availableBuffDefinitions.map((buff) => [buff.baseId, buff]),
  );
  const buffCategoryDefinitions = getBuffCategoryDefinitions();

  SETTINGS.monsterMonitor.state.autoHideInDailyScenes ??= false;

  let searchKeyword = $state("");
  let teammateSearchKeyword = $state("");
  let fantasySearchKeyword = $state("");
  let prioritySearchKeyword = $state("");
  let alertSearchKeyword = $state("");
  let voiceBuffSearch = $state("");
  let voiceBuffSectionExpanded = $state(false);
  let voiceEditingBuffId = $state<number | null>(null);
  let dbmSearchKeyword = $state("");
  let dbmVoiceExpandedIds = $state<string[]>([]);

  function toggleDbmVoiceExpanded(id: string) {
    dbmVoiceExpandedIds = dbmVoiceExpandedIds.includes(id)
      ? dbmVoiceExpandedIds.filter((existing) => existing !== id)
      : [...dbmVoiceExpandedIds, id];
  }

  let searchTarget = $state<SearchTarget>("self");

  const monsterMonitor = $derived(SETTINGS.monsterMonitor.state);
  const resolveMonsterBuffSourceScope = (buffId: number) =>
    resolveScopeIn(monsterMonitor, buffId);
  const buffAliases = $derived.by(() => getGlobalBuffAliases());
  const buffIconOverrides = $derived.by(() =>
    ensureBuffIconOverrides(SETTINGS.skillMonitor.state.buffIconOverrides),
  );
  const dbmAliases = $derived.by(() =>
    ensureDbmAliases(monsterMonitor.dbmAliases),
  );
  const dbmSearchResults = $derived.by(() =>
    dbmSearchKeyword.trim().length > 0
      ? searchDbmEntries(dbmSearchKeyword).filter(
          (item) => !dbmAliases[String(item.id)],
        )
      : ([] as DbmSearchItem[]),
  );
  const monsterPanelStyle = $derived.by(() =>
    normalizeCustomPanelStyle(monsterMonitor.panelStyle),
  );
  const hatePanelStyle = $derived.by(() =>
    normalizeCustomPanelStyle(
      monsterMonitor.hatePanelStyle ?? monsterMonitor.panelStyle,
    ),
  );
  const stunPanelStyle = $derived.by(() =>
    normalizeCustomPanelStyle(
      monsterMonitor.stunPanelStyle ?? monsterMonitor.panelStyle,
    ),
  );
  const hpPanelStyle = $derived.by(() =>
    normalizeCustomPanelStyle(
      monsterMonitor.hpPanelStyle ?? monsterMonitor.panelStyle,
    ),
  );
  const fantasyPanelStyle = $derived.by(() =>
    normalizeCustomPanelStyle(
      monsterMonitor.fantasyPanelStyle ?? monsterMonitor.panelStyle,
    ),
  );
  const rosterOptions = $derived(
    normalizeMonsterRosterOptions(monsterMonitor.roster),
  );
  const rosterPanelStyle = $derived.by(() =>
    normalizeRosterPanelStyle(
      monsterMonitor.rosterPanelStyle ?? monsterMonitor.hpPanelStyle,
    ),
  );
  const rosterBlockedIds = $derived(
    ensureRosterBlockedMonsterIds(monsterMonitor.rosterBlockedMonsterIds),
  );
  const bossDbmPanelStyle = $derived.by(() =>
    normalizeCustomPanelStyle(
      monsterMonitor.bossDbmPanelStyle ?? monsterMonitor.panelStyle,
    ),
  );
  const entityDurationPanelStyle = $derived.by(() =>
    normalizeCustomPanelStyle(
      monsterMonitor.entityDurationPanelStyle ?? monsterMonitor.panelStyle,
    ),
  );
  const entityDurationEntries = $derived.by(() =>
    ensureEntityDurationEntries(monsterMonitor.entityDurationEntries),
  );
  const entityDurationPresets = $derived.by(() =>
    getEntityDurationPresets(getLocale()),
  );
  const monsterSkillPanelStyle = $derived.by(() =>
    normalizeCustomPanelStyle(
      monsterMonitor.monsterSkillPanelStyle ?? monsterMonitor.panelStyle,
    ),
  );
  const monsterSkillEntries = $derived.by(() =>
    ensureMonsterSkillEntries(monsterMonitor.monsterSkillEntries),
  );
  const teammatePanelStyle = $derived.by(() =>
    ensureTeammatePanelStyle(
      monsterMonitor.teammatePanelStyle ?? monsterMonitor.panelStyle,
    ),
  );
  const overlayVisibility = $derived.by(
    (): MonsterOverlayVisibility => ({
      ...createDefaultMonsterOverlayVisibility(),
      ...monsterMonitor.overlayVisibility,
    }),
  );

  const globalBuffIds = $derived(monsterMonitor.monitoredBuffIds);
  const selfAppliedBuffIds = $derived(monsterMonitor.selfAppliedBuffIds);
  const teammateBuffIds = $derived(monsterMonitor.teammateBuffIds);
  const teammateBuffCategories = $derived(
    monsterMonitor.teammateBuffCategories ?? [],
  );
  const fantasyWhitelistSkillIds = $derived(
    monsterMonitor.fantasyWhitelistSkillIds ?? [],
  );
  const buffPriorityIds = $derived(monsterMonitor.buffPriorityIds ?? []);
  const buffAlerts = $derived.by(() =>
    ensureBuffAlerts(monsterMonitor.buffAlerts),
  );
  const monsterBuffVoiceConfigs = $derived.by(() =>
    ensureBuffVoiceConfigs(monsterMonitor.monsterBuffVoiceConfigs),
  );
  const monsterConfiguredBuffIds = $derived.by(() =>
    Array.from(new Set([...globalBuffIds, ...selfAppliedBuffIds])),
  );
  const allDisplayNameBuffIds = $derived.by(() =>
    Array.from(
      new Set([...globalBuffIds, ...selfAppliedBuffIds, ...teammateBuffIds]),
    ),
  );
  const teammateColumnItems = $derived.by(() =>
    orderedTeammateColumns(monsterMonitor).map(
      (column): TeammateColumnItem => ({
        ...column,
        label:
          column.kind === "buff"
            ? buffName(column.buffId)
            : getBuffCategoryLabel(column.categoryKey),
      }),
    ),
  );
  const teammateColumnStyles = $derived(
    monsterMonitor.teammateBuffColumnStyles,
  );
  const teammatePanelColors = $derived({
    progressColor: teammatePanelStyle.progressColor,
    valueColor: teammatePanelStyle.valueColor,
  });
  const configuredAlertBuffIds = $derived.by(() =>
    Object.keys(buffAlerts)
      .map((baseId) => Number(baseId))
      .filter(
        (baseId) =>
          Number.isFinite(baseId) && monsterConfiguredBuffIds.includes(baseId),
      )
      .sort((a, b) => a - b),
  );
  const searchResults = $derived.by(() =>
    searchKeyword.trim().length > 0
      ? searchBuffsByName(searchKeyword, buffAliases)
      : ([] as BuffNameInfo[]),
  );
  const teammateSearchResults = $derived.by(() =>
    teammateSearchKeyword.trim().length > 0
      ? searchBuffsByName(teammateSearchKeyword, buffAliases)
      : ([] as BuffNameInfo[]),
  );
  const fantasyChoices = $derived(
    fantasyOptions(monsterMonitor.fantasyAliases),
  );
  const selectedFantasyOptions = $derived.by(() =>
    fantasyChoices.filter((item) =>
      fantasyWhitelistSkillIds.includes(item.skillId),
    ),
  );
  const fantasySearchResults = $derived(
    searchFantasyOptions(fantasyChoices, fantasySearchKeyword, (skillId) =>
      fantasyWhitelistSkillIds.includes(skillId),
    ),
  );
  const prioritySearchResults = $derived.by(() => {
    if (prioritySearchKeyword.trim().length === 0) return [];

    const matching = searchBuffsByName(prioritySearchKeyword, buffAliases);
    const combinedSet = new Set(monsterConfiguredBuffIds);
    const prioritySet = new Set(buffPriorityIds);

    return matching.filter(
      (item) => combinedSet.has(item.baseId) && !prioritySet.has(item.baseId),
    );
  });
  const alertSearchResults = $derived.by(() => {
    if (alertSearchKeyword.trim().length === 0) return [];

    const matching = searchBuffsByName(alertSearchKeyword, buffAliases);

    return matching.filter(
      (item) =>
        monsterConfiguredBuffIds.includes(item.baseId) &&
        !configuredAlertBuffIds.includes(item.baseId),
    );
  });
  const configuredVoiceBuffIds = $derived.by(() =>
    Object.keys(monsterBuffVoiceConfigs)
      .map((baseId) => Number(baseId))
      .filter(
        (baseId) =>
          Number.isInteger(baseId) &&
          resolveMonsterBuffSourceScope(baseId) !== null,
      )
      .sort((a, b) => a - b),
  );
  const voiceBuffSearchResults = $derived.by(() => {
    if (voiceBuffSearch.trim().length === 0) return [];
    const seen = new Set<number>();
    const configured = new Set(configuredVoiceBuffIds);
    return searchBuffsByName(voiceBuffSearch, buffAliases).filter((item) => {
      if (seen.has(item.baseId) || configured.has(item.baseId)) return false;
      if (!resolveMonsterBuffSourceScope(item.baseId)) return false;
      seen.add(item.baseId);
      return true;
    });
  });

  function removeAlertIfUnmonitored(
    state: typeof SETTINGS.monsterMonitor.state,
    buffId: number,
    monitoredBuffIds: number[],
    selfAppliedBuffIds: number[],
  ) {
    const stillMonitored =
      monitoredBuffIds.includes(buffId) || selfAppliedBuffIds.includes(buffId);
    if (stillMonitored) return ensureBuffAlerts(state.buffAlerts);
    const nextAlerts = { ...ensureBuffAlerts(state.buffAlerts) };
    delete nextAlerts[String(buffId)];
    return nextAlerts;
  }

  // Voice bindings of buffs a change leaves unmonitored are dropped by
  // `updateMonsterMonitor` itself (`pruneMonsterVoice`).
  function setSelfAppliedMonitorAll(enabled: boolean) {
    updateMonsterMonitor(() => ({ selfAppliedMonitorAll: enabled }));
    if (
      !enabled &&
      voiceEditingBuffId !== null &&
      !resolveMonsterBuffSourceScope(voiceEditingBuffId)
    ) {
      voiceEditingBuffId = null;
    }
  }

  function removeMonsterBuffVoiceBinding(buffId: number) {
    updateMonsterMonitor((state) => {
      const next = {
        ...ensureBuffVoiceConfigs(state.monsterBuffVoiceConfigs),
      };
      delete next[String(buffId)];
      return { ...state, monsterBuffVoiceConfigs: next };
    });
    if (voiceEditingBuffId === buffId) voiceEditingBuffId = null;
  }

  function monsterBuffVoiceScopeLabel(
    sourceScope: MonsterBuffSourceScope,
  ): string {
    return sourceScope === "localPlayerSource"
      ? t("monsterMonitor.buffVoice.scope.localPlayerSource")
      : t("monsterMonitor.buffVoice.scope.anySource");
  }

  function toggleSelectedBuff(buffId: number) {
    updateMonsterMonitor((state) => {
      const nextGlobal = state.monitoredBuffIds.filter((id) => id !== buffId);
      const nextSelf = state.selfAppliedBuffIds.filter((id) => id !== buffId);
      const targetIds = searchTarget === "global" ? nextGlobal : nextSelf;
      const existsInTarget =
        searchTarget === "global"
          ? state.monitoredBuffIds.includes(buffId)
          : state.selfAppliedBuffIds.includes(buffId);
      const nextTargetIds = existsInTarget ? targetIds : [...targetIds, buffId];

      const monitoredBuffIds =
        searchTarget === "global" ? nextTargetIds : nextGlobal;
      const selfAppliedBuffIds =
        searchTarget === "self" ? nextTargetIds : nextSelf;

      const stillMonitored =
        monitoredBuffIds.includes(buffId) ||
        selfAppliedBuffIds.includes(buffId);
      const buffPriorityIds =
        !stillMonitored && state.buffPriorityIds
          ? state.buffPriorityIds.filter((id) => id !== buffId)
          : state.buffPriorityIds;
      const buffAlerts = removeAlertIfUnmonitored(
        state,
        buffId,
        monitoredBuffIds,
        selfAppliedBuffIds,
      );

      return {
        ...state,
        monitoredBuffIds,
        selfAppliedBuffIds,
        buffPriorityIds,
        buffAlerts,
      };
    });
    if (
      voiceEditingBuffId === buffId &&
      !resolveMonsterBuffSourceScope(buffId)
    ) {
      voiceEditingBuffId = null;
    }
  }

  function removeBuff(target: SearchTarget, buffId: number) {
    updateMonsterMonitor((state) => {
      const nextMonitored =
        target === "global"
          ? state.monitoredBuffIds.filter((id) => id !== buffId)
          : state.monitoredBuffIds;
      const nextSelfApplied =
        target === "self"
          ? state.selfAppliedBuffIds.filter((id) => id !== buffId)
          : state.selfAppliedBuffIds;

      const stillMonitored =
        nextMonitored.includes(buffId) || nextSelfApplied.includes(buffId);
      const nextPriorityIds =
        !stillMonitored && state.buffPriorityIds
          ? state.buffPriorityIds.filter((id) => id !== buffId)
          : state.buffPriorityIds;
      const buffAlerts = removeAlertIfUnmonitored(
        state,
        buffId,
        nextMonitored,
        nextSelfApplied,
      );

      return {
        ...state,
        monitoredBuffIds: nextMonitored,
        selfAppliedBuffIds: nextSelfApplied,
        buffPriorityIds: nextPriorityIds,
        buffAlerts,
      };
    });
    if (
      voiceEditingBuffId === buffId &&
      !resolveMonsterBuffSourceScope(buffId)
    ) {
      voiceEditingBuffId = null;
    }
  }

  function toggleTeammateBuff(buffId: number) {
    updateMonsterMonitor((state) => {
      const current = state.teammateBuffIds;
      return patchTeammateColumns(state, {
        teammateBuffIds: current.includes(buffId)
          ? current.filter((id) => id !== buffId)
          : [...current, buffId],
      });
    });
  }

  function toggleTeammateBuffCategory(categoryKey: BuffCategoryKey) {
    updateMonsterMonitor((state) => {
      const current = state.teammateBuffCategories ?? [];
      return patchTeammateColumns(state, {
        teammateBuffCategories: current.includes(categoryKey)
          ? current.filter((key) => key !== categoryKey)
          : [...current, categoryKey],
      });
    });
  }

  function removeTeammateBuff(buffId: number) {
    updateMonsterMonitor((state) =>
      patchTeammateColumns(state, {
        teammateBuffIds: state.teammateBuffIds.filter((id) => id !== buffId),
      }),
    );
  }

  function removeTeammateBuffCategory(categoryKey: BuffCategoryKey) {
    updateMonsterMonitor((state) =>
      patchTeammateColumns(state, {
        teammateBuffCategories: (state.teammateBuffCategories ?? []).filter(
          (key) => key !== categoryKey,
        ),
      }),
    );
  }

  /** `null` resets the column to the panel colors. */
  function updateTeammateColumnStyle(
    key: TeammateBuffColumnKey,
    patch: TeammateBuffColumnStyle | null,
  ) {
    updateMonsterMonitor((state) => ({
      teammateBuffColumnStyles: withTeammateBuffColumnStyle(
        state.teammateBuffColumnStyles,
        key,
        patch,
      ),
    }));
  }

  function addFantasy(skillId: number) {
    updateMonsterMonitor((state) => {
      const current = state.fantasyWhitelistSkillIds ?? [];
      if (current.includes(skillId)) return state;
      return {
        ...state,
        fantasyWhitelistSkillIds: [...current, skillId].sort((a, b) => a - b),
      };
    });
  }

  function removeFantasy(skillId: number) {
    updateMonsterMonitor((state) => {
      const fantasyAliases = { ...(state.fantasyAliases ?? {}) };
      delete fantasyAliases[String(skillId)];
      return {
        ...state,
        fantasyWhitelistSkillIds: (state.fantasyWhitelistSkillIds ?? []).filter(
          (id) => id !== skillId,
        ),
        fantasyAliases,
      };
    });
  }

  function setFantasyAlias(skillId: number, alias: string) {
    updateMonsterMonitor((state) => {
      const fantasyAliases = { ...(state.fantasyAliases ?? {}) };
      const trimmed = alias.trim();
      if (trimmed) {
        fantasyAliases[String(skillId)] = trimmed;
      } else {
        delete fantasyAliases[String(skillId)];
      }
      return { ...state, fantasyAliases };
    });
  }

  function defaultDbmEntryName(id: number): string {
    return lookupDbmDefaultName(id) ?? `#${id}`;
  }

  /** The DBM list is the alias map, so an empty name never removes an entry. */
  function renameDbmEntry(id: number, alias: string) {
    const trimmed = alias.trim();
    if (!trimmed) return;
    updateMonsterMonitor((state) => ({
      dbmAliases: { ...(state.dbmAliases ?? {}), [String(id)]: trimmed },
    }));
  }

  /** Commits an edited name; one left empty falls back to the default one. */
  function commitDbmEntryName(id: number, input: HTMLInputElement) {
    if (!input.value.trim()) input.value = defaultDbmEntryName(id);
    renameDbmEntry(id, input.value);
  }

  /** Removes a DBM entry; its voice binding goes in the same write. */
  function removeDbmEntry(id: number) {
    updateMonsterMonitor((state) => {
      const dbmAliases = { ...(state.dbmAliases ?? {}) };
      delete dbmAliases[String(id)];
      return { dbmAliases };
    });
    dbmVoiceExpandedIds = dbmVoiceExpandedIds.filter(
      (existing) => existing !== String(id),
    );
  }

  function addDbmEntry(id: number) {
    renameDbmEntry(id, defaultDbmEntryName(id));
  }

  function setAlias(buffId: number, alias: string) {
    const nextGlobalAliases = { ...SETTINGS.skillMonitor.state.buffAliases };
    const trimmed = alias.trim();
    if (trimmed) {
      nextGlobalAliases[String(buffId)] = trimmed;
    } else {
      delete nextGlobalAliases[String(buffId)];
    }
    SETTINGS.skillMonitor.state.buffAliases = nextGlobalAliases;

    updateMonsterMonitor((state) => {
      const nextAliases = { ...state.buffAliases };
      delete nextAliases[String(buffId)];
      return {
        ...state,
        buffAliases: nextAliases,
      };
    });
  }

  function updatePanelStyle<K extends keyof typeof monsterMonitor.panelStyle>(
    key: K,
    value: (typeof monsterMonitor.panelStyle)[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      panelStyle: {
        ...state.panelStyle,
        [key]: value,
      },
    }));
  }

  function updateHatePanelStyle<K extends keyof typeof hatePanelStyle>(
    key: K,
    value: (typeof hatePanelStyle)[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      hatePanelStyle: {
        ...(state.hatePanelStyle ?? state.panelStyle),
        [key]: value,
      },
    }));
  }

  function updateStunPanelStyle<K extends keyof typeof stunPanelStyle>(
    key: K,
    value: (typeof stunPanelStyle)[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      stunPanelStyle: {
        ...(state.stunPanelStyle ?? state.panelStyle),
        [key]: value,
      },
    }));
  }

  function updateHpPanelStyle<K extends keyof typeof hpPanelStyle>(
    key: K,
    value: (typeof hpPanelStyle)[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      hpPanelStyle: {
        ...(state.hpPanelStyle ?? state.panelStyle),
        [key]: value,
      },
    }));
  }

  function updateFantasyPanelStyle<K extends keyof CustomPanelStyle>(
    key: K,
    value: CustomPanelStyle[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      fantasyPanelStyle: {
        ...(state.fantasyPanelStyle ?? state.panelStyle),
        [key]: value,
      },
    }));
  }

  function updateEntityDurationPanelStyle<K extends keyof CustomPanelStyle>(
    key: K,
    value: CustomPanelStyle[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      entityDurationPanelStyle: {
        ...(state.entityDurationPanelStyle ?? state.panelStyle),
        [key]: value,
      },
    }));
  }

  function setEntityDurationEntries(
    next: readonly Partial<EntityDurationEntry>[],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      entityDurationEntries: ensureEntityDurationEntries(next),
    }));
  }

  function addEntityDurationPreset(preset: EntityDurationPreset) {
    if (entityDurationEntries.some((e) => e.monsterId === preset.monsterId)) {
      return;
    }
    setEntityDurationEntries([
      ...entityDurationEntries,
      createEntryFromEntityDurationPreset(preset),
    ]);
  }

  function addEntityDurationEntry(input: EntityDurationEntryInput) {
    if (entityDurationEntries.some((e) => e.monsterId === input.monsterId)) {
      return;
    }
    setEntityDurationEntries([
      ...entityDurationEntries,
      createEntityDurationEntry(input),
    ]);
  }

  function updateEntityDurationEntry(
    id: string,
    patch: EntityDurationEntryPatch,
  ) {
    setEntityDurationEntries(
      entityDurationEntries.map((entry) =>
        entry.id === id ? patchEntityDurationEntry(entry, patch) : entry,
      ),
    );
  }

  function moveEntityDurationEntryById(id: string, direction: "up" | "down") {
    setEntityDurationEntries(
      moveEntityDurationEntry(entityDurationEntries, id, direction),
    );
  }

  function removeEntityDurationEntry(id: string) {
    setEntityDurationEntries(
      entityDurationEntries.filter((entry) => entry.id !== id),
    );
  }

  function setMonsterSkillEntries(next: readonly MonsterSkillWatchEntry[]) {
    updateMonsterMonitor((state) => ({
      ...state,
      monsterSkillEntries: ensureMonsterSkillEntries(next),
    }));
  }

  function addMonsterSkill(skillId: number) {
    setMonsterSkillEntries(addMonsterSkillEntry(monsterSkillEntries, skillId));
  }

  function updateMonsterSkill(skillId: number, patch: MonsterSkillEntryPatch) {
    setMonsterSkillEntries(
      patchMonsterSkillEntry(monsterSkillEntries, skillId, patch),
    );
  }

  function moveMonsterSkill(skillId: number, direction: "up" | "down") {
    setMonsterSkillEntries(
      moveMonsterSkillEntry(monsterSkillEntries, skillId, direction),
    );
  }

  function removeMonsterSkill(skillId: number) {
    setMonsterSkillEntries(
      removeMonsterSkillEntry(monsterSkillEntries, skillId),
    );
  }

  function updateRosterOptions(patch: Partial<MonsterRosterOptions>) {
    updateMonsterMonitor((state) => ({
      roster: normalizeMonsterRosterOptions({
        ...normalizeMonsterRosterOptions(state.roster),
        ...patch,
      }),
    }));
  }

  function updateRosterPanelStyle<K extends keyof RosterPanelStyle>(
    key: K,
    value: RosterPanelStyle[K],
  ) {
    updateMonsterMonitor((state) => ({
      rosterPanelStyle: normalizeRosterPanelStyle({
        ...normalizeRosterPanelStyle(
          state.rosterPanelStyle ?? state.hpPanelStyle,
        ),
        [key]: value,
      }),
    }));
  }

  const rosterSkillEntries = $derived(
    ensureRosterSkillEntries(monsterMonitor.rosterSkillEntries),
  );

  function updateRosterSkillEntries(
    update: (entries: RosterSkillEntry[]) => RosterSkillEntry[],
  ) {
    updateMonsterMonitor((state) => ({
      rosterSkillEntries: update(
        ensureRosterSkillEntries(state.rosterSkillEntries),
      ),
    }));
  }

  // The block list is global (outside the profile mirror), so it survives
  // profile switches and is never exported with a loadout.
  function updateRosterBlockedIds(update: (ids: number[]) => number[]) {
    updateMonsterMonitor((state) => ({
      rosterBlockedMonsterIds: update(
        ensureRosterBlockedMonsterIds(state.rosterBlockedMonsterIds),
      ),
    }));
  }

  function updateMonsterSkillPanelStyle<K extends keyof CustomPanelStyle>(
    key: K,
    value: CustomPanelStyle[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      monsterSkillPanelStyle: {
        ...(state.monsterSkillPanelStyle ?? state.panelStyle),
        [key]: value,
      },
    }));
  }

  function updateBossDbmPanelStyle<K extends keyof CustomPanelStyle>(
    key: K,
    value: CustomPanelStyle[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      bossDbmPanelStyle: {
        ...(state.bossDbmPanelStyle ?? state.panelStyle),
        [key]: value,
      },
    }));
  }

  function updateTeammatePanelStyle<K extends keyof TeammatePanelStyle>(
    key: K,
    value: TeammatePanelStyle[K],
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      teammatePanelStyle: ensureTeammatePanelStyle({
        ...(state.teammatePanelStyle ?? state.panelStyle),
        [key]: value,
      }),
    }));
  }

  function moveTeammateColumn(
    key: TeammateBuffColumnKey,
    direction: "up" | "down",
  ) {
    updateMonsterMonitor((state) => {
      const order = syncTeammateColumnOrder(state);
      const idx = order.indexOf(key);
      if (idx === -1) return state;
      const target = direction === "up" ? idx - 1 : idx + 1;
      if (target < 0 || target >= order.length) return state;
      const next = [...order];
      next[idx] = order[target]!;
      next[target] = key;
      return { ...state, teammateBuffColumnOrder: next };
    });
  }

  function setOverlayVisibility(
    key: keyof MonsterOverlayVisibility,
    shown: boolean,
  ) {
    updateMonsterMonitor((state) => ({
      ...state,
      overlayVisibility: {
        ...createDefaultMonsterOverlayVisibility(),
        ...state.overlayVisibility,
        [key]: shown,
      },
    }));
  }

  function isSelectedInCurrentTarget(buffId: number) {
    return searchTarget === "global"
      ? globalBuffIds.includes(buffId)
      : selfAppliedBuffIds.includes(buffId);
  }

  function isSelectedTeammateBuff(buffId: number) {
    return teammateBuffIds.includes(buffId);
  }

  function isSelectedTeammateBuffCategory(categoryKey: BuffCategoryKey) {
    return teammateBuffCategories.includes(categoryKey);
  }

  function searchStatusLabel(buffId: number): string | null {
    if (searchTarget === "global") {
      if (globalBuffIds.includes(buffId))
        return t("monsterMonitor.buffSearch.status.addedGlobal");
      if (selfAppliedBuffIds.includes(buffId))
        return t("monsterMonitor.buffSearch.status.currentSelf");
      return null;
    }
    if (selfAppliedBuffIds.includes(buffId))
      return t("monsterMonitor.buffSearch.status.addedSelf");
    if (globalBuffIds.includes(buffId))
      return t("monsterMonitor.buffSearch.status.currentGlobal");
    return null;
  }

  function teammateSearchStatusLabel(buffId: number): string | null {
    if (teammateBuffIds.includes(buffId))
      return t("monsterMonitor.buffSearch.status.addedTeammate");
    return null;
  }

  function buffName(buffId: number) {
    return resolveBuffDisplayName(buffId, buffAliases);
  }

  /** Icon src for pickers/previews: player override > game sprite > null. */
  function buffIconSrc(buffId: number): string | null {
    return resolveBuffIconSrc(
      buffId,
      lookupBuffMeta(buffId)?.spriteFile,
      buffIconOverrides,
      buffIconDirUrlPrefix(),
    );
  }

  function defaultBuffName(buffId: number) {
    return (
      lookupDefaultBuffName(buffId) ??
      t("monsterMonitor.buffFallback", { id: buffId })
    );
  }

  function toggleMonsterBuffPriority(buffId: number) {
    updateMonsterMonitor((state) => {
      const current = state.buffPriorityIds ?? [];
      const exists = current.includes(buffId);
      return {
        ...state,
        buffPriorityIds: exists
          ? current.filter((id) => id !== buffId)
          : [...current, buffId],
      };
    });
  }

  function upsertMonsterBuffAlert(
    buffId: number,
    patch: Partial<BuffAlertRule>,
  ) {
    updateMonsterMonitor((state) => {
      const current = ensureBuffAlerts(state.buffAlerts);
      const existing = current[String(buffId)] ?? createDefaultBuffAlertRule();
      return {
        ...state,
        buffAlerts: {
          ...current,
          [String(buffId)]: {
            ...existing,
            ...patch,
          },
        },
      };
    });
  }

  function removeMonsterBuffAlert(buffId: number) {
    updateMonsterMonitor((state) => {
      const next = { ...ensureBuffAlerts(state.buffAlerts) };
      delete next[String(buffId)];
      return {
        ...state,
        buffAlerts: next,
      };
    });
  }

  function moveMonsterBuffPriority(buffId: number, direction: "up" | "down") {
    updateMonsterMonitor((state) => {
      const current = state.buffPriorityIds ?? [];
      const idx = current.indexOf(buffId);
      if (idx === -1) return state;

      const next = [...current];
      if (direction === "up" && idx > 0) {
        next[idx] = next[idx - 1]!;
        next[idx - 1] = buffId;
      } else if (direction === "down" && idx < next.length - 1) {
        next[idx] = next[idx + 1]!;
        next[idx + 1] = buffId;
      }
      return { ...state, buffPriorityIds: next };
    });
  }

  return {
    get availableBuffDefinitions() {
      return availableBuffDefinitions;
    },
    get availableBuffMap() {
      return availableBuffMap;
    },
    get buffCategoryDefinitions() {
      return buffCategoryDefinitions;
    },
    get searchKeyword() {
      return searchKeyword;
    },
    set searchKeyword(value) {
      searchKeyword = value;
    },
    get teammateSearchKeyword() {
      return teammateSearchKeyword;
    },
    set teammateSearchKeyword(value) {
      teammateSearchKeyword = value;
    },
    get fantasySearchKeyword() {
      return fantasySearchKeyword;
    },
    set fantasySearchKeyword(value) {
      fantasySearchKeyword = value;
    },
    get prioritySearchKeyword() {
      return prioritySearchKeyword;
    },
    set prioritySearchKeyword(value) {
      prioritySearchKeyword = value;
    },
    get alertSearchKeyword() {
      return alertSearchKeyword;
    },
    set alertSearchKeyword(value) {
      alertSearchKeyword = value;
    },
    get voiceBuffSearch() {
      return voiceBuffSearch;
    },
    set voiceBuffSearch(value) {
      voiceBuffSearch = value;
    },
    get voiceBuffSectionExpanded() {
      return voiceBuffSectionExpanded;
    },
    set voiceBuffSectionExpanded(value) {
      voiceBuffSectionExpanded = value;
    },
    get voiceEditingBuffId() {
      return voiceEditingBuffId;
    },
    set voiceEditingBuffId(value) {
      voiceEditingBuffId = value;
    },
    get dbmSearchKeyword() {
      return dbmSearchKeyword;
    },
    set dbmSearchKeyword(value) {
      dbmSearchKeyword = value;
    },
    get dbmVoiceExpandedIds() {
      return dbmVoiceExpandedIds;
    },
    set dbmVoiceExpandedIds(value) {
      dbmVoiceExpandedIds = value;
    },
    get searchTarget() {
      return searchTarget;
    },
    set searchTarget(value) {
      searchTarget = value;
    },
    get monsterMonitor() {
      return monsterMonitor;
    },
    get resolveMonsterBuffSourceScope() {
      return resolveMonsterBuffSourceScope;
    },
    get buffAliases() {
      return buffAliases;
    },
    get buffIconOverrides() {
      return buffIconOverrides;
    },
    get dbmAliases() {
      return dbmAliases;
    },
    get dbmSearchResults() {
      return dbmSearchResults;
    },
    get monsterPanelStyle() {
      return monsterPanelStyle;
    },
    get hatePanelStyle() {
      return hatePanelStyle;
    },
    get stunPanelStyle() {
      return stunPanelStyle;
    },
    get hpPanelStyle() {
      return hpPanelStyle;
    },
    get fantasyPanelStyle() {
      return fantasyPanelStyle;
    },
    get rosterOptions() {
      return rosterOptions;
    },
    get rosterPanelStyle() {
      return rosterPanelStyle;
    },
    get rosterBlockedIds() {
      return rosterBlockedIds;
    },
    get bossDbmPanelStyle() {
      return bossDbmPanelStyle;
    },
    get entityDurationPanelStyle() {
      return entityDurationPanelStyle;
    },
    get entityDurationEntries() {
      return entityDurationEntries;
    },
    get entityDurationPresets() {
      return entityDurationPresets;
    },
    get monsterSkillPanelStyle() {
      return monsterSkillPanelStyle;
    },
    get monsterSkillEntries() {
      return monsterSkillEntries;
    },
    get teammatePanelStyle() {
      return teammatePanelStyle;
    },
    get overlayVisibility() {
      return overlayVisibility;
    },
    get globalBuffIds() {
      return globalBuffIds;
    },
    get selfAppliedBuffIds() {
      return selfAppliedBuffIds;
    },
    get teammateBuffIds() {
      return teammateBuffIds;
    },
    get teammateBuffCategories() {
      return teammateBuffCategories;
    },
    get fantasyWhitelistSkillIds() {
      return fantasyWhitelistSkillIds;
    },
    get buffPriorityIds() {
      return buffPriorityIds;
    },
    get buffAlerts() {
      return buffAlerts;
    },
    get monsterBuffVoiceConfigs() {
      return monsterBuffVoiceConfigs;
    },
    get monsterConfiguredBuffIds() {
      return monsterConfiguredBuffIds;
    },
    get allDisplayNameBuffIds() {
      return allDisplayNameBuffIds;
    },
    get teammateColumnItems() {
      return teammateColumnItems;
    },
    get teammateColumnStyles() {
      return teammateColumnStyles;
    },
    get teammatePanelColors() {
      return teammatePanelColors;
    },
    get configuredAlertBuffIds() {
      return configuredAlertBuffIds;
    },
    get searchResults() {
      return searchResults;
    },
    get teammateSearchResults() {
      return teammateSearchResults;
    },
    get fantasyChoices() {
      return fantasyChoices;
    },
    get selectedFantasyOptions() {
      return selectedFantasyOptions;
    },
    get fantasySearchResults() {
      return fantasySearchResults;
    },
    get prioritySearchResults() {
      return prioritySearchResults;
    },
    get alertSearchResults() {
      return alertSearchResults;
    },
    get configuredVoiceBuffIds() {
      return configuredVoiceBuffIds;
    },
    get voiceBuffSearchResults() {
      return voiceBuffSearchResults;
    },
    get rosterSkillEntries() {
      return rosterSkillEntries;
    },
    toggleDbmVoiceExpanded,
    removeAlertIfUnmonitored,
    setSelfAppliedMonitorAll,
    removeMonsterBuffVoiceBinding,
    monsterBuffVoiceScopeLabel,
    toggleSelectedBuff,
    removeBuff,
    toggleTeammateBuff,
    toggleTeammateBuffCategory,
    removeTeammateBuff,
    removeTeammateBuffCategory,
    updateTeammateColumnStyle,
    addFantasy,
    removeFantasy,
    setFantasyAlias,
    defaultDbmEntryName,
    renameDbmEntry,
    commitDbmEntryName,
    removeDbmEntry,
    addDbmEntry,
    setAlias,
    updatePanelStyle,
    updateHatePanelStyle,
    updateStunPanelStyle,
    updateHpPanelStyle,
    updateFantasyPanelStyle,
    updateEntityDurationPanelStyle,
    setEntityDurationEntries,
    addEntityDurationPreset,
    addEntityDurationEntry,
    updateEntityDurationEntry,
    moveEntityDurationEntryById,
    removeEntityDurationEntry,
    setMonsterSkillEntries,
    addMonsterSkill,
    updateMonsterSkill,
    moveMonsterSkill,
    removeMonsterSkill,
    updateRosterOptions,
    updateRosterPanelStyle,
    updateRosterSkillEntries,
    updateRosterBlockedIds,
    updateMonsterSkillPanelStyle,
    updateBossDbmPanelStyle,
    updateTeammatePanelStyle,
    moveTeammateColumn,
    setOverlayVisibility,
    isSelectedInCurrentTarget,
    isSelectedTeammateBuff,
    isSelectedTeammateBuffCategory,
    searchStatusLabel,
    teammateSearchStatusLabel,
    buffName,
    buffIconSrc,
    defaultBuffName,
    toggleMonsterBuffPriority,
    upsertMonsterBuffAlert,
    removeMonsterBuffAlert,
    moveMonsterBuffPriority,
  };
}

export type MonsterMonitorEditor = ReturnType<
  typeof createMonsterMonitorEditor
>;
