<script lang="ts">
  import type { PlayerBuildSnapshot, TeammateDetail } from "$lib/bindings";
  import { toClassLabel, toSpecLabel } from "$lib/class-labels";
  import { TALENT_STAGE_SPECS } from "$lib/config/talent-stages";
  import {
    resolveFantasyDisplayName,
    resolveFantasyIcon,
  } from "$lib/fantasy-icons";
  import { formatNumber, getLocale, t } from "$lib/i18n/index.svelte";
  import { CLASS_MAP, getClassIcon } from "$lib/utils.svelte";
  import { loadDetailNames, teammateDetailView } from "./teammate-detail";
  import PlayerBuildImprints from "./PlayerBuildImprints.svelte";
  import TeammateTalentTree from "./TeammateTalentTree.svelte";

  let {
    snapshot,
    hud = false,
    hideName = false,
  }: {
    snapshot: PlayerBuildSnapshot | TeammateDetail | null;
    hud?: boolean;
    hideName?: boolean;
  } = $props();
  const names = $derived(loadDetailNames(getLocale()));
  const history = $derived(snapshot && "detail" in snapshot);
  const missing = $derived(
    t(history ? "teammateDetail.notRecorded" : "teammateDetail.missing"),
  );
</script>

{#if snapshot}
  {#await names then labels}
    {@const view = teammateDetailView(snapshot, labels)}
    {@const detail = view.detail}
    {@const className = CLASS_MAP[view.classId ?? 0]}
    {@const spec = view.spec && TALENT_STAGE_SPECS[detail.schoolId ?? 0]}
    <article class="detail" class:viewer={!hud} lang={getLocale()}>
      <header>
        {#if className}
          <img
            src={getClassIcon(className, detail)}
            width="38"
            height="38"
            alt=""
          />
        {/if}
        <div class="identity">
          <div class="name">
            {#if hideName}
              <strong
                >{className
                  ? toClassLabel(className)
                  : t("live.player.unknownClass")}</strong
              >
            {:else}
              <strong title={detail.name ?? undefined}
                >{detail.name ||
                  t("monsterOverlay.teammateCd.placeholderName")}</strong
              >
              {#if className}<span>{toClassLabel(className)}</span>{/if}
            {/if}
            {#if spec}<b>{toSpecLabel(spec)}</b>{/if}
          </div>
          <div class="stats">
            <span
              >{t("teammateDetail.power")}
              <b
                >{detail.abilityScore == null
                  ? "—"
                  : formatNumber(detail.abilityScore)}</b
              ></span
            >
            <span
              >{t("settings.matrix.seasonStrength")}
              <b
                >{detail.seasonStrength == null
                  ? "—"
                  : formatNumber(detail.seasonStrength)}</b
              ></span
            >
          </div>
        </div>
        {#if view.seasonName}
          <div class="season">
            {t("teammateDetail.season")} <b>{view.seasonName}</b>
          </div>
        {/if}
      </header>
      <div class="columns">
        <section class="gear">
          <div class="heading">
            <h2>{t("teammateDetail.gear")}</h2>
            <span
              >{detail.equipment.length
                ? t("teammateDetail.statCaps")
                : missing}</span
            >
            <span>{t("teammateDetail.level")}</span>
          </div>
          {#each view.rows as row (row.slot)}
            <div class="gear-row" data-quality={row.quality}>
              <img src={row.icon} alt="" width="32" height="32" />
              <b title={row.name}
                >{row.name ??
                  (!history && detail.equipment.length
                    ? t("teammateDetail.missingItem")
                    : "—")}</b
              >
              <span class="level">{row.level}</span>
              <div class="ratings">
                <span class="part">{row.part}</span>
                {#each row.stats as stat (stat.rating)}
                  <span data-rating={stat.rating}
                    >{t(stat.label)} {stat.maximum}</span
                  >
                {/each}
                {#if row.randomStats}
                  <span>{t("teammateDetail.random")}</span>
                {/if}
              </div>
            </div>
          {/each}
        </section>
        <section class="talents" style:--talent-line={view.spec?.theme.line}>
          <div class="heading">
            <h2>{t("teammateDetail.talents")}</h2>
            {#if view.spec}
              <div class="legend">
                <span><i class="active"></i>{t("teammateDetail.active")}</span>
                <span
                  ><i class="unconfirmed"></i>{t(
                    view.directTalents
                      ? "teammateDetail.inactive"
                      : "teammateDetail.unconfirmed",
                  )}</span
                >
                <span><i class="stat"></i>{t("teammateDetail.attribute")}</span>
              </div>
            {/if}
          </div>
          <div
            class="tree"
            style:--sky={view.spec?.theme.sky}
            style:--glow={view.spec?.theme.glow}
          >
            {#if view.spec}
              <TeammateTalentTree
                tree={view.spec}
                activeIds={view.activeIds}
                directTalents={view.directTalents}
                label={t("teammateDetail.talents")}
              />
            {:else}
              <p>{missing}</p>
            {/if}
          </div>
        </section>
      </div>
      <footer class:compact={detail.seasonId === 5 && view.imprints.length > 0}>
        <section class="fantasies">
          <h2>{t("burst.fantasy")}</h2>
          <div>
            {#each detail.fantasies as fantasy (fantasy.skillId)}
              <span>
                <img
                  src={resolveFantasyIcon(fantasy.skillId).iconPath}
                  alt=""
                  width="32"
                  height="32"
                />
                <b>{resolveFantasyDisplayName(fantasy.skillId)}</b>
                <small
                  >{t("voice.binding.tierRanges.tier", {
                    tier: fantasy.remodelLevel,
                  })}</small
                >
              </span>
            {:else}
              {missing}
            {/each}
          </div>
        </section>
        {#if detail.seasonId !== 5}
          <section class="factors">
            <h2>{t("teammateDetail.factors")}</h2>
            <div>
              {#each view.factors as factor (factor.id)}
                <span
                  class:unsuited={factor.unsuited}
                  title={factor.unsuited
                    ? `${factor.name} · ${t("teammateDetail.unsuited")}`
                    : factor.name}
                >
                  <img src={factor.icon} alt="" width="28" height="28" />
                  {#if factor.grade}<small>G{factor.grade}</small>{/if}
                  {t(factor.label)} X{factor.index}
                  {#if factor.unsuited}
                    <i class="sr-only">{t("teammateDetail.unsuited")}</i>
                  {/if}
                </span>
              {:else}
                {missing}
              {/each}
            </div>
          </section>
        {/if}
        {#if view.imprints.length}
          <PlayerBuildImprints
            groups={view.imprints}
            fullRow={detail.seasonId !== 5}
          />
        {/if}
      </footer>
    </article>
  {/await}
{:else}
  <div class="empty">{t("teammateDetail.missing")}</div>
{/if}

<style>
  .detail,
  .empty {
    --line: #344555;
    --ink: #f5f8fc;
    --teal: #81e7d4;
    background: #121e2b;
    color: #bbcada;
    border: 1px solid #496072;
    border-radius: 12px;
    box-shadow: 0 6px 24px #0006;
    overflow: hidden;
    pointer-events: none;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
  }
  .empty {
    width: fit-content;
    margin: 0 auto;
    padding: 14px 24px;
    color: var(--ink);
  }
  .detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 68px auto minmax(52px, auto);
  }
  .viewer {
    container: player-build / inline-size;
    grid-template-rows: minmax(68px, auto) auto minmax(52px, auto);
    height: auto;
    pointer-events: auto;
    box-shadow: none;
  }
  header,
  footer section,
  .name,
  .stats,
  .heading,
  .legend,
  .legend span,
  footer span {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  header {
    padding: 0 16px;
    background: linear-gradient(105deg, #183a40, #192939 65%);
    border-bottom: 1px solid var(--line);
  }
  .identity,
  .name strong {
    min-width: 0;
  }
  .name strong {
    font-size: 20px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  b,
  strong,
  h2 {
    color: var(--ink);
    font-weight: 600;
  }
  .name b,
  .season b {
    color: var(--teal);
  }
  .name span,
  .name b,
  .season {
    white-space: nowrap;
  }
  .season {
    margin-left: auto;
  }
  .stats {
    margin-top: 6px;
    gap: 20px;
  }
  .stats b,
  .season b {
    margin-left: 4px;
    font-size: 14px;
  }
  .columns,
  footer {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 336px;
    padding: 0 14px;
  }
  .gear,
  .fantasies {
    padding-right: 12px;
  }
  .gear {
    display: grid;
    grid-template-rows: 34px repeat(11, minmax(0, 1fr));
  }
  .heading {
    height: 34px;
    justify-content: space-between;
    font-size: 12px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  .gear-row {
    --quality: #bbcada;
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto;
    grid-template-rows: 17px 16px;
    align-content: center;
    align-items: center;
    column-gap: 9px;
    border-top: 1px solid #ffffff14;
    font-size: 12px;
    white-space: nowrap;
  }
  .gear-row img {
    grid-row: span 2;
    border: 1px solid color-mix(in srgb, var(--quality) 60%, transparent);
    border-radius: 6px;
    background: linear-gradient(
      140deg,
      #1b2734,
      color-mix(in srgb, var(--quality) 40%, #1b2734)
    );
  }
  .gear-row b {
    color: var(--quality);
    font-size: 13px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .gear-row:not(:lang(zh)) b {
    font-size: 12px;
  }
  .level {
    color: var(--ink);
  }
  .ratings {
    grid-column: 2 / -1;
    display: flex;
    gap: 9px;
  }
  .part {
    min-width: 36px;
  }
  .part:lang(en) {
    min-width: 68px;
  }
  .ratings [data-rating] {
    min-width: 74px;
  }
  [data-rating="11112"] {
    color: #ff9999;
  }
  [data-rating="11122"] {
    color: #f9d875;
  }
  [data-rating="11132"] {
    color: #c9adff;
  }
  [data-rating="11142"] {
    color: #8ac4fb;
  }
  [data-rating="11152"] {
    color: #72e2b0;
  }
  [data-quality="1"] {
    --quality: #94e8b9;
  }
  .detail :global([data-quality="2"]) {
    --quality: #8acaff;
  }
  .detail :global([data-quality="3"]) {
    --quality: #d8baff;
  }
  .detail :global([data-quality="4"]) {
    --quality: #ffd275;
  }
  .detail :global([data-quality="5"]) {
    --quality: #ff9984;
  }
  .talents,
  .factors {
    border-left: 1px solid var(--line);
    padding-left: 12px;
  }
  .legend span {
    gap: 5px;
  }
  .legend i {
    width: 13px;
    height: 13px;
    border-radius: 50%;
  }
  .active,
  .unconfirmed {
    background: color-mix(in srgb, var(--talent-line) 40%, #121e2b);
    border: 1px solid var(--talent-line);
  }
  .unconfirmed {
    opacity: 0.4;
  }
  .legend .stat {
    width: 9px;
    height: 9px;
    border: 1px solid #95acbf;
  }
  .tree {
    display: grid;
    place-items: center;
    margin: 0 -14px 0 -12px;
    height: 444px;
    background: radial-gradient(
      ellipse 100% 105% at 50% 107%,
      var(--glow),
      var(--sky)
    );
  }
  footer {
    border-top: 1px solid var(--line);
    background: #192939;
    font-size: 12px;
    white-space: nowrap;
  }
  footer section {
    min-height: 51px;
  }
  .fantasies:only-child {
    grid-column: 1 / -1;
  }
  .fantasies div {
    flex: 1;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .fantasies span {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr);
    column-gap: 6px;
    row-gap: 2px;
    align-content: center;
  }
  .fantasies img {
    grid-row: span 2;
  }
  .fantasies b {
    font-weight: 500;
    white-space: normal;
    overflow-wrap: anywhere;
    line-height: 1.2;
  }
  .fantasies h2:lang(en) {
    width: 56px;
    white-space: normal;
  }
  .fantasies h2:lang(ja) {
    font-size: 13px;
  }
  .fantasies b:lang(en),
  .fantasies b:lang(ja),
  .fantasies small {
    font-size: 11px;
  }
  footer.compact {
    display: flex;
    flex-wrap: wrap;
    column-gap: 14px;
  }
  .compact .fantasies {
    flex: 1 1 max-content;
    min-width: min(216px, 100%);
    max-width: 100%;
    gap: 8px;
    padding-right: 10px;
  }
  .compact .fantasies h2 {
    flex: none;
    font-size: 13px;
  }
  .compact .fantasies h2:lang(zh) {
    width: 2em;
    white-space: normal;
  }
  .compact .fantasies div {
    min-width: 0;
    grid-auto-columns: auto;
    justify-content: space-around;
    gap: 6px;
  }
  .compact .fantasies span {
    grid-template-columns: auto auto;
    gap: 3px 5px;
    justify-content: center;
    align-items: center;
  }
  .compact .fantasies img {
    grid-row: 1;
    justify-self: end;
    width: 24px;
    height: 24px;
  }
  .compact .fantasies b {
    grid-column: 1 / -1;
    grid-row: 2;
    text-align: center;
  }
  .factors div {
    display: flex;
    flex: 1;
  }
  .factors span {
    position: relative;
    width: 20%;
    flex-direction: column;
    gap: 1px;
    font-size: 11px;
    color: var(--ink);
  }
  .factors small {
    position: absolute;
    top: 14px;
    left: calc(50% + 3px);
    font-size: 10px;
    font-weight: 600;
    background: #0f172a;
    padding: 1px 3px;
    border-radius: 4px;
    color: var(--teal);
  }
  .unsuited img {
    filter: grayscale(1);
    opacity: 0.6;
  }
  .unsuited small {
    color: #ffbe7f;
  }
  .unsuited::before {
    content: "";
    position: absolute;
    top: 13px;
    width: 26px;
    height: 2px;
    transform: rotate(-45deg);
    background: #ffbe7f;
    z-index: 1;
  }
  @container player-build (width < 710px) {
    header {
      display: grid;
      grid-template-columns: 38px minmax(0, 1fr);
      row-gap: 6px;
      padding-block: 10px;
    }
    .identity,
    .season {
      grid-column: 2;
      margin-left: 0;
    }
    .columns,
    footer {
      grid-template-columns: minmax(0, 1fr);
    }
    footer.compact {
      display: grid;
    }
    .gear,
    .fantasies {
      padding-right: 0;
    }
    .gear-row {
      min-height: 40px;
    }
    .talents,
    .factors {
      padding-left: 0;
      border-left: none;
      border-top: 1px solid var(--line);
    }
    .tree {
      margin-left: -14px;
    }
    footer section {
      min-height: 56px;
    }
  }
</style>
