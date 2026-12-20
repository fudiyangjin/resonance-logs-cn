import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { devicePixelRatio } from "svelte/reactivity/window";
import { getAvailableBuffDefinitions } from "$lib/config/buff-name-table";
import {
  HUD_DISPLAY_CHANGED_EVENT,
  HUD_OVERLAY_LABEL,
  HUD_READY_EVENT,
  HUD_RESET_MONITOR_EVENT,
  HUD_STATE_SYNC_EVENT,
  type HudStateSyncEvent,
} from "$lib/hud-overlay";
import { listenLivePullGate } from "$lib/live-pull-gate";
import {
  hudOverlaySession,
  type HudInterests,
} from "$lib/stores/live-window-sessions.svelte";
import {
  clearHudProjectionDeadline,
  setHudProjectionDeadline,
  setOverlayClockActive,
} from "$lib/hud-temporal.svelte.js";
import {
  ensureBuffGroups,
  ensureCustomPanelGroups,
  ensureIndividualMonitorAllGroup,
  ensureOverlayPositions,
  ensureOverlaySizes,
  ensureOverlayVisibility,
  ensureTextBuffPanelStyle,
} from "../game-overlay/overlay-utils";
import {
  activeProfile,
  updateActiveProfile,
} from "../game-overlay/overlay-profile.svelte.js";
import { overlayRuntime } from "../game-overlay/overlay-runtime.svelte.js";
import {
  GAME_PROJECTION_DEADLINE_SOURCE,
  nextOverlayProjectionDeadline,
} from "../game-overlay/overlay-display.svelte.js";
import {
  clearMonsterProjectionDeadlines,
  resetMonsterTeammateDisplayStabilizer,
  syncMonsterProjectionDeadlines,
  updateMonsterDisplay,
} from "../monster-overlay/monster-display.svelte.js";
import { monsterRuntime } from "../monster-overlay/monster-runtime.svelte.js";
import { resetMonsterRosterDisplay } from "../monster-overlay/monster-roster-display.svelte.js";
import {
  clearMinimapLayerState,
  handleHudMinimapFrame,
} from "../minimap-overlay/minimap-frame";
import {
  clearSkillDamageDeadline,
  skillDamageFeed,
  syncSkillDamageDeadline,
} from "../damage-overlay/damage-feed.svelte.js";
import { minimapRuntime } from "../minimap-overlay/minimap-runtime.svelte.js";
import {
  applyHudEditingState,
  attachHudWindow,
  detachHudWindow,
  hasVisibleHudDomain,
  hudRuntime,
  isHudEditing,
  isHudLayerShown,
} from "./hud-runtime.svelte.js";
import { HudWindow } from "./hud-window";
import { hudBuild } from "./hud-build.svelte";
import { hudEditor } from "./edit/hud-editor.svelte";
import { hudViewport } from "./hud-viewport.svelte";

const HUD_READY_RETRY_MS = 500;
let hudWindow: HudWindow | null = null;

