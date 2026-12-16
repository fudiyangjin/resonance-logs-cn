<!--
  Edit-mode toolbar: which loadout profiles are being edited, which layers
  show, the panel list, snapping, reset/undo and done. Docks at the top or the
  bottom of the monitor and gets out of the way while a panel is dragged.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import CheckIcon from "virtual:icons/lucide/check";
  import LayersIcon from "virtual:icons/lucide/layers";
  import ListIcon from "virtual:icons/lucide/list";
  import MagnetIcon from "virtual:icons/lucide/magnet";
  import MonitorIcon from "virtual:icons/lucide/monitor";
  import PanelBottomIcon from "virtual:icons/lucide/panel-bottom";
  import PanelTopIcon from "virtual:icons/lucide/panel-top";
  import RotateCcwIcon from "virtual:icons/lucide/rotate-ccw";
  import TriangleAlertIcon from "virtual:icons/lucide/triangle-alert";
  import Undo2Icon from "virtual:icons/lucide/undo-2";
  import UnlinkIcon from "virtual:icons/lucide/unlink";
  import { HUD_DOMAINS, type HudDomain } from "$lib/hud-domain";
  import { isHudDomainEnabled } from "$lib/hud-domain-rules.svelte";
  import { t, type MessageKey } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import { activeSkillDamageProfile } from "$lib/skill-damage-profile.svelte";
  import {
    resetOverlayPositions,
    resetOverlaySizes,
  } from "../../game-overlay/overlay-layout.svelte.js";
  import { activeProfile } from "../../game-overlay/overlay-profile.svelte.js";
  import {
    resetMonsterOverlayPositions,
    resetMonsterOverlaySizes,
  } from "../../monster-overlay/monster-layout.svelte.js";
  import {
    resetMinimapPositions,
    resetMinimapSizes,
  } from "../../minimap-overlay/minimap-state.svelte.js";
  import {
    resetSkillDamagePositions,
    resetSkillDamageSizes,
  } from "../../damage-overlay/damage-layout";
  import { revertHudEditSession } from "../hud-edit-session";
  import { finishHudEditing } from "../hud-events.svelte.js";
  import { hudPanels } from "../hud-panels";
  import { clearLayerPlacements, panelPlacement } from "../hud-placement";
  import { hudEditLayers } from "../hud-runtime.svelte";
  import { hudViewport } from "../hud-viewport.svelte";
  import { hudEditor } from "./hud-editor.svelte";

  const CONFIRM_MS = 3000;

  const LAYER_LABELS: Record<HudDomain, MessageKey> = {
    game: "hudEdit.layer.game",
    monster: "hudEdit.layer.monster",
    minimap: "hudEdit.layer.minimap",
    damage: "hudEdit.layer.damage",
  };

  const RESETS: Record<"positions" | "sizes", Record<HudDomain, () => void>> = {
    positions: {
      game: resetOverlayPositions,
      monster: resetMonsterOverlayPositions,
      minimap: resetMinimapPositions,
      damage: resetSkillDamagePositions,
    },
    sizes: {
      game: resetOverlaySizes,
      monster: resetMonsterOverlaySizes,
      minimap: resetMinimapSizes,
      damage: resetSkillDamageSizes,
    },
  };

  const layers = $derived(hudEditLayers());
  const panels = $derived([...hudPanels().values()]);
  const selected = $derived(
    hudEditor.selectedId ? hudPanels().get(hudEditor.selectedId) : undefined,
  );
  const offscreen = $derived(hudEditor.offscreenIds);
  const offscreenSet = $derived(new Set(offscreen));
  const detached = $derived(
    hudEditor.detachedIds.flatMap((id) => {
      const entry = hudPanels().get(id);
      return entry ? [entry.target] : [];
    }),
  );
  const detachedSet = $derived(new Set(detached.map((target) => target.id)));
  const selectedSize = $derived.by(() => {
    const size = selected?.target.size;
    if (!size) return null;
    return size.kind === "px"
      ? `${size.value}px`
      : `${Math.round(size.value * 100)}%`;
  });

  const scope = $derived.by(() => {
    const parts: string[] = [];
    if (layers.game) {
      parts.push(
        t("hudEdit.scope.skill", { name: activeProfile()?.name ?? "" }),
      );
    }
    if (layers.monster) {
      const monster = SETTINGS.monsterMonitor.state;
      const name =
        monster.profiles.find((p) => p.id === monster.mirroredProfileId)
          ?.name ?? "";
      parts.push(t("hudEdit.scope.monster", { name }));
    }
    if (layers.damage) {
      parts.push(
        t("hudEdit.scope.damage", {
          name: activeSkillDamageProfile()?.name ?? "",
        }),
      );
    }
    if (layers.minimap) parts.push(t("hudEdit.scope.minimap"));
    return parts.join(" · ");
  });

  let panelListOpen = $state(false);
  let confirming = $state<"positions" | "sizes" | null>(null);
  let confirmTimer: ReturnType<typeof setTimeout> | null = null;

  onMount(() => {
    return () => {
      if (confirmTimer !== null) clearTimeout(confirmTimer);
    };
  });

  function panelsOf(layer: HudDomain) {
    return panels.filter((entry) => entry.target.layer === layer);
  }

  function screenLabel(id: string) {
    const display = /DISPLAY(\d+)$/i.exec(id);
    return display ? t("hudEdit.screenNumber", { number: display[1]! }) : id;
  }

  function pickPanel(id: string) {
    panelListOpen = false;
    hudEditor.focusPanel(id);
  }

  function requestReset(kind: "positions" | "sizes") {
    if (confirming !== kind) {
      confirming = kind;
      if (confirmTimer !== null) clearTimeout(confirmTimer);
      confirmTimer = setTimeout(() => (confirming = null), CONFIRM_MS);
      return;
    }
    confirming = null;
    hudEditor.flushNudge();
    for (const domain of HUD_DOMAINS) {
      if (!layers[domain]) continue;
      if (kind === "positions") clearLayerPlacements(domain);
      RESETS[kind][domain]();
    }
    if (kind === "positions") void hudEditor.arrangeShownPanels();
    else hudEditor.scheduleMeasure();
  }

  let changingDisplay = $state(false);
  async function changeDisplay(revert = false) {
    if (changingDisplay) return;
    changingDisplay = true;
    try {
      hudEditor.prepareDisplayChange();
      if (revert) {
        const id = revertHudEditSession();
        if (id) await hudViewport.refresh({ id });
      } else {
        await hudViewport.refresh("toggle");
      }
      hudEditor.scheduleMeasure();
      await hudEditor.loadGameRect();
    } catch (error) {
      console.error("[hud-overlay] failed to change display", error);
      hudViewport.failedToSpan = true;
    } finally {
      changingDisplay = false;
    }
  }

  function closePanelListOnOutside(event: PointerEvent) {
    if (!panelListOpen) return;
    const target = event.target as Element | null;
    if (!target?.closest(".panel-list-anchor")) panelListOpen = false;
  }
