<script lang="ts">
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import { Button } from "$lib/components/ui/button";
  import ChevronUp from "virtual:icons/lucide/chevron-up";
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import SettingsColumnLabel from "$lib/components/settings/settings-column-label.svelte";
  import {
    columnEnabled,
    meterColumns,
    orderedMeterColumns,
    moveMeterColumn,
    type MeterWindow,
    type MeterTableKind,
  } from "$lib/meter-display-settings";
  import { t } from "$lib/i18n/index.svelte";
  let {
    window,
    table,
    expanded = false,
  }: {
    window: MeterWindow;
    table: MeterTableKind | "deathReplay";
    expanded?: boolean;
  } = $props();
  const controls = $derived(meterColumns(window, table));
  const columns = $derived(orderedMeterColumns(controls));
</script>

<SettingsCard
  title={t(controls.title)}
  description={table === "deathReplay"
    ? t("settings.common.columns.deathReplaySharedHint")
    : undefined}
  collapsible
  open={expanded}
>
  {#if controls.order}<p class="text-muted-foreground text-xs">
      {t("settings.common.columns.orderHint")}
    </p>{/if}
  {#if controls.labels && controls.firstTitle}
    <div class="flex items-center justify-between gap-2">
      <span class="text-foreground text-sm font-medium"
        >{t(
          table === "dpsPlayers"
            ? "settings.common.columns.first.player"
            : "settings.common.columns.first.skill",
        )}</span
      >
      <SettingsColumnLabel
        bind:value={controls.labels.first}
        placeholder={t(controls.firstTitle)}
        ariaLabel={t("settings.common.columns.customNameAriaLabel", {
          column: t(controls.firstTitle),
        })}
        resetLabel={t("settings.common.columns.resetName")}
      />
    </div>
  {/if}
  {#each columns as col, i (col.key)}
    <div
      class="border-border/40 flex flex-wrap items-center gap-2 border-t py-1"
    >
      {#if controls.order}
        <div class="flex gap-1">
          {#each [-1, 1] as delta}
            <Button
              variant="ghost"
              size="icon"
              class="size-6"
              disabled={delta < 0 ? i === 0 : i === columns.length - 1}
              aria-label={t(
                delta < 0 ? "monitorUi.moveUp" : "monitorUi.moveDown",
              ) +
                " " +
                col.label}
              onclick={() =>
                moveMeterColumn(controls, col.key, delta < 0 ? -1 : 1)}
            >
              {#if delta < 0}
                <ChevronUp class="size-4" aria-hidden="true" />
              {:else}
                <ChevronDown class="size-4" aria-hidden="true" />
              {/if}
            </Button>
          {/each}
        </div>
      {/if}
      <div class="min-w-32 flex-1">
        <SettingsSwitch
          bind:checked={
            () => columnEnabled(controls, col.key),
            (v) => (controls.flags[col.key] = v)
          }
          label={col.label}
          description={col.description}
        />
      </div>
      {#if controls.labels}<SettingsColumnLabel
          bind:value={
            () => controls.labels?.columns[col.key] ?? "",
            (v) => {
              if (controls.labels) controls.labels.columns[col.key] = v;
            }
          }
          placeholder={col.header}
          ariaLabel={t("settings.common.columns.customNameAriaLabel", {
            column: col.label,
          })}
          resetLabel={t("settings.common.columns.resetName")}
        />{/if}
    </div>
  {/each}
</SettingsCard>
