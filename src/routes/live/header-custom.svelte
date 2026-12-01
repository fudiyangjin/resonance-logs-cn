<script lang="ts">
  /**
   * @file Fully customizable header component for the live meter.
   * Renders header elements based on user settings.
   */
  import {
    getCurrentWebviewWindow,
    WebviewWindow,
  } from "@tauri-apps/api/webviewWindow";

  import PauseIcon from "virtual:icons/lucide/pause";
  import PlayIcon from "virtual:icons/lucide/play";
  import MinusIcon from "virtual:icons/lucide/minus";
  import SettingsIcon from "virtual:icons/lucide/settings";
  import RefreshCwIcon from "virtual:icons/lucide/refresh-cw";
  import CrosshairIcon from "virtual:icons/lucide/crosshair";
  import HistoryIcon from "virtual:icons/lucide/history";

  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import {
    resetEncounter,
    startTrainingDummy,
    stopTrainingDummy,
    togglePauseEncounter,
    type HeaderInfo,
    type TrainingDummyState,
  } from "$lib/api";
  import { tooltip } from "$lib/utils.svelte";
  import AbbreviatedNumber from "$lib/components/abbreviated-number.svelte";
  import { emitTo } from "@tauri-apps/api/event";
  import { SETTINGS } from "$lib/settings-store";
  import {
    normalizeHeaderLayout,
    resolveHeaderMetrics,
    type HeaderLayoutComponentId,
  } from "$lib/live-header-layout";
  import { ipcNumber, ipcRatio } from "$lib/ipc-decimal";
  import { isLiveHistoryPath, LIVE_HISTORY_PATH } from "$lib/live-history-query";
  import { liveView } from "$lib/stores/live-view-source.svelte";
  import { displayElapsedMs as computeDisplayElapsedMs } from "$lib/live-display-clock";
  import {
    liveDisplayNow,
    syncLiveDisplayClock,
  } from "$lib/live-display-clock.svelte";
  import { emitLivePullGate } from "$lib/live-pull-gate";
  import { resolveMonsterName, resolveSceneName } from "$lib/config/game-names";
  import { formatNumber, t } from "$lib/i18n/index.svelte";

  // Get header settings
  const h = $derived(SETTINGS.live.headerCustomization.state);
  // Fonts, buttons and tabs at the header's overall size.
  const m = $derived(resolveHeaderMetrics(h));

  const NAV_TABS = [
    { path: "/live/dps", labelKey: "live.tabs.dps" },
    { path: "/live/heal", labelKey: "live.tabs.heal" },
    { path: "/live/tanked", labelKey: "live.tabs.tanked" },
    { path: "/live/death", labelKey: "live.tabs.death" },
  ] as const;
  const visibleNavTabs = $derived(
    NAV_TABS.filter((tab) => tab.path !== "/live/death" || h.showDeathTab),
  );

  function isNavActive(path: string): boolean {
    const pathname = page.url.pathname;
    return pathname === path || pathname.startsWith(path + "/");
  }
  const abbreviationStyle = $derived(
    SETTINGS.live.general.state.abbreviationStyle,
  );

  // Header totals describe the whole encounter, not the DPS target filter.
  const liveData = $derived(liveView.encounterCombat);
  const displayClock = $derived(liveView.displayClock);
  const runtimeTrainingDummyState = $derived(liveView.training);
  // Training dummy / reset / pause act on the live runtime, so they are
  // hidden while a saved encounter is displayed.
  const showLiveControls = $derived(!liveView.isHistory);
  const isOnHistoryPicker = $derived(isLiveHistoryPath(page.url.pathname));
  const historyBosses = $derived(
    liveView.history?.summary.bosses.map((boss) => ({
      ...boss,
      displayName: resolveMonsterName(boss.monsterId) || `#${boss.monsterId}`,
    })) ?? null,
  );

  const emptyTrainingDummy: TrainingDummyState = {
    phase: "idle",
  };

  let trainingDummyBusy = $state(false);

  onMount(() => {
    try {
      appWindow = getCurrentWebviewWindow();
    } catch (error) {
      console.error("Failed to get current live webview window", error);
    }
  });

  function formatElapsed(msElapsed: number) {
    const totalSeconds = Math.floor(Number(msElapsed) / 1000);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  const emptyHeaderInfo: HeaderInfo = {
    totalDps: 0,
    totalDmg: 0,
    elapsedMs: 0,
    activeCombatTimeMs: 0,
    fightStartTimestampMs: 0,
    bosses: [],
    sceneId: null,
    dungeonDifficulty: null,
    trainingDummy: emptyTrainingDummy,
  };
  const trainingDummyState = $derived.by(
    () => runtimeTrainingDummyState ?? emptyTrainingDummy,
  );
  const isEncounterPaused = $derived(!!liveData?.isPaused);
  const headerInfo = $derived.by((): HeaderInfo => {
    const data = liveData;
    if (!data || ipcNumber(data.fightStartTimestampMs) <= 0) {
      return {
        ...emptyHeaderInfo,
        trainingDummy: trainingDummyState,
      };
    }

    return {
      totalDps: ipcRatio(data.totalDmg, data.damageElapsedMs, 1_000),
      totalDmg: ipcNumber(data.totalDmg),
      elapsedMs: ipcNumber(data.elapsedMs),
      activeCombatTimeMs: ipcNumber(data.activeCombatTimeMs),
      fightStartTimestampMs: ipcNumber(data.fightStartTimestampMs),
      bosses: data.bosses,
      sceneId: data.sceneId,
      dungeonDifficulty: data.dungeonDifficulty,
      trainingDummy: trainingDummyState,
    };
  });

  const displayHeaderInfo = $derived(headerInfo);
  const displayElapsedMs = $derived(
    computeDisplayElapsedMs(displayClock, liveDisplayNow()),
  );

  $effect(() => {
    const clock = displayClock;
    syncLiveDisplayClock(clock);
  });
  const displaySceneName = $derived(
    resolveSceneName(headerInfo.sceneId, headerInfo.dungeonDifficulty),
  );
  const displayBosses = $derived(
    headerInfo.bosses.map((boss) => ({
      ...boss,
      displayName: resolveMonsterName(boss.monsterId),
    })),
  );
  const isTrainingDummyActive = $derived(trainingDummyState.phase !== "idle");

  let appWindow = $state<ReturnType<typeof getCurrentWebviewWindow> | null>(
    null,
  );

  async function hideLiveWindow() {
    if (!appWindow) return;
    await emitLivePullGate(appWindow, false);
    await appWindow.hide();
  }

  async function openSettings() {
    const mainWindow = await WebviewWindow.getByLabel("main");
    if (mainWindow !== null) {
      await mainWindow?.unminimize();
      await mainWindow?.show();
      await mainWindow?.setFocus();
      await emitTo("main", "navigate", "/main/dps/settings");
    }
  }

  function handleResetEncounter() {
    void resetEncounter();
  }

  function toggleHistoryPicker() {
    void goto(isOnHistoryPicker ? liveView.returnPath : LIVE_HISTORY_PATH);
  }

  function formatTrainingDummyLabel(state: TrainingDummyState) {
    switch (state.phase) {
      case "armed":
        return t("live.header.trainingDummy.armed");
      case "running":
        return t("live.header.trainingDummy.running");
      case "finished":
        return t("live.header.trainingDummy.finished");
      default:
        return "";
    }
  }

  async function toggleTrainingDummyMode() {
    if (trainingDummyBusy) return;
    trainingDummyBusy = true;
    try {
      if (isTrainingDummyActive) {
        await stopTrainingDummy();
      } else {
        await startTrainingDummy();
      }
    } finally {
      trainingDummyBusy = false;
    }
  }

  // Check if we have any row 1 left content
  const hasRow1Left = $derived(
    h.showTimer || h.showSceneName || isTrainingDummyActive,
  );

  // Check if we have any row 1 right content (buttons)
  const hasRow1Right = $derived(
    (showLiveControls &&
      (h.showHeaderControl || h.showResetButton || h.showPauseButton)) ||
      h.showHistoryButton ||
      h.showSettingsButton ||
      h.showMinimizeButton,
  );

  // Check if we have any row 2 left content
  const hasRow2Left = $derived(
    h.showTotalDamage || h.showTotalDps || h.showBossHealth,
  );

  // Check if we have any row 2 content at all
  const hasRow2 = $derived(hasRow2Left || h.showNavigationTabs);

  // Check if we have any row 1 content at all
  const hasRow1 = $derived(hasRow1Left || hasRow1Right);

  const visibleLayoutComponents = $derived.by((): HeaderLayoutComponentId[] => {
    const components: HeaderLayoutComponentId[] = [];

    if (h.showTimer) components.push("timer");
    if (h.showSceneName && displaySceneName) components.push("sceneName");
    if (isTrainingDummyActive) components.push("trainingDummyStatus");
    if (h.showTotalDamage) components.push("totalDamage");
    if (h.showTotalDps) components.push("totalDps");
    if (h.showBossHealth) components.push("bossHealth");
    if (h.showNavigationTabs) components.push("navigationTabs");
    if (hasRow1Right) components.push("controlButtons");

    return components;
  });

  const normalizedHeaderLayout = $derived.by(() =>
    normalizeHeaderLayout(h.headerCustomLayout, visibleLayoutComponents),
  );
  const isCustomLayout = $derived(h.headerLayoutMode === "custom");
  const hasCustomHeader = $derived(normalizedHeaderLayout.rows.length > 0);
</script>

{#snippet timerItem()}
  <div class="flex shrink-0 items-center gap-2">
    {#if m.timerLabelFontSize > 0}
      <span
        class="text-muted-foreground leading-none font-medium tracking-wider uppercase"
        style="font-size: {m.timerLabelFontSize}px"
        >{t("live.header.timer")}</span
      >
    {/if}
    <span
      class="text-foreground leading-none font-bold tracking-tight tabular-nums"
      style="font-size: {m.timerFontSize}px"
      {@attach tooltip(() => t("live.header.tooltip.timeElapsed"))}
      >{formatElapsed(displayElapsedMs)}</span
    >
    {#if h.showActiveTimer}
      <span
        class="text-foreground leading-none font-bold tracking-tight tabular-nums"
        style="font-size: {m.activeTimerFontSize}px"
        {@attach tooltip(() => t("live.header.tooltip.activeCombatTime"))}
      >
        / {formatElapsed(displayHeaderInfo.activeCombatTimeMs)}
      </span>
    {/if}
  </div>
{/snippet}

{#snippet sceneNameItem()}
  <span
    class="text-muted-foreground shrink-0 leading-none font-medium"
    style="font-size: {m.sceneNameFontSize}px"
    {@attach tooltip(() => displaySceneName || "")}>{displaySceneName}</span
  >
{/snippet}

{#snippet trainingDummyStatusItem()}
  <div
    class="border-border/60 text-foreground inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1"
    {@attach tooltip(() => formatTrainingDummyLabel(trainingDummyState))}
  >
    <CrosshairIcon
      class="text-muted-foreground shrink-0"
      style="width: {m.sceneNameFontSize}px; height: {m.sceneNameFontSize}px"
    />
    <span
      class="leading-none font-medium"
      style="font-size: {m.sceneNameFontSize}px"
    >
      {formatTrainingDummyLabel(trainingDummyState)}
    </span>
  </div>
{/snippet}

{#snippet totalDamageItem()}
  <div class="flex shrink-0 items-center gap-2">
    <span
      class="text-muted-foreground font-bold tracking-wider uppercase"
      style="font-size: {m.totalDamageLabelFontSize}px"
      {@attach tooltip(() => t("live.header.tooltip.totalDamage"))}
      >{t("live.header.totalDamage")}</span
    >
    <span
      class="text-foreground font-bold"
      style="font-size: {m.totalDamageValueFontSize}px"
      {@attach tooltip(() => formatNumber(displayHeaderInfo.totalDmg))}
      ><AbbreviatedNumber
        num={Number(displayHeaderInfo.totalDmg)}
        {abbreviationStyle}
      /></span
    >
  </div>
{/snippet}

{#snippet totalDpsItem()}
  <div class="flex shrink-0 items-center gap-2">
    <span
      class="text-muted-foreground font-bold tracking-wider uppercase"
      style="font-size: {m.totalDpsLabelFontSize}px"
      {@attach tooltip(() => t("live.header.tooltip.totalDps"))}
      >{t("live.header.totalDps")}</span
    >
    <span
      class="text-foreground font-bold"
      style="font-size: {m.totalDpsValueFontSize}px"
      {@attach tooltip(() => formatNumber(displayHeaderInfo.totalDps))}
      ><AbbreviatedNumber
        num={displayHeaderInfo.totalDps}
        {abbreviationStyle}
      /></span
    >
  </div>
{/snippet}

{#snippet bossHealthItem()}
  <div class="flex shrink-0 items-center gap-2">
    <span
      class="text-muted-foreground font-bold tracking-wider uppercase"
      style="font-size: {m.bossHealthLabelFontSize}px"
      {@attach tooltip(() => t("live.header.tooltip.bossHealth"))}
      >{t("live.header.boss")}</span
    >
    {#if historyBosses && historyBosses.length > 0}
      <!-- History keeps no remaining HP, only whether each boss died. -->
      <div
        class="flex gap-1 overflow-hidden"
        class:flex-col={h.bossHealthLayout !== "horizontal"}
        class:flex-row={h.bossHealthLayout === "horizontal"}
        class:flex-nowrap={h.bossHealthLayout === "horizontal"}
      >
        {#each historyBosses as boss, index (`${boss.monsterId}:${index}`)}
          <div class="flex items-center gap-1 whitespace-nowrap">
            <span
              class="text-foreground truncate font-semibold tracking-tight"
              style="font-size: {m.bossHealthNameFontSize}px"
              {@attach tooltip(() => boss.displayName)}
              >{boss.displayName} -</span
            >
            <span
              class="text-foreground font-semibold tabular-nums"
              style="font-size: {m.bossHealthValueFontSize}px"
              >{boss.isDefeated
                ? t("live.history.bossDefeated")
                : t("live.history.bossAlive")}</span
            >
          </div>
        {/each}
      </div>
    {:else if !historyBosses && displayBosses.length > 0}
      <div
        class="flex gap-1 overflow-hidden"
        class:flex-col={h.bossHealthLayout !== "horizontal"}
        class:flex-row={h.bossHealthLayout === "horizontal"}
        class:flex-nowrap={h.bossHealthLayout === "horizontal"}
      >
        {#each displayBosses as boss (boss.entityUuid)}
          {@const hpPercent =
            boss.maxHp && boss.currentHp !== null
              ? Math.min(100, Math.max(0, (boss.currentHp / boss.maxHp) * 100))
              : 0}
          <div class="flex items-center gap-1 whitespace-nowrap">
            <span
              class="text-foreground truncate font-semibold tracking-tight"
              style="font-size: {m.bossHealthNameFontSize}px"
              {@attach tooltip(() => boss.displayName)}
              >{boss.displayName} -</span
            >
            <span
              class="text-foreground font-semibold tabular-nums"
              style="font-size: {m.bossHealthValueFontSize}px"
            >
              <AbbreviatedNumber
                num={boss.currentHp !== null ? boss.currentHp : 0}
                {abbreviationStyle}
              />
              {#if boss.maxHp}
                <span>
                  / <AbbreviatedNumber num={boss.maxHp} {abbreviationStyle} />
                </span>
                <span
                  class="text-destructive ml-1"
                  style="font-size: {m.bossHealthPercentFontSize}px"
                  >({formatNumber(hpPercent, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}%)</span
                >
              {/if}
            </span>
          </div>
        {/each}
      </div>
    {:else}
      <span
        class="font-medium text-neutral-500 italic"
        style="font-size: {m.bossHealthNameFontSize}px"
        >{t("live.empty.noBoss")}</span
      >
    {/if}
  </div>
{/snippet}

{#snippet controlButtonList()}
  {#if h.showHistoryButton}
    <button
      class="{isOnHistoryPicker || !showLiveControls
        ? 'bg-amber-500/15 text-amber-500'
        : 'text-muted-foreground'} hover:text-foreground hover:bg-popover/60 rounded-lg transition-all duration-200"
      style="padding: {m.controlButtonPadding}px"
      aria-pressed={isOnHistoryPicker}
      aria-label={t("live.header.tooltip.history")}
      onclick={toggleHistoryPicker}
      {@attach tooltip(() => t("live.header.tooltip.history"))}
    >
      <HistoryIcon
        style="width: {m.controlButtonSize}px; height: {m.controlButtonSize}px"
      />
    </button>
  {/if}

  {#if showLiveControls && h.showHeaderControl}
    <button
      class="{isTrainingDummyActive
        ? 'bg-muted text-foreground border-border shadow-sm'
        : 'text-muted-foreground border-transparent'} hover:text-foreground hover:bg-popover/60 rounded-lg border transition-all duration-200 disabled:opacity-60"
      style="padding: {m.controlButtonPadding}px"
      aria-pressed={isTrainingDummyActive}
      aria-label={isTrainingDummyActive
        ? t("live.header.trainingDummy.disable")
        : t("live.header.trainingDummy.enable")}
      disabled={trainingDummyBusy}
      onclick={toggleTrainingDummyMode}
      {@attach tooltip(() =>
        isTrainingDummyActive
          ? t("live.header.trainingDummy.disable")
          : t("live.header.trainingDummy.enable"),
      )}
    >
      <CrosshairIcon
        style="width: {m.controlButtonSize}px; height: {m.controlButtonSize}px"
      />
    </button>
  {/if}

  {#if showLiveControls && h.showResetButton}
    <button
      class="text-muted-foreground hover:text-foreground hover:bg-popover/60 rounded-lg transition-all duration-200"
      style="padding: {m.controlButtonPadding}px"
      onclick={handleResetEncounter}
      {@attach tooltip(() => t("live.header.tooltip.resetEncounter"))}
    >
      <RefreshCwIcon
        style="width: {m.controlButtonSize}px; height: {m.controlButtonSize}px"
      />
    </button>
  {/if}

  {#if showLiveControls && h.showPauseButton}
    <button
      class="{isEncounterPaused
        ? 'bg-[oklch(0.9_0.02_145)]/30 text-[oklch(0.65_0.1_145)]'
        : 'text-muted-foreground'} hover:text-foreground hover:bg-popover/60 rounded-lg transition-all duration-200"
      style="padding: {m.controlButtonPadding}px"
      onclick={() => void togglePauseEncounter()}
    >
      {#if isEncounterPaused}
        <PlayIcon
          {@attach tooltip(() => t("live.header.tooltip.resumeEncounter"))}
          style="width: {m.controlButtonSize}px; height: {m.controlButtonSize}px"
        />
      {:else}
        <PauseIcon
          {@attach tooltip(() => t("live.header.tooltip.pauseEncounter"))}
          style="width: {m.controlButtonSize}px; height: {m.controlButtonSize}px"
        />
      {/if}
    </button>
  {/if}

  {#if h.showSettingsButton}
    <button
      class="text-muted-foreground hover:text-foreground hover:bg-popover/60 rounded-lg transition-all duration-200"
      style="padding: {m.controlButtonPadding}px"
      onclick={() => openSettings()}
      {@attach tooltip(() => t("live.header.tooltip.settings"))}
    >
      <SettingsIcon
        style="width: {m.controlButtonSize}px; height: {m.controlButtonSize}px"
      />
    </button>
  {/if}

  {#if h.showMinimizeButton}
    <button
      class="text-muted-foreground hover:text-foreground hover:bg-popover/60 rounded-lg transition-all duration-200"
      style="padding: {m.controlButtonPadding}px"
      onclick={hideLiveWindow}
      {@attach tooltip(() => t("live.header.tooltip.minimize"))}
    >
      <MinusIcon
        style="width: {m.controlButtonSize}px; height: {m.controlButtonSize}px"
      />
    </button>
  {/if}
{/snippet}

{#snippet controlButtonsItem()}
  <div class="flex shrink-0 items-center gap-2">
    {@render controlButtonList()}
  </div>
{/snippet}

{#snippet navTabs(extraClass: string)}
  <nav
    class="border-border bg-popover/30 flex shrink-0 items-stretch overflow-hidden rounded-lg border {extraClass}"
  >
    {#each visibleNavTabs as tab (tab.path)}
      {@const active = isNavActive(tab.path)}
      <button
        class="border-border flex h-full items-center font-bold tracking-wider whitespace-nowrap uppercase transition-all duration-200 not-last:border-r {active
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:text-foreground hover:bg-popover/60'}"
        style="font-size: {m.navTabFontSize}px; padding: {m.navTabPaddingY}px {m.navTabPaddingX}px"
        aria-current={active ? "page" : undefined}
        onclick={() => goto(resolve(tab.path))}>{t(tab.labelKey)}</button
      >
    {/each}
  </nav>
{/snippet}

{#snippet navigationTabsItem()}
  {@render navTabs("")}
{/snippet}

{#snippet headerLayoutComponent(componentId: HeaderLayoutComponentId)}
  {#if componentId === "timer"}
    {@render timerItem()}
  {:else if componentId === "sceneName"}
    {@render sceneNameItem()}
  {:else if componentId === "trainingDummyStatus"}
    {@render trainingDummyStatusItem()}
  {:else if componentId === "totalDamage"}
    {@render totalDamageItem()}
  {:else if componentId === "totalDps"}
    {@render totalDpsItem()}
  {:else if componentId === "bossHealth"}
    {@render bossHealthItem()}
  {:else if componentId === "navigationTabs"}
    {@render navigationTabsItem()}
  {:else if componentId === "controlButtons"}
    {@render controlButtonsItem()}
  {/if}
{/snippet}

{#if isCustomLayout && hasCustomHeader}
  <header
    data-tauri-drag-region
    class="flex w-full flex-col text-sm"
    style="padding: {h.headerPadding}px; padding-bottom: {h.headerPadding +
      4}px; row-gap: {normalizedHeaderLayout.rowGap}px"
  >
    {#each normalizedHeaderLayout.rows as row (row.id + row.zones.start.join("|") + row.zones.end.join("|"))}
      <div
        data-tauri-drag-region
        class="grid w-full min-w-0 grid-cols-[1fr_auto] items-center overflow-hidden"
        style="column-gap: {normalizedHeaderLayout.itemGap}px"
      >
        <div
          class="flex min-w-0 flex-wrap items-center justify-start overflow-hidden"
          style="gap: {normalizedHeaderLayout.itemGap}px"
        >
          {#each row.zones.start as componentId (componentId)}
            {@render headerLayoutComponent(componentId)}
          {/each}
        </div>
        <div
          class="flex min-w-0 flex-wrap items-center justify-end overflow-hidden"
          style="gap: {normalizedHeaderLayout.itemGap}px"
        >
          {#each row.zones.end as componentId (componentId)}
            {@render headerLayoutComponent(componentId)}
          {/each}
        </div>
      </div>
    {/each}
  </header>
{:else if hasRow1 || hasRow2}
  <header
    data-tauri-drag-region
    class="grid w-full grid-cols-[1fr_auto] text-sm"
    class:grid-rows-1={!hasRow2}
    class:grid-rows-2={hasRow2}
    style="padding: {h.headerPadding}px; padding-bottom: {h.headerPadding +
      4}px"
  >
    <!-- Row 1, Col 1: Timer + Scene + Segment -->
    {#if hasRow1Left}
      <div
        class="col-start-1 row-start-1 flex min-w-0 items-center gap-4 overflow-hidden"
        data-tauri-drag-region
      >
        {#if h.showTimer}
          <div class="flex shrink-0 items-center gap-2">
            {#if m.timerLabelFontSize > 0}
              <span
                class="text-muted-foreground leading-none font-medium tracking-wider uppercase"
                style="font-size: {m.timerLabelFontSize}px"
                >{t("live.header.timer")}</span
              >
            {/if}
            <span
              class="text-foreground leading-none font-bold tracking-tight tabular-nums"
              style="font-size: {m.timerFontSize}px"
              {@attach tooltip(() => t("live.header.tooltip.timeElapsed"))}
              >{formatElapsed(displayElapsedMs)}</span
            >
            {#if h.showActiveTimer}
              <span
                class="text-foreground leading-none font-bold tracking-tight tabular-nums"
                style="font-size: {m.activeTimerFontSize}px"
                {@attach tooltip(() =>
                  t("live.header.tooltip.activeCombatTime"),
                )}
              >
                / {formatElapsed(displayHeaderInfo.activeCombatTimeMs)}
              </span>
            {/if}
          </div>
        {/if}

        {#if h.showSceneName && displaySceneName}
          <span
            class="text-muted-foreground shrink-0 leading-none font-medium"
            style="font-size: {m.sceneNameFontSize}px"
            {@attach tooltip(() => displaySceneName || "")}
            >{displaySceneName}</span
          >
        {/if}

        {#if isTrainingDummyActive}
          <div
            class="border-border/60 text-foreground inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1"
            {@attach tooltip(() =>
              formatTrainingDummyLabel(trainingDummyState),
            )}
          >
            <CrosshairIcon
              class="text-muted-foreground shrink-0"
              style="width: {m.sceneNameFontSize}px; height: {m.sceneNameFontSize}px"
            />
            <span
              class="leading-none font-medium"
              style="font-size: {m.sceneNameFontSize}px"
            >
              {formatTrainingDummyLabel(trainingDummyState)}
            </span>
          </div>
        {/if}
      </div>
    {/if}

    <!-- Row 1, Col 2: Control Buttons -->
    {#if hasRow1Right}
      <div
        class="col-start-2 row-start-1 flex shrink-0 items-center gap-2 justify-self-end"
      >
        {@render controlButtonList()}
      </div>
    {/if}

    <!-- Row 2, Col 1: Stats summary + Boss Health -->
    {#if hasRow2Left}
      <div
        class="col-start-1 row-start-2 flex min-w-0 items-center gap-5 overflow-hidden"
      >
        <div class="flex items-center gap-5 overflow-hidden">
          {#if h.showTotalDamage}
            <div class="flex shrink-0 items-center gap-2">
              <span
                class="text-muted-foreground font-bold tracking-wider uppercase"
                style="font-size: {m.totalDamageLabelFontSize}px"
                {@attach tooltip(() => t("live.header.tooltip.totalDamage"))}
                >{t("live.header.totalDamage")}</span
              >
              <span
                class="text-foreground font-bold"
                style="font-size: {m.totalDamageValueFontSize}px"
                {@attach tooltip(() =>
                  formatNumber(displayHeaderInfo.totalDmg),
                )}
                ><AbbreviatedNumber
                  num={Number(displayHeaderInfo.totalDmg)}
                  {abbreviationStyle}
                /></span
              >
            </div>
          {/if}

          {#if h.showTotalDps}
            <div class="flex shrink-0 items-center gap-2">
              <span
                class="text-muted-foreground font-bold tracking-wider uppercase"
                style="font-size: {m.totalDpsLabelFontSize}px"
                {@attach tooltip(() => t("live.header.tooltip.totalDps"))}
                >{t("live.header.totalDps")}</span
              >
              <span
                class="text-foreground font-bold"
                style="font-size: {m.totalDpsValueFontSize}px"
                {@attach tooltip(() =>
                  formatNumber(displayHeaderInfo.totalDps),
                )}
                ><AbbreviatedNumber
                  num={displayHeaderInfo.totalDps}
                  {abbreviationStyle}
                /></span
              >
            </div>
          {/if}
        </div>

        {#if h.showBossHealth}
          {@render bossHealthItem()}
        {/if}
      </div>
    {/if}

    <!-- Row 2, Col 2: DPS/HEAL/TANKED Tabs -->
    {#if h.showNavigationTabs}
      {@render navTabs("col-start-2 row-start-2 justify-self-end")}
    {/if}
  </header>
{/if}
