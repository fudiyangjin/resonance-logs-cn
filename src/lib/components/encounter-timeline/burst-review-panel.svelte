<script lang="ts">
  import { untrack } from "svelte";
  import {
    commands,
    type BuffOwner,
    type BurstRequest,
    type BurstReview,
    type BurstSource,
  } from "$lib/bindings";
  import {
    burstSpecKey,
    parseHistoryViewPrefs,
    resolveBurstPick,
    type BurstViewPrefs,
  } from "$lib/history-view-prefs";
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import { findKeySkillMarker } from "$lib/skill-mappings";
  import { resolveFantasyDisplayName } from "$lib/fantasy-icons";
  import { trackedCastNames } from "$lib/history-recording";
  import type { TimelinePlayerMeta } from "./timeline-types";
  import BurstToolbar from "./burst-toolbar.svelte";
  import BurstCoverage from "./burst-coverage.svelte";
  import BurstResults from "./burst-results.svelte";
  import {
    buildBurstRequest,
    changeRound,
    createLatestRunner,
  } from "./burst-review";

  /** What history records is configured in app settings. */
  const SETTINGS_HREF = "/main/app-settings?tab=history";

  let {
    encounterId,
    players,
    local,
    localSpec,
    targets,
    target = $bindable(),
    buffName,
  }: {
    encounterId: number;
    players: TimelinePlayerMeta[];
    local: string | null;
    /** The local player's class spec: choices are remembered per spec. */
    localSpec: number | null;
    targets: { targetEntityUuid: string; targetName: string }[];
    target: string | null;
    buffName: (id: number) => string;
  } = $props();

  // ---- Remembered choices (SETTINGS.historyView, global) --------------------
  const prefs = $derived(
    parseHistoryViewPrefs(SETTINGS.historyView.state).burst,
  );
  const specKey = $derived(burstSpecKey(localSpec));
  const pick = $derived(resolveBurstPick(prefs, specKey));

  function writePrefs(next: BurstViewPrefs) {
    SETTINGS.historyView.state.burst = next;
  }

  // ---- Request state --------------------------------------------------------
  let roundIndex = $state(0);
  let selectedMemberId = $state<string | null>(null);
  /** The last answer; kept on screen while a newer request is in flight. */
  let review = $state.raw<BurstReview | null>(null);
  let pending = $state(false);
  let error = $state("");
  let retry = $state(0);

  const runner = createLatestRunner(
    async (request: BurstRequest) => {
      const reply = await commands.getEncounterBurstReview(
        encounterId,
        request,
      );
      if (reply.status === "error") throw new Error(reply.error);
      return reply.data;
    },
    {
      settled: (outcome) => {
        if (!outcome.ok) {
          error = outcome.error;
          return;
        }
        error = "";
        review = outcome.data;
      },
      pending: (value) => (pending = value),
    },
  );

  const request = $derived(
    buildBurstRequest(pick, prefs.fantasyMs, roundIndex, target),
  );
  // Other history view prefs share the store; only a different request
  // (not a re-parsed but equal one) is sent.
  const requestKey = $derived(JSON.stringify(request));
  $effect(() => {
    void requestKey;
    void retry;
    untrack(() => runner.run(request));
  });
  $effect(() => () => runner.dispose());
  // Free the backend's prepared encounter once this panel stops showing it.
  $effect(() => {
    const id = encounterId;
    return () => void commands.releaseEncounterBurstReview(id);
  });

  function setSource(source: BurstSource) {
    const shown = review?.source ?? pick.source;
    const nextRound = changeRound(shown, roundIndex, source);
    if (nextRound !== roundIndex) selectedMemberId = null;
    roundIndex = nextRound;
    writePrefs({
      ...prefs,
      bySpec: { ...prefs.bySpec, [specKey]: { ...pick, source } },
    });
  }

  function setFantasyMs(fantasy: number, ms: number) {
    writePrefs({
      ...prefs,
      fantasyMs: { ...prefs.fantasyMs, [String(fantasy)]: ms },
    });
  }

  function selectRound(next: number) {
    selectedMemberId = null;
    roundIndex = next;
  }

  // ---- Display --------------------------------------------------------------
  const castNames = $derived(trackedCastNames());
  const round = $derived(review?.rounds[review.selected]);
  /** Buff sources are exactly the buffs this encounter recorded. */
  const recordedBuffs = $derived(
    review?.sources.some((source) => "buff" in source) ?? false,
  );

  /** "自己", or a spec with the teammates holding it in this encounter. */
  function ownerLabel(owner: BuffOwner): string {
    if (owner === "local") return t("burst.self");
    const ids = new Set(
      review?.buffOwners.find((entry) => entry.spec === owner.spec)
        ?.entityIds ?? [],
    );
    const holders = players.filter((player) => ids.has(player.entityUuid));
    const spec = holders[0]?.classSpecName || `#${owner.spec}`;
    return holders.length
      ? `${spec} · ${holders.map((player) => player.name).join("、")}`
      : spec;
  }

  /** A source's own name (the toolbar groups by kind and owner). */
  function sourceName(s: BurstSource): string {
    if ("buff" in s) return buffName(s.buff.id);
    if ("fantasy" in s) return resolveFantasyDisplayName(s.fantasy);
    return (
      castNames.get(s.cast) ??
      findKeySkillMarker(s.cast)?.name ??
      String(s.cast)
    );
  }
</script>

<div
  class="bg-card text-card-foreground min-w-0 space-y-3 rounded border p-3"
  aria-busy={pending}
>
  {#if review?.sources.length}
    <BurstToolbar
      {review}
      onSource={setSource}
      onRound={selectRound}
      onFantasyMs={setFantasyMs}
      {sourceName}
      {ownerLabel}
      {targets}
      bind:target
      settingsHref={SETTINGS_HREF}
    />
  {/if}
  {#if error}
    <p role="alert" class="text-sm">
      {error}
      <button class="underline" onclick={() => retry++}>
        {t("burst.retry")}
      </button>
    </p>
  {/if}
  {#if review === null}
    {#if !error}
      <p role="status" class="text-muted-foreground text-sm">
        {t("burst.loading")}
      </p>
    {/if}
  {:else if review.sources.length === 0}
    <div class="text-muted-foreground space-y-1 text-sm" role="status">
      <p>{t("burst.noSource")}</p>
      <a class="underline underline-offset-2" href={SETTINGS_HREF}>
        {t("burst.recordSettings")}
      </a>
    </div>
  {:else}
    <div class="review-body space-y-4" class:stale={pending}>
      {#if round?.endMs != null}
        <BurstCoverage
          coverage={review.buffCoverage}
          collapsed={prefs.coverageCollapsed}
          onToggle={() =>
            writePrefs({
              ...prefs,
              coverageCollapsed: !prefs.coverageCollapsed,
            })}
          {round}
          recorded={recordedBuffs}
          {ownerLabel}
          {buffName}
          settingsHref={SETTINGS_HREF}
        />
      {/if}
      <BurstResults
        {review}
        {players}
        {local}
        {target}
        {selectedMemberId}
        onSelectMember={(id) => (selectedMemberId = id)}
      />
    </div>
  {/if}
</div>

<style>
  /* Dim only slow refreshes (delayed on the way in), so quick answers
     never flash. */
  .review-body {
    transition: opacity 0.15s ease;
  }
  .review-body.stale {
    opacity: 0.6;
    transition-delay: 0.2s;
  }
</style>