</script>

<svelte:window onpointerdown={closePanelListOnOutside} />

<div
  class="hud-edit-toolbar"
  class:bottom={hudEditor.dock === "bottom"}
  class:faded={hudEditor.dragging}
  role="toolbar"
  aria-label={t("hudEdit.title")}
>
  <div class="row">
    <div class="title">
      <strong>{t("hudEdit.title")}</strong>
      {#if scope}<span class="scope">{scope}</span>{/if}
    </div>
    <div class="spacer"></div>
    <button
      type="button"
      class="btn"
      disabled={changingDisplay}
      onclick={() => void changeDisplay(true)}
    >
      <Undo2Icon aria-hidden="true" />
      {t("hudEdit.revert")}
    </button>
    <button
      type="button"
      class="btn"
      class:danger={confirming === "positions"}
      title={t("hudEdit.resetPositionsHint")}
      onclick={() => requestReset("positions")}
    >
      <RotateCcwIcon aria-hidden="true" />
      {confirming === "positions"
        ? t("hudEdit.confirmReset")
        : t("hudEdit.resetPositions")}
    </button>
    <button
      type="button"
      class="btn"
      class:danger={confirming === "sizes"}
      onclick={() => requestReset("sizes")}
    >
      <RotateCcwIcon aria-hidden="true" />
      {confirming === "sizes"
        ? t("hudEdit.confirmReset")
        : t("hudEdit.resetSizes")}
    </button>
    <button
      type="button"
      class="btn primary"
      onclick={() => void finishHudEditing()}
    >
      <CheckIcon aria-hidden="true" />
      {t("hudEdit.done")}
    </button>
  </div>

  <div class="row">
    <div class="group" role="group" aria-label={t("hudEdit.layers")}>
      <LayersIcon class="group-icon" aria-hidden="true" />
      {#each HUD_DOMAINS as domain (domain)}
        {@const enabled = isHudDomainEnabled(domain)}
        <button
          type="button"
          class="chip"
          class:on={layers[domain]}
          aria-pressed={layers[domain]}
          title={enabled ? undefined : t("hudEdit.layerOffHint")}
          onclick={() => hudEditor.setLayerShown(domain, !layers[domain])}
        >
          {t(LAYER_LABELS[domain])}
          {#if !enabled}<span class="off">{t("hudEdit.layerOff")}</span>{/if}
        </button>
      {/each}
    </div>

    <div class="panel-list-anchor">
      <button
        type="button"
        class="btn"
        aria-expanded={panelListOpen}
        aria-haspopup="true"
        onclick={() => (panelListOpen = !panelListOpen)}
      >
        <ListIcon aria-hidden="true" />
        {t("hudEdit.panels", { count: panels.length })}
      </button>
      {#if panelListOpen}
        <div class="panel-list">
          {#if panels.length === 0}
            <div class="empty">{t("hudEdit.panelsEmpty")}</div>
          {/if}
          {#each HUD_DOMAINS as domain (domain)}
            {@const items = panelsOf(domain)}
            {#if items.length > 0}
              <div class="list-heading">{t(LAYER_LABELS[domain])}</div>
              {#each items as entry (entry.target.id)}
                {@const placement = panelPlacement(entry.target)}
                <button
                  type="button"
                  class="list-item"
                  class:current={entry.target.id === hudEditor.selectedId}
                  onclick={() => pickPanel(entry.target.id)}
                >
                  <span>{entry.target.label}</span>
                  {#if placement.secondary && placement.screen}
                    <span class="screen-name"
                      >{screenLabel(placement.screen.id)}</span
                    >
                  {/if}
                  {#if offscreenSet.has(entry.target.id)}
                    <span class="warn">{t("hudEdit.offscreenTag")}</span>
                  {/if}
                  {#if detachedSet.has(entry.target.id)}
                    <span class="warn">{t("hudEdit.detachedTag")}</span>
                  {/if}
                </button>
              {/each}
            {/if}
          {/each}
        </div>
      {/if}
    </div>

    <button
      type="button"
      class="btn"
      class:on={hudEditor.snap}
      aria-pressed={hudEditor.snap}
      title={t("hudEdit.snapHint")}
      onclick={() => (hudEditor.snap = !hudEditor.snap)}
    >
      <MagnetIcon aria-hidden="true" />
      {t("hudEdit.snap")}
    </button>

    {#if hudViewport.monitorCount > 1}
      <button
        type="button"
        class="btn"
        class:on={hudViewport.multiScreen}
        aria-pressed={hudViewport.multiScreen}
        disabled={changingDisplay}
        title={t("hudEdit.multiScreenHint")}
        onclick={() => void changeDisplay()}
      >
        <MonitorIcon aria-hidden="true" />
        {t("hudEdit.multiScreen")}
      </button>
    {/if}

    <button
      type="button"
      class="btn icon-only"
      aria-label={hudEditor.dock === "top"
        ? t("hudEdit.dockBottom")
        : t("hudEdit.dockTop")}
      title={hudEditor.dock === "top"
        ? t("hudEdit.dockBottom")
        : t("hudEdit.dockTop")}
      onclick={() =>
        (hudEditor.dock = hudEditor.dock === "top" ? "bottom" : "top")}
    >
      {#if hudEditor.dock === "top"}
        <PanelBottomIcon aria-hidden="true" />
      {:else}
        <PanelTopIcon aria-hidden="true" />
      {/if}
    </button>

    <div class="spacer"></div>

    {#if selected}
      <div class="selection" aria-live="polite">
        <span class="name">{selected.target.label}</span>
        {#if selectedSize}<span class="size">{selectedSize}</span>{/if}
        <button
          type="button"
          class="btn"
          onclick={() => hudEditor.resetSelected()}
        >
          {t("hudEdit.resetPanel")}
        </button>
      </div>
    {:else}
      <span class="hint"
        >{t(
          hudViewport.multiScreen
            ? "hudEdit.crossScreenDrag"
            : "hudEdit.keyboardHint",
        )}</span
      >
    {/if}
  </div>

  {#if hudViewport.failedToSpan}
    <div class="row notice" role="alert">
      <TriangleAlertIcon aria-hidden="true" />
      <span>{t("hudEdit.spanFailed")}</span>
    </div>
  {/if}
  {#if offscreen.length > 0}
    <div class="row notice" role="status">
      <TriangleAlertIcon aria-hidden="true" />
      <span>{t("hudEdit.offscreen", { count: offscreen.length })}</span>
      <button
        type="button"
        class="btn"
        onclick={() => hudEditor.moveOffscreenIntoView()}
      >
        {t("hudEdit.moveIntoView")}
      </button>
    </div>
  {/if}

  {#each detached as target (target.id)}
    <div class="row notice" role="status">
      <UnlinkIcon aria-hidden="true" />
      <span>{t("hudEdit.detached", { name: target.label })}</span>
      <button
        type="button"
        class="btn"
        onclick={() => hudEditor.reattach(target.id)}
      >
        {t("hudEdit.reattach")}
      </button>
    </div>
  {/each}

  {#if hudEditor.gameChanged}
    <div class="row notice" role="status">
      <MonitorIcon aria-hidden="true" />
      <span>{t("hudEdit.gameChanged")}</span>
      <button
        type="button"
        class="btn primary"
        onclick={() => void hudEditor.followGameWindow()}
      >
        {t("hudEdit.followGame")}
      </button>
      <button
        type="button"
        class="btn"
        onclick={() => hudEditor.dismissGameChanged()}
      >
        {t("hudEdit.ignore")}
      </button>
    </div>
  {/if}
</div>

<style>
  .hud-edit-toolbar {
    pointer-events: auto;
    position: absolute;
    top: 12px;
    left: 50%;
    z-index: 1000;
    cursor: default;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: max-content;
    max-width: calc(100% - 24px);
    padding: 8px 10px;
    border: 1px solid var(--overlay-edit-toolbar-border);
    border-radius: 10px;
    color: var(--overlay-edit-toolbar-text);
    background: var(--overlay-edit-toolbar-bg);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    font-size: 12px;
    translate: -50% 0;
    transition: opacity 150ms ease;
  }

  .screen-name {
    opacity: 0.75;
    font-size: 0.9em;
  }

  .hud-edit-toolbar.bottom {
    top: auto;
    bottom: 12px;
  }

  .hud-edit-toolbar.faded {
    opacity: 0.15;
    pointer-events: none;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .spacer {
    flex: 1 1 12px;
  }

  .title {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }

  .title strong {
    font-size: 13px;
  }

  .scope,
  .hint {
    color: var(--overlay-edit-toolbar-muted);
  }

  .group {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .group :global(.group-icon) {
    width: 14px;
    height: 14px;
    color: var(--overlay-edit-toolbar-muted);
  }

  .btn,
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    padding: 3px 9px;
    border: 1px solid var(--overlay-edit-toolbar-border);
    border-radius: 6px;
    color: inherit;
    background: var(--overlay-edit-button-bg);
    font: inherit;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .btn :global(svg) {
    width: 14px;
    height: 14px;
  }

  .btn:hover,
  .chip:hover {
    background: var(--overlay-edit-button-hover);
  }

  .btn:focus-visible,
  .chip:focus-visible,
  .list-item:focus-visible {
    outline: 2px solid #f8fafc;
    outline-offset: 1px;
  }

  .btn.on,
  .chip.on {
    border-color: var(--overlay-edit-primary);
    background: var(--overlay-edit-button-on);
  }

  .btn.primary {
    border-color: var(--overlay-edit-primary);
    color: var(--overlay-edit-primary-text);
    background: var(--overlay-edit-primary);
    font-weight: 700;
  }

  .btn.danger {
    border-color: var(--overlay-edit-danger);
    color: var(--overlay-edit-danger);
  }

  .btn.icon-only {
    padding: 3px 6px;
  }

  .chip .off {
    color: var(--overlay-edit-toolbar-muted);
    font-size: 11px;
  }

  .panel-list-anchor {
    position: relative;
  }

  .panel-list {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 1;
    display: flex;
    flex-direction: column;
    min-width: 220px;
    max-height: 360px;
    overflow-y: auto;
    padding: 6px;
    border: 1px solid var(--overlay-edit-toolbar-border);
    border-radius: 8px;
    background: var(--overlay-edit-toolbar-bg);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  }

  .bottom .panel-list {
    top: auto;
    bottom: calc(100% + 6px);
  }

  .list-heading {
    padding: 6px 6px 2px;
    color: var(--overlay-edit-toolbar-muted);
    font-size: 11px;
  }

  .list-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 26px;
    padding: 3px 8px;
    border: none;
    border-radius: 5px;
    color: inherit;
    background: transparent;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .list-item:hover,
  .list-item.current {
    background: var(--overlay-edit-button-hover);
  }

  .warn {
    color: var(--overlay-edit-warning);
    font-size: 11px;
  }

  .empty {
    padding: 6px 8px;
    color: var(--overlay-edit-toolbar-muted);
  }

  .selection {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .selection .name {
    font-weight: 700;
  }

  .selection .size {
    color: var(--overlay-edit-toolbar-muted);
    font-variant-numeric: tabular-nums;
  }

  .notice {
    color: var(--overlay-edit-warning);
  }

  .notice :global(svg) {
    width: 14px;
    height: 14px;
  }

  @media (prefers-reduced-motion: reduce) {
    .hud-edit-toolbar,
    .btn,
    .chip {
      transition: none;
    }
  }
</style>
