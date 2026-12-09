import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { devicePixelRatio } from "svelte/reactivity/window";
import { getAvailableBuffDefinitions } from "$lib/config/buff-name-table";
import {
  HUD_EDIT_REQUEST_EVENT,
  HUD_OVERLAY_LABEL,
  HUD_READY_EVENT,
  HUD_DOMAINS,
  HUD_RESET_MONITOR_EVENT,
  HUD_STATE_SYNC_EVENT,
  type HudStateSyncEvent,
} from "$lib/hud-overlay";
import { emitLivePullGate, listenLivePullGate } from "$lib/live-pull-gate";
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
  isHudDomainVisible,
  isHudEditing,
  isHudLayerShown,
  setHudDomainVisible,
} from "./hud-runtime.svelte.js";
import { migrateLegacyHudLayout } from "./hud-layout-migration";
import { beginHudEditSession, endHudEditSession } from "./hud-edit-session";
import { hudEditor } from "./edit/hud-editor.svelte";
import { hudViewport } from "./hud-viewport.svelte";

const HUD_READY_RETRY_MS = 500;
let hudLayoutReady: Promise<void> | null = null;
let desiredHudEditing = false;
let hudEditTransition = Promise.resolve();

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
  desiredHudEditing = false;
  const clickThroughReady = currentWindow
    .setIgnoreCursorEvents(true)
    .catch((error) => {
      console.error("[hud-overlay] failed to initialize click-through", error);
    });
  hudLayoutReady = migrateLegacyHudLayout()
    .catch((error) => {
      console.error("[hud-overlay] layout migration failed", error);
    })
    .then(() =>
      hudViewport.attach(currentWindow, (domain) => isHudDomainVisible(domain)),
    )
    .catch((error) => {
      console.error("[hud-overlay] failed to place the HUD window", error);
    });
  // While editing, the HUD covers its monitor; stepping away (Alt+Tab) lets
  // other windows come to the front until the HUD is focused again.
  const unlistenFocus = currentWindow.onFocusChanged(({ payload: focused }) => {
    if (hudRuntime.editing) void currentWindow.setAlwaysOnTop(focused);
  });
  // Canvas px are physical px over the page's pixel ratio, which changes with
  // the monitor's DPI (also when the HUD lands on another monitor) and with
  // Windows' text size: read the monitor and the game window again.
  const stopPixelRatio = $effect.root(() => {
    let seen = devicePixelRatio.current;
    $effect(() => {
      const ratio = devicePixelRatio.current;
      if (ratio === seen) return;
      seen = ratio;
      void hudLayoutReady
        ?.then(() => hudViewport.refreshMonitor())
        .then(() => hudEditor.loadGameRect());
    });
  });
  const unlistenResetMonitor = listen(HUD_RESET_MONITOR_EVENT, () => {
    void hudLayoutReady?.then(() => hudViewport.moveToPrimaryMonitor());
  });

  hudOverlaySession.setMinimapFrameHandler(handleHudMinimapFrame);
  hudOverlaySession.setSkillDamageFrameHandler(skillDamageFeed);
  hudOverlaySession.start();

  let visibilitySynchronized = false;
  let readyRetryTimer: ReturnType<typeof setInterval> | null = null;
  const unlistenStateSync = listen<HudStateSyncEvent>(
    HUD_STATE_SYNC_EVENT,
    (event) => {
      void hudLayoutReady?.then(async () => {
        const { visibility, editing } = event.payload;
        for (const domain of HUD_DOMAINS) {
          setHudDomainVisible(domain, visibility[domain]);
        }
        await setHudEditMode(editing);
        visibilitySynchronized = true;
        if (readyRetryTimer !== null) {
          clearInterval(readyRetryTimer);
          readyRetryTimer = null;
        }
      });
    },
  );
  const unlistenPullGate = listenLivePullGate(
    HUD_OVERLAY_LABEL,
    hudOverlaySession,
  );
  void Promise.all([
    unlistenStateSync,
    unlistenPullGate,
    clickThroughReady,
    hudLayoutReady,
  ]).then(() => {
    if (hudRuntime.cleanup === null) return;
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

  const stopClockLifecycle = $effect.root(() => {
    $effect(() => {
      setOverlayClockActive(
        hudOverlaySession.active && (isHudEditing() || hasVisibleHudDomain()),
      );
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
    stopPixelRatio();
    stopInterests();
    stopGameProjection();
    stopMonsterProjection();
    stopDamageProjection();
    stopClockLifecycle();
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
    hudEditor.end();
    applyHudEditingState(false);
    endHudEditSession();
    hudViewport.detach();
    detachHudWindow();
    hudLayoutReady = null;
    hudRuntime.cleanup = null;
  };

  return hudRuntime.cleanup;
}

export async function setHudEditMode(editing: boolean): Promise<void> {
  desiredHudEditing = editing;
  const transition = hudEditTransition.then(() =>
    applyHudEditMode(desiredHudEditing),
  );
  hudEditTransition = transition.catch((error) => {
    console.error("[hud-overlay] failed to switch edit mode", error);
  });
  return transition;
}

export async function finishHudEditing(): Promise<void> {
  await setHudEditMode(false);
  await emit(HUD_EDIT_REQUEST_EVENT, { editing: false });
}

async function applyHudEditMode(editing: boolean): Promise<void> {
  await hudLayoutReady;
  if (hudRuntime.editing === editing) return;

  const currentWindow = hudRuntime.currentWindow;
  if (editing) {
    beginHudEditSession(hudViewport.monitor?.key ?? null);
    hudEditor.begin(() => void finishHudEditing());
    await hudViewport.expandToMonitor();
  } else {
    hudEditor.end();
    // Remember panel sizes before the edit-only layers and placeholders go.
    hudViewport.fitAfterEditing();
  }
  if (currentWindow) {
    // Click-through is the latency-sensitive side effect when editing ends.
    // Apply it before any reactive projection or cross-window notification.
    await currentWindow.setIgnoreCursorEvents(!editing);
  }
  applyHudEditingState(editing);
  if (!editing) endHudEditSession();
  if (!currentWindow) return;

  if (editing) {
    // Only now is editing active, so the result is not dropped as stale.
    void hudEditor.loadGameRect();
    await currentWindow.show();
    await currentWindow.unminimize();
    await emitLivePullGate(currentWindow, true);
    await currentWindow.setFocus();
    return;
  }

  await currentWindow.setAlwaysOnTop(true);
  if (!hasVisibleHudDomain()) {
    await emitLivePullGate(currentWindow, false);
    await currentWindow.hide();
  }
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
