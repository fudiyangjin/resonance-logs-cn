<script lang="ts">
  import type { PlayerRow } from "$lib/api";
  import {
    historyEntityToRaw,
    type HistoryPlayerRow,
  } from "$lib/history-derived";
  import { SETTINGS } from "$lib/settings-store";
  import {
    meterHeaderStyle,
    setMeterPreviewStyle,
    type MeterStyle,
  } from "$lib/meter-drafts.svelte";
  import getDisplayName from "$lib/name-display";
  import Header from "../../../live/header-custom.svelte";
  import DpsSkills from "../../../live/meter-table/DpsSkillTable.svelte";
  import HistorySkills from "$lib/components/history/history-skill-view.svelte";
  import * as Tabs from "$lib/components/ui/tabs";

  import { t } from "$lib/i18n/index.svelte";
  import type { MeterWindow } from "$lib/meter-display-settings";
  import MeterSurface from "$lib/components/meter-surface.svelte";
  import HistoryTable from "$lib/components/history/history-player-table.svelte";
  import DpsTable from "../../../live/meter-table/DpsPlayerTable.svelte";
  let {
    window,
    style,
    title,
  }: { window: MeterWindow; style?: MeterStyle | undefined; title?: string } =
    $props();
  setMeterPreviewStyle(() => style);
  const header = meterHeaderStyle();
  const heading = $derived(title ?? t("dps.config.preview"));
  let view = $state("players");
  const players = $derived([sample(true), sample(false)]);
  function sample(local: boolean): PlayerRow {
    const totalDmg = local ? 1_745_000 : 925_000;
    return {
      entityUuid: local ? "10001" : "10002",
      displayUid: local ? 10001 : 10002,
      name: t(local ? "dps.config.previewName" : "dps.config.previewOther"),
      className: local ? "Marksman" : "Frost Mage",
      classSpecName: local ? "Falconry" : "Icicle",
      abilityScore: 65432,
      seasonStrength: 5200,
      totalDmg,
      dps: totalDmg / 75,
      tdps: totalDmg / 60,
      activeTimeMs: 60_000,
      bossDps: totalDmg / 75,
      dmgPct: (100 * totalDmg) / 2670000,
      critRate: 37,
      critDmgRate: 53,
      luckyRate: 22,
      luckyDmgRate: 31,
      blockRate: 0,
      luckyBlockRate: 0,
      hits: 75,
      hitsPerMinute: 60,
      bossDmg: totalDmg,
      bossDmgPct: 100,
      effectiveTotal: 0,
      effectiveDps: 0,
      forbiddenHit: false,
      forbiddenHits: [],
    };
  }
  const history = $derived(
    players.map(
      (r): HistoryPlayerRow => ({
        ...r,
        isLocalPlayer: r.entityUuid === "10001",
        classDisplay: r.className,
        damageTaken: 0,
        tankedPS: 0,
        tankedPct: 0,
        critTakenRate: 0,
        hitsTaken: 0,
        healDealt: 0,
        hps: 0,
        effectiveHeal: 0,
        ehps: 0,
        healPct: 0,
        critHealRate: 0,
        hitsHeal: 0,
      }),
    ),
  );
  const entity = $derived(
    historyEntityToRaw({
      entityId: "10001",
      displayUid: 10001,
      name: players[0]!.name,
      classId: 1,
      classSpec: 1,
      classSpecName: "Iaido",
      abilityScore: 65432,
      seasonStrength: 5200,
      monsterId: null,
      totals: {
        damage: "1745000",
        bossDamage: "1745000",
        healing: "0",
        effectiveHealing: "0",
        damageTaken: "0",
      },
      skills: [2203110403, 114010101].map((id, i) => ({
        skillId: String(id),
        metric: "damage",
        property: null,
        damageMode: null,
        stats: {
          total: i ? "745000" : "1000000",
          effectiveTotal: "0",
          hits: "24",
          criticalHits: "5",
          criticalTotal: "310000",
          luckyHits: "2",
          luckyTotal: "100000",
          triggerHits: "0",
          blockedHits: "0",
          luckyBlockHits: "0",
          extrema: null,
        },
      })),
      damageTargets: [],
      healingTargets: [],
      takenSources: [],
      deaths: [],
    }),
  );
  const names = new Map<string, string>(),
    uids = new Set(["10001"]);
  const name = $derived(
    getDisplayName({
      player: entity,
      isLocalPlayer: true,
      showYourNameSetting: SETTINGS.history.general.state.showYourName,
      showOthersNameSetting: SETTINGS.history.general.state.showOthersName,
    }) || t("live.table.player"),
  );
</script>

<section aria-label={heading}>
  <Tabs.Root bind:value={view}>
    <div class="flex flex-wrap items-center gap-3">
      <h2 class="text-sm font-semibold">{heading}</h2>
      <Tabs.List aria-label={heading}>
        <Tabs.Trigger value="players">{t("live.table.player")}</Tabs.Trigger>
        <Tabs.Trigger value="skills">{t("live.table.skill")}</Tabs.Trigger>
      </Tabs.List>
    </div>
    <MeterSurface {window}>
      <div
        class:overflow-x-auto={window === "live"}
        style:padding={window === "live"
          ? header.windowPadding + "px"
          : undefined}
      >
        {#if window === "live"}<div inert><Header preview /></div>{/if}
        <Tabs.Content value="players">
          {#if view === "players"}
            {#if window === "live"}<DpsTable
                rows={players}
                localPlayerUuid="10001"
                preview
              />
            {:else}<HistoryTable rows={history} metric="dps" />{/if}
          {/if}
        </Tabs.Content>
        <Tabs.Content value="skills">
          {#if view === "skills"}
            {#if window === "live"}<DpsSkills
                {entity}
                elapsedSecs={75}
                local
                preview
              />
            {:else}<HistorySkills
                {entity}
                playerName={name}
                skillType="dps"
                elapsedMs={75000}
                entityNames={names}
                playerUuids={uids}
              />{/if}
          {/if}
        </Tabs.Content>
      </div>
    </MeterSurface>
  </Tabs.Root>
</section>
