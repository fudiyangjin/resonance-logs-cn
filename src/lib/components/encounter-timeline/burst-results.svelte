<script lang="ts">
  import type { BurstReview } from "$lib/bindings";
  import HistoryPlayerTable from "../history/history-player-table.svelte";
  import HistorySkillView from "../history/history-skill-view.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import type { TimelinePlayerMeta } from "./timeline-types";
  import {
    burstWindowEntity,
    burstWindowRows,
    roundNotice,
  } from "./burst-review";
  import { historyEntityNames } from "$lib/history-derived";

  let {
    review,
    players,
    local,
    target,
    selectedMemberId,
    onSelectMember,
  }: {
    review: BurstReview;
    players: TimelinePlayerMeta[];
    local: string | null;
    target: string | null;
    selectedMemberId: string | null;
    onSelectMember: (id: string | null) => void;
  } = $props();

  const round = $derived(review.rounds[review.selected]);
  const notice = $derived(roundNotice(round));
  const castSource = $derived(
    review.source !== null && "cast" in review.source,
  );
  const rows = $derived(burstWindowRows(review.window, local, target));
  const selectedEntity = $derived(
    selectedMemberId && review.window
      ? burstWindowEntity(review.window, selectedMemberId, target)
      : null,
  );
  const selectedPlayer = $derived(
    players.find((player) => player.entityUuid === selectedMemberId),
  );
  const entityNames = $derived(
    historyEntityNames(review.window?.entities ?? []),
  );
  const playerUuids = $derived(
    new Set(
      (review.window?.entities ?? [])
        .filter((entity) => entity.monsterId === null)
        .map((entity) => entity.entityId),
    ),
  );
</script>

{#if selectedEntity && review.window}
  <HistorySkillView
    entity={selectedEntity}
    playerName={selectedPlayer?.name ?? selectedEntity.name}
    skillType="dps"
    elapsedMs={review.window.elapsedMs}
    targetEntityUuid={target}
    {entityNames}
    {playerUuids}
    onBack={() => onSelectMember(null)}
  />
{:else}
  {#if notice}
    <p class="text-muted-foreground text-sm" role="status">{t(notice)}</p>
  {/if}
  {#if round?.incomplete && round.endMs != null}
    <p class="text-muted-foreground text-sm">{t("burst.partial")}</p>
  {/if}
  {#if !notice && review.window}
    {#if castSource}
      <p class="text-muted-foreground mb-1 text-xs">{t("burst.windowCast")}</p>
    {/if}
    <HistoryPlayerTable
      {rows}
      metric="dps"
      onSelect={(row) => onSelectMember(row.entityUuid)}
    />
  {/if}
{/if}
