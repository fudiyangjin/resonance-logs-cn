<script lang="ts">
  import type { BuffOwner, BurstReview, BurstSource } from "$lib/bindings";
  import { isFantasyRoundMs } from "$lib/history-view-prefs";
  import { t } from "$lib/i18n/index.svelte";
  import { formatTimeMs } from "./timeline-format";
  import {
    buffOwnerId,
    roundSeconds,
    sourceKey,
    sourceKind,
  } from "./burst-review";

  let {
    review,
    onSource,
    onRound,
    onFantasyMs,
    sourceName,
    ownerLabel,
    targets,
    target = $bindable(),
    settingsHref,
  }: {
    /** Sources and rounds come from the last answer. */
    review: BurstReview;
    onSource: (source: BurstSource) => void;
    onRound: (index: number) => void;
    /** Remembers a fantasy's round length. */
    onFantasyMs: (fantasy: number, ms: number) => void;
    /** A source's own name; its kind and owner are the option group. */
    sourceName: (source: BurstSource) => string;
    ownerLabel: (owner: BuffOwner) => string;
    targets: { targetEntityUuid: string; targetName: string }[];
    target: string | null;
    /** Where what history records is configured. */
    settingsHref: string;
  } = $props();

  type Group = { key: string; label: string; items: BurstSource[] };

  /** Consecutive sources sharing a kind (and, for buffs, an owner): they
   * arrive in kind, then owner, order. */
  const sourceGroups = $derived.by(() => {
    const groups: Group[] = [];
    for (const source of review.sources) {
      const key =
        "buff" in source
          ? `buff:${buffOwnerId(source.buff.owner)}`
          : sourceKind(source);
      const last = groups.at(-1);
      if (last?.key === key) {
        last.items.push(source);
        continue;
      }
      const label =
        "buff" in source
          ? `${t("burst.buff")} · ${ownerLabel(source.buff.owner)}`
          : t("cast" in source ? "burst.cast" : "burst.fantasy");
      groups.push({ key, label, items: [source] });
    }
    return groups;
  });
  const fantasy = $derived(
    review.source !== null && "fantasy" in review.source
      ? review.source.fantasy
      : null,
  );
</script>

<div class="flex flex-wrap items-end gap-x-4 gap-y-2 text-sm">
  <label>
    {t("burst.source")}
    <select
      value={sourceKey(review.source)}
      onchange={(e) => {
        const value = e.currentTarget.value;
        const next = review.sources.find((s) => sourceKey(s) === value);
        if (next) onSource(next);
      }}
    >
      {#each sourceGroups as group (group.key)}<optgroup label={group.label}>
          {#each group.items as s (sourceKey(s))}<option value={sourceKey(s)}>
              {sourceName(s)}
            </option>{/each}
        </optgroup>{/each}
    </select>
  </label>
  {#if fantasy !== null && review.fantasyRoundMs !== null}
    <label>
      {t("burst.length")}
      <input
        type="number"
        min="0.1"
        max="4294967"
        step="0.1"
        required
        value={review.fantasyRoundMs / 1000}
        onchange={(e) => {
          const input = e.currentTarget;
          const ms = Math.round(input.valueAsNumber * 1000);
          if (input.validity.valid && isFantasyRoundMs(ms)) {
            onFantasyMs(fantasy, ms);
          } else if (review.fantasyRoundMs !== null) {
            input.value = String(review.fantasyRoundMs / 1000);
          }
        }}
      />
    </label>
  {/if}
  <label>
    {t("burst.round")}
    <select
      value={review.selected}
      onchange={(e) => onRound(Number(e.currentTarget.value))}
    >
      {#each review.rounds as r, i (i)}
        {@const seconds = roundSeconds(r)}
        <option value={i}>
          {i + 1} · {formatTimeMs(r.startMs, true)}{seconds === null
            ? ""
            : ` · ${t("burst.seconds", { value: seconds })}`}{r.incomplete
            ? " *"
            : ""}
        </option>
      {/each}
    </select>
  </label>
  <label>
    {t("burst.target")}
    <select bind:value={target}>
      <option value={null}>{t("history.detail.target.total")}</option>
      {#each targets as item (item.targetEntityUuid)}<option
          value={item.targetEntityUuid}
        >
          {item.targetName}
        </option>{/each}
    </select>
  </label>
  <a
    class="text-muted-foreground hover:text-foreground ml-auto self-center text-xs underline underline-offset-2"
    href={settingsHref}
  >
    {t("burst.recordSettings")}
  </a>
</div>

<style>
  label {
    display: grid;
    gap: 0.2rem;
    color: var(--muted-foreground);
    font-size: 0.8rem;
  }
  select,
  input {
    background: var(--background);
    color: var(--foreground);
    border: 1px solid var(--border);
    border-radius: 0.35rem;
    padding: 0.3rem 0.5rem;
    max-width: 100%;
  }
  input {
    width: 6rem;
  }
</style>
