<!--
  The DPS window's player tables (damage, healing, taken, taken by monster)
  share this shell: sortable header, row size and click-through, the class
  bar behind each row and the compact one-line mode. Pages pass the rows in
  display order plus how to name and fill them.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import ChevronDownIcon from "virtual:icons/lucide/chevron-down";
  import ChevronUpIcon from "virtual:icons/lucide/chevron-up";
  import type { PlayerRow } from "$lib/api";
  import TableRowGlow from "$lib/components/table-row-glow.svelte";
  import type { LiveSortState } from "$lib/live-meter-table";
  import { SETTINGS } from "$lib/settings-store";
  import { liveCellKind, type LiveCellSpec } from "./cell-spec";
  import LiveValue from "./LiveValue.svelte";

  type Column = {
    key: string;
    header: string;
    format: (value: number) => string;
  };

  type RowBar = { className: string; classSpecName: string; percentage: number };

  interface Props {
    rows: PlayerRow[];
    columns: Column[];
    firstHeader: string;
    sort: LiveSortState;
    onsort: (key: string) => void;
    compact: boolean;
    cellSpec: LiveCellSpec;
    /** The table's "shorten amounts" switch. */
    shorten: boolean;
    bar: (row: PlayerRow) => RowBar;
    onrowclick: (row: PlayerRow) => void;
    /** Name cell; `compact` rows get the rest of the line. */
    identity: Snippet<[PlayerRow, boolean]>;
    /** Compact rows: the "(per second)" figure after the total. */
    compactSecondary: (row: PlayerRow) => number;
    compactSecondaryFormat: (value: number) => string;
    /** Compact rows without the per-second figure and share (e.g. a total row). */
    compactTotalOnly?: (row: PlayerRow) => boolean;
    rowKey?: (row: PlayerRow, index: number) => string;
  }

  let {
    rows,
    columns,
    firstHeader,
    sort,
    onsort,
    compact,
    cellSpec,
    shorten,
    bar,
    onrowclick,
    identity,
    compactSecondary,
    compactSecondaryFormat,
    compactTotalOnly = () => false,
    rowKey = (row) => row.entityUuid,
  }: Props = $props();

  const tableSettings = $derived(SETTINGS.live.tableCustomization.state);
  const colors = $derived(SETTINGS.live.appearance.state.themeColors);
</script>

<div
  class="ring-border/60 bg-card/30 relative flex flex-col gap-2 overflow-hidden rounded-lg ring-1"
>
  <table class="w-full border-collapse overflow-hidden">
    {#if !compact && tableSettings.showTableHeader}
      <thead>
        <tr
          class="bg-popover/60"
          style="height: {tableSettings.tableHeaderHeight}px;"
        >
          <th
            data-tauri-drag-region
            class="px-3 py-1 text-left font-medium tracking-wide uppercase"
            style="font-size: {tableSettings.tableHeaderFontSize}px; color: {tableSettings.tableHeaderTextColor};"
            title={firstHeader}
            ><span class="block max-w-40 truncate">{firstHeader}</span></th
          >
          {#each columns as col (col.key)}
            {@const sorted = sort.sortKey === col.key}
            <th
              class="hover:bg-muted/40 cursor-pointer px-3 py-1 text-right font-medium tracking-wide uppercase transition-colors select-none"
              style="font-size: {tableSettings.tableHeaderFontSize}px; color: {tableSettings.tableHeaderTextColor};"
              aria-sort={sorted
                ? sort.sortDesc
                  ? "descending"
                  : "ascending"
                : "none"}
              onclick={() => onsort(col.key)}
            >
              <span
                class="inline-flex max-w-40 items-center justify-end gap-1"
                title={col.header}
              >
                <span class="truncate">{col.header}</span>
                {#if sorted}
                  {#if sort.sortDesc}
                    <ChevronDownIcon class="text-primary h-3 w-3 shrink-0" aria-hidden="true" />
                  {:else}
                    <ChevronUpIcon class="text-primary h-3 w-3 shrink-0" aria-hidden="true" />
                  {/if}
                {/if}
              </span>
            </th>
          {/each}
        </tr>
      </thead>
    {/if}
    <tbody>
      {#each rows as row, index (rowKey(row, index))}
        {@const rowBar = bar(row)}
        <tr
          class="hover:bg-muted/60 group relative cursor-pointer transition-colors"
          style="height: {tableSettings.playerRowHeight}px; font-size: {tableSettings.playerFontSize}px;"
          onclick={() => onrowclick(row)}
        >
          <td class="relative z-10 px-3 py-1">
            <div class="flex h-full items-center gap-2">
              {@render identity(row, compact)}
              {#if compact}
                <span
                  class="inline-flex shrink-0 items-center gap-1 font-medium tabular-nums"
                  style="color: {colors.tableTextColor};"
                >
                  <span class="inline-flex items-baseline">
                    <LiveValue value={row.totalDmg} kind="amount" {shorten} />
                    {#if !compactTotalOnly(row)}
                      <span class="opacity-70">(</span><LiveValue
                        value={compactSecondary(row)}
                        kind="amount"
                        {shorten}
                        format={compactSecondaryFormat}
                      /><span class="opacity-70">)</span>
                    {/if}
                  </span>
                  {#if !compactTotalOnly(row)}
                    <span class="w-12 text-right">
                      <LiveValue value={row.dmgPct} kind="share" {shorten} />
                    </span>
                  {/if}
                </span>
              {/if}
            </div>
          </td>
          {#if !compact}
            {#each columns as col (col.key)}
              {@const kind = liveCellKind(cellSpec, col.key)}
              {@const value = Number((row as Record<string, unknown>)[col.key] ?? 0)}
              <td
                class="relative z-10 px-3 py-1 text-right font-medium tabular-nums"
                style="color: {colors.tableTextColor};"
              >
                <LiveValue
                  {value}
                  {kind}
                  {shorten}
                  format={(kind === "amount" ? cellSpec.amounts[col.key] : null) ??
                    col.format}
                />
              </td>
            {/each}
          {/if}
          <TableRowGlow
            className={rowBar.className}
            classSpecName={rowBar.classSpecName}
            percentage={rowBar.percentage}
          />
        </tr>
      {/each}
    </tbody>
  </table>
</div>