export function initHudOverlay(): () => void {
  if (hudRuntime.cleanup) return hudRuntime.cleanup;
  if (typeof window === "undefined") return () => {};

  const currentWindow = getCurrentWindow();
  attachHudWindow(currentWindow);
  overlayRuntime.isMounted = true;
  overlayRuntime.isInitialized = true;
  monsterRuntime.isMounted = true;
  monsterRuntime.isInitialized = true;
  minimapRuntime.isMounted = true;
  minimapRuntime.isInitialized = true;

  document.documentElement.style.setProperty(
    "background",
    "transparent",
    "important",
  );
  document.body.style.setProperty("background", "transparent", "important");

  ensureActiveProfileDefaults();
  loadAvailableBuffs();
  applyHudEditingState(false);
  const controller = new HudWindow(currentWindow);
  hudWindow = controller;
  const initialized = controller.initialize();
  const unlistenFocus = currentWindow.onFocusChanged(({ payload: focused }) => {
    if (hudRuntime.editing) void currentWindow.setAlwaysOnTop(focused);
  });

  // Windows may send a burst of display and page-DPR changes for a single move.
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void refreshDisplay(), 60);
  }
  async function refreshDisplay(primary = false) {
    try {
      await initialized;
      if (hudWindow !== controller || !hudViewport.monitor) return;
      if (!primary && (await currentWindow.isMinimized())) return;
      const previous = hudViewport.layout;
      await hudViewport.refresh(primary ? "primary" : "current", () => {
        if (hudRuntime.editing) hudEditor.prepareDisplayChange();
      });
      if (hudRuntime.editing && previous !== hudViewport.layout) {
        hudEditor.scheduleMeasure();
        await hudEditor.loadGameRect();
      }
    } catch (error) {
      console.error("[hud-overlay] display update failed", error);
    }
  }
  const stopPixelRatio = $effect.root(() => {
    let seen = devicePixelRatio.current;
    $effect(() => {
      const ratio = devicePixelRatio.current;
      if (seen === ratio) return;
      seen = ratio;
      scheduleRefresh();
    });
  });
  const unlistenDisplay = listen(HUD_DISPLAY_CHANGED_EVENT, scheduleRefresh);
  const unlistenResetMonitor = listen(
    HUD_RESET_MONITOR_EVENT,
    () => void refreshDisplay(true),
  );

  hudOverlaySession.setMinimapFrameHandler(handleHudMinimapFrame);
  hudOverlaySession.setSkillDamageFrameHandler(skillDamageFeed);
  hudOverlaySession.start();

  let visibilitySynchronized = false;
  let readyRetryTimer: ReturnType<typeof setInterval> | null = null;
  const unlistenStateSync = listen<HudStateSyncEvent>(
    HUD_STATE_SYNC_EVENT,
    (event) => {
      visibilitySynchronized = true;
      if (readyRetryTimer !== null) clearInterval(readyRetryTimer);
      void controller.sync(event.payload);
    },
  );
  const unlistenPullGate = listenLivePullGate(
    HUD_OVERLAY_LABEL,
    hudOverlaySession,
  );
  void Promise.all([
    unlistenStateSync,
    unlistenPullGate,
    unlistenDisplay,
    unlistenResetMonitor,
    initialized,
  ]).then(() => {
    if (hudWindow !== controller || visibilitySynchronized) return;
    const announceReady = () => {
      if (!visibilitySynchronized) void emit(HUD_READY_EVENT);
    };
    announceReady();
    readyRetryTimer = setInterval(announceReady, HUD_READY_RETRY_MS);
  });

  let minimapWasInterested = false;
  const stopInterests = $effect.root(() => {
    $effect(() => {
      const interests = currentHudInterests();
      hudOverlaySession.setInterests(interests);
      if (minimapWasInterested && !interests.minimap) {
        clearMinimapLayerState();
      }
      minimapWasInterested = interests.minimap;
    });
  });

  const stopBuild = hudBuild.connect();
  const stopClockLifecycle = $effect.root(() => {
    $effect(() => {
      const active = hudOverlaySession.active;
      const editing = isHudEditing();
      const visible = hasVisibleHudDomain();
      setOverlayClockActive(active && (editing || visible));
      hudBuild.setAvailable(active && visible && !editing);
    });
    return () => setOverlayClockActive(false);
  });

  const stopGameProjection = $effect.root(() => {
    $effect(() => {
      if (!hudOverlaySession.active || !isHudLayerShown("game")) {
        clearHudProjectionDeadline(GAME_PROJECTION_DEADLINE_SOURCE);
        return;
      }
      setHudProjectionDeadline(
        GAME_PROJECTION_DEADLINE_SOURCE,
        nextOverlayProjectionDeadline(),
      );
    });
    return () => clearHudProjectionDeadline(GAME_PROJECTION_DEADLINE_SOURCE);
  });

  const stopMonsterProjection = $effect.root(() => {
    $effect(() => {
      if (!hudOverlaySession.active || !isHudLayerShown("monster")) {
        clearMonsterDisplay();
        clearMonsterProjectionDeadlines();
        return;
      }
      updateMonsterDisplay();
      syncMonsterProjectionDeadlines();
    });
  });

  const stopDamageProjection = $effect.root(() => {
    $effect(() => {
      if (!hudOverlaySession.active || !isHudLayerShown("damage")) {
        clearSkillDamageDeadline();
        return;
      }
      syncSkillDamageDeadline();
    });
  });

  hudRuntime.cleanup = () => {
    clearTimeout(refreshTimer);
    stopPixelRatio();
    void unlistenDisplay.then((unlisten) => unlisten());
    stopInterests();
    stopGameProjection();
    stopMonsterProjection();
    stopDamageProjection();
    stopClockLifecycle();
    stopBuild();
    clearMonsterProjectionDeadlines();
    clearSkillDamageDeadline();
    if (readyRetryTimer !== null) clearInterval(readyRetryTimer);
    void unlistenStateSync.then((unlisten) => unlisten());
    void unlistenPullGate.then((unlisten) => unlisten());
    void unlistenFocus.then((unlisten) => unlisten());
    void unlistenResetMonitor.then((unlisten) => unlisten());
    hudOverlaySession.setMinimapFrameHandler(null);
    hudOverlaySession.stop();
    hudOverlaySession.setSkillDamageFrameHandler(null);
    clearMonsterDisplay();
    clearMinimapLayerState();
    overlayRuntime.isMounted = false;
    overlayRuntime.isInitialized = false;
    monsterRuntime.isMounted = false;
    monsterRuntime.isInitialized = false;
    minimapRuntime.isMounted = false;
    minimapRuntime.isInitialized = false;
    hudWindow = null;
    controller.dispose();
    detachHudWindow();
    hudRuntime.cleanup = null;
  };

  return hudRuntime.cleanup;
}

