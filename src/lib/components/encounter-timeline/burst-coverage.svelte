<script lang="ts">
  // The round's buff coverage as a table: one group per owner, one row per
  // buff with a fill bar whose length is the share of the round (not a
  // position in time).
  import type { BuffOwner, BurstBuffCoverage, BurstRound } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import {
    buffKeyId,
    groupCoverage,
    roundLengthMs,
    timeShare,
  } from "./burst-review";

  let {
    coverage,
    round,
    recorded,
    ownerLabel,
    buffName,
    settingsHref,
  }: {
    coverage: BurstBuffCoverage[];
    round: BurstRound;
    /** Whether this encounter recorded any buff at all. */
    recorded: boolean;
    ownerLabel: (owner: BuffOwner) => string;
    buffName: (id: number) => string;
    /** Where what history records is configured. */
    settingsHref: string;
  } = $props();

  const groups = $derived(groupCoverage(coverage));
  const length = $derived(roundLengthMs(round));

  function fill(ms: number): number {
    return length <= 0 ? 0 : Math.min(100, (ms / length) * 100);
  }
</script>

<section aria-label={t("burst.coverage")}>
  <h3 class="mb-1.5 text-sm font-medium">{t("burst.coverage")}</h3>
  {#if groups.length}
    <div class="coverage">
      {#each groups as group (group.key)}
        <div class="owner" title={ownerLabel(group.owner)}>
          {ownerLabel(group.owner)}
        </div>
        {#each group.rows as row (buffKeyId(row.key))}
          {@const name = buffName(row.key.id)}
          <span class="name" title={name}>{name}</span>
          <span class="bar" aria-hidden="true">
            <span style:width={`${fill(row.roundMs)}%`}></span>
          </span>
          <span class="share">{timeShare(row.roundMs, round)}</span>
        {/each}
      {/each}
    </div>
  {:else if recorded}
    <p class="text-muted-foreground text-xs">{t("burst.noCoverage")}</p>
  {:else}
    <p class="text-muted-foreground text-xs">
      {t("burst.noBuffs")}
      <a class="underline underline-offset-2" href={settingsHref}>
        {t("burst.recordSettings")}
      </a>
    </p>
  {/if}
</section>

<style>
  .coverage {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(4rem, 12rem) 3.5rem;
    align-items: center;
    column-gap: 0.5rem;
    row-gap: 0.25rem;
    font-size: 0.85rem;
  }
  .owner {
    grid-column: 1 / -1;
    margin-top: 0.35rem;
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--muted-foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .owner:first-child {
    margin-top: 0;
  }
  .name {
    padding-left: 0.75rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar {
    display: flex;
    height: 0.5rem;
    border-radius: 999px;
    background: var(--muted);
    overflow: hidden;
  }
  .bar > span {
    height: 100%;
    background: var(--primary);
  }
  .share {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
