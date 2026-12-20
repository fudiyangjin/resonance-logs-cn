<!--
  A live preview of a HUD panel's style in the settings: sample rows and rings
  drawn with the very components and style the HUD uses, at 100% scale, on
  a backdrop with the mixed tones of a game scene. Every slider change shows
  here at once, with or without the game running.
-->
<script lang="ts">
  import TextBuffRow from "$lib/components/TextBuffRow.svelte";
  import TextRowPanel from "$lib/components/TextRowPanel.svelte";
  import CounterRingPanel from "./CounterRingPanel.svelte";
  import { getAvailableBuffDefinitions } from "$lib/config/buff-name-table";
  import { t } from "$lib/i18n/index.svelte";
  import {
    rowIconsOn,
    type HudIcon,
    type TextRowData,
    type TextRowPanel as RowPanel,
  } from "$lib/hud-text-row";
  import type { CustomPanelStyle } from "$lib/settings-store";
  import ClassicTextBuffRow from "../../../routes/game-overlay/ClassicTextBuffRow.svelte";
  import RosterRow from "../../../routes/monster-overlay/RosterRow.svelte";
  import type { MonsterRosterRow } from "../../../routes/monster-overlay/monster-types";

  interface Props {
    panel: RowPanel | "ring";
    /** The style as drawn (shared style and default text style applied). */
    style: CustomPanelStyle & { displayMode?: string | undefined };
  }

  let { panel, style }: Props = $props();

  const sprite = getAvailableBuffDefinitions()[0]?.spriteFile;
  const sampleIcon: HudIcon | undefined = sprite
    ? { src: `/images/buff/${sprite}` }
    : undefined;

  const rows = $derived<TextRowData[]>([
    {
      key: "preview-a",
      label: t("panelStyle.preview.buff"),
      valueText: "9.7s",
      progressPercent: 65,
      showProgress: true,
      icon: sampleIcon,
    },
    {
      key: "preview-b",
      label: t("panelStyle.preview.longBuff"),
      metaText: "x3",
      valueText: "24.0s",
      progressPercent: 30,
      showProgress: true,
    },
  ]);
  const rings = $derived<TextRowData[]>([
    {
      key: "count",
      label: t("skillMonitor.customPanel.counterEditor.display.raw"),
      valueText: "7/10",
      progressPercent: 70,
      showProgress: true,
    },
    {
      key: "percent",
      label: t(
        "skillMonitor.customPanel.counterEditor.display.percentOfThreshold",
      ),
      valueText: "100%",
      progressPercent: 100,
      showProgress: true,
    },
    {
      key: "timer",
      label: t("gameOverlay.counter.cooling"),
      valueText: t("gameOverlay.timer.seconds", { value: "4.5" }),
      progressPercent: 30,
      showProgress: true,
    },
  ]);
  const monster = $derived<MonsterRosterRow>({
    uuid: "preview",
    name: t("panelStyle.preview.monster"),
    kind: "elite",
    isTarget: true,
    ratio: 0.72,
    percentText: "72%",
    hpText: null,
    distanceText: null,
    looseTargetName: null,
    skillOnly: false,
    skills: [],
  });
  const classic = $derived(style.displayMode === "classic");
  const showIcon = $derived(
    panel !== "ring" && !classic && rowIconsOn(panel, style),
  );
</script>

<div class="space-y-1.5">
  <p class="text-muted-foreground text-xs">{t("panelStyle.preview.title")}</p>
  <div class="preview-scene">
    {#if panel === "ring"}
      <CounterRingPanel rows={rings} {style} />
    {:else if panel === "roster"}
      <TextRowPanel {panel} {style} layout="custom">
        <div class="roster-sample"><RosterRow row={monster} /></div>
      </TextRowPanel>
    {:else}
      <TextRowPanel {panel} {style}>
        {#each rows as row (row.key)}
          {#if classic}
            <ClassicTextBuffRow {row} />
          {:else}
            <TextBuffRow {row} {showIcon} />
          {/if}
        {/each}
      </TextRowPanel>
    {/if}
  </div>
</div>

<style>
  /* Dark, mid and light tones under the rows, like a game scene. */
  .preview-scene {
    display: flex;
    overflow-x: auto;
    padding: 12px;
    border-radius: 8px;
    background: linear-gradient(
      120deg,
      #1e293b 0%,
      #475569 35%,
      #6b7f62 65%,
      #d6c08a 100%
    );
  }

  .roster-sample {
    width: var(--row-width, 240px);
  }
</style>