export async function finishHudEditing(): Promise<void> {
  await hudWindow?.finish();
}

export function onHudCanvasPointerDown(event: PointerEvent): void {
  hudEditor.canvasPointerDown(event);
}

function currentHudInterests(): HudInterests {
  return {
    game: isHudLayerShown("game"),
    monster: isHudLayerShown("monster"),
    minimap: isHudLayerShown("minimap"),
    damage: isHudLayerShown("damage"),
  };
}

function loadAvailableBuffs(): void {
  overlayRuntime.buffDefinitions = new Map(
    getAvailableBuffDefinitions().map((buff) => [buff.baseId, buff]),
  );
}

function ensureActiveProfileDefaults(): void {
  const profile = activeProfile();
  if (
    !profile ||
    (profile.overlayPositions &&
      profile.overlaySizes &&
      profile.overlayVisibility &&
      profile.buffDisplayMode &&
      profile.buffGroups &&
      profile.customPanelGroups &&
      !profile.customPanelGroups.some((group) => !group.style || !group.kind) &&
      profile.textBuffPanelStyle &&
      profile.textBuffMaxVisible)
  ) {
    return;
  }

  updateActiveProfile((current) => ({
    ...current,
    overlayPositions: ensureOverlayPositions(current),
    overlaySizes: ensureOverlaySizes(current),
    overlayVisibility: ensureOverlayVisibility(current),
    buffDisplayMode: current.buffDisplayMode ?? "individual",
    buffGroups: ensureBuffGroups(current),
    individualMonitorAllGroup: ensureIndividualMonitorAllGroup(current),
    customPanelGroups: ensureCustomPanelGroups(current),
    inlineBuffEntries: [],
    textBuffPanelStyle: ensureTextBuffPanelStyle(current),
    textBuffMaxVisible: Math.max(
      1,
      Math.min(20, current.textBuffMaxVisible ?? 10),
    ),
  }));
}

function clearMonsterDisplay(): void {
  resetMonsterTeammateDisplayStabilizer();
  monsterRuntime.bossSections = new Map();
  monsterRuntime.teammateColumns = [];
  monsterRuntime.teammateRows = [];
  monsterRuntime.hateSections = [];
  monsterRuntime.stunSections = [];
  monsterRuntime.hpSections = [];
  monsterRuntime.fantasyRows = [];
  monsterRuntime.dbmRows = [];
  monsterRuntime.entityDurationRows = [];
  monsterRuntime.monsterSkillRows = [];
  resetMonsterRosterDisplay();
  monsterRuntime.rosterDisplay = null;
}
