<!--
  The DPS window's player tables (damage, healing, taken, taken by monster)
  share this shell: sortable header, row size and click-through, the class
  bar behind each row and the compact one-line mode. Pages pass the rows in
  display order plus how to name and fill them.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import SortHeading from "$lib/components/meter-sort-heading.svelte";
  import { meterAppearance, meterTableStyle } from "$lib/meter-drafts.svelte";
  import type { PlayerRow } from "$lib/api";
  import TableRowGlow from "$lib/components/table-row-glow.svelte";
  import type { LiveSortState } from "$lib/live-meter-table";
  import { liveCellKind, type LiveCellSpec } from "./cell-spec";
  import LivePlayerIdentity from "./LivePlayerIdentity.svelte";
  import LiveValue from "./LiveValue.svelte";

  type Column = {
    key: string;
    header: string;
    format: (value: number) => string;
  };

  type RowBar = {
    className: string;
    classSpecName: string;
    percentage: number;
  };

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
    onrowclick?: ((row: PlayerRow) => void) | undefined;
    isLocal?: (entityUuid: string) => boolean;
    preview?: boolean;
    /** Override the player cell for the monster breakdown. */
    identity?: Snippet<[PlayerRow, boolean]>;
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
    isLocal = () => false,
    preview = false,
    identity,
    compactSecondary,
    compactSecondaryFormat,
    compactTotalOnly = () => false,
    rowKey = (row) => row.entityUuid,
  }: Props = $props();

  const tableSettings = meterTableStyle();
  const appearance = meterAppearance();
</script>

<div
  class="ring-border/60 bg-card/30 relative flex flex-col gap-2 overflow-x-auto rounded-lg ring-1"
>
  <table class="w-full border-collapse overflow-hidden">
    {#if !compact && tableSettings.showTableHeader}
      <thead style:color={tableSettings.tableHeaderTextColor}>
        <tr
          class="bg-popover/60"
          style="height: {tableSettings.tableHeaderHeight}px;"
        >
          <th
            data-tauri-drag-region
            class="px-3 py-1 text-left font-medium tracking-wide uppercase"
            style="font-size: {tableSettings.tableHeaderFontSize}px; color: {tableSettings.tableHeaderTextColor};"
            title={firstHeader}
            ><span class="inline-block max-w-40 truncate">{firstHeader}</span
            ></th
          >
          {#each columns as col (col.key)}
            {@const sorted = sort.sortKey === col.key}
            <SortHeading
              label={col.header}
              size={tableSettings.tableHeaderFontSize}
              direction={sorted
                ? sort.sortDesc
                  ? "descending"
                  : "ascending"
                : "none"}
              onsort={() => onsort(col.key)}
            />
          {/each}
        </tr>
      </thead>
    {/if}
    <tbody style:color={appearance().themeColors.tableTextColor}>
      {#each rows as row, index (rowKey(row, index))}
        {@const rowBar = bar(row)}
        <tr
          class="hover:bg-muted/60 group relative transition-colors"
          style="height: {tableSettings.playerRowHeight}px; font-size: {tableSettings.playerFontSize}px;"
          class:cursor-pointer={!!onrowclick}
          onclick={onrowclick ? () => onrowclick?.(row) : undefined}
        >
          <td class="relative z-10 px-3 py-1">
            <div class="flex h-full items-center gap-2">
              {#snippet rowButton(content: Snippet)}
                {#if onrowclick}
                  <button
                    type="button"
                    class="flex min-w-0 items-center gap-2 rounded text-left focus-visible:outline"
                    class:flex-1={compact}
                    onclick={(e) => {
                      e.stopPropagation();
                      onrowclick?.(row);
                    }}>{@render content()}</button
                  >
                {:else}{@render content()}{/if}
              {/snippet}
              {#if identity}
                {#snippet customName()}
                  {@render identity?.(row, compact)}
                {/snippet}
                {@render rowButton(customName)}
              {:else}
                <LivePlayerIdentity
                  player={row}
                  className={rowBar.className}
                  isLocalPlayer={isLocal(row.entityUuid)}
                  {compact}
                  {preview}
                  {rowButton}
                />
              {/if}
              {#if compact}
                <span
                  class="inline-flex shrink-0 items-center gap-1 font-medium tabular-nums"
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
              {@const value = Number(
                (row as Record<string, unknown>)[col.key] ?? 0,
              )}
              <td
                class="relative z-10 px-3 py-1 text-right font-medium tabular-nums"
              >
                <LiveValue
                  {value}
                  {kind}
                  {shorten}
                  format={(kind === "amount"
                    ? cellSpec.amounts[col.key]
                    : null) ?? col.format}
                />
              </td>
            {/each}
          {/if}
          <TableRowGlow
            kind="player"
            className={rowBar.className}
            classSpecName={rowBar.classSpecName}
            percentage={rowBar.percentage}
          />
        </tr>
      {/each}
    </tbody>
  </table>
</div>
