<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import type { ImprintGroup } from "./teammate-detail";

  let { groups, fullRow }: { groups: ImprintGroup[]; fullRow: boolean } =
    $props();
  const columns = $derived(
    Math.min(groups.length, fullRow ? 3 : groups.length > 8 ? 5 : 4),
  );
</script>

<section class="imprints" class:full-row={fullRow}>
  <h2>{t("teammateDetail.imprints")}</h2>
  <ul style:--columns={columns}>
    {#each groups as group (group.groupId)}
      <li>
        <span>{group.name}</span>
        {#each group.qualities as item (item.quality)}
          <b data-quality={item.quality} title={t(item.label)}
            ><span class="sr-only">{t(item.label)}</span>×{item.count}</b
          >
        {/each}
      </li>
    {/each}
  </ul>
</section>

<style>
  .imprints {
    /* The natural width of all columns decides whether the S5 footer
       fits beside the fantasies. Only wrap text after taking a full row. */
    flex: 1 1 max-content;
    min-width: 0;
    display: flex;
    gap: 7px;
    align-items: center;
    padding: 4px 14px 4px 8px;
    margin-inline: -14px;
    background: #121e2b;
    border-left: 1px solid var(--line);
    color: var(--ink);
    white-space: normal;
  }
  .full-row {
    grid-column: 1 / -1;
    border-left: none;
    border-top: 1px solid var(--line);
    padding-left: 14px;
  }
  h2 {
    font-weight: 600;
    font-size: 13px;
    flex: none;
  }
  ul {
    flex: 1 1 auto;
    min-width: 0;
    display: grid;
    grid-template-columns: repeat(
      min(var(--columns), var(--limit, 5)),
      minmax(min-content, auto)
    );
    gap: 2px 6px;
    line-height: 18px;
  }
  li {
    display: flex;
    gap: 0 4px;
    align-items: baseline;
    flex-wrap: wrap;
    overflow-wrap: anywhere;
  }
  b {
    font-size: 11px;
    font-weight: 600;
    color: var(--quality);
    white-space: nowrap;
  }
  b::before {
    content: "";
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-right: 2px;
    vertical-align: 0.06em;
    border-radius: 50%;
    background: var(--quality);
    forced-color-adjust: none;
  }
  @container player-build (width < 710px) {
    .imprints {
      --limit: 3;
      grid-column: 1 / -1;
      border-left: none;
      border-top: 1px solid var(--line);
      padding-left: 14px;
    }
  }
  @container player-build (560px <= width < 710px) {
    .imprints:lang(zh) {
      --limit: 5;
    }
  }
  @container player-build (460px <= width < 560px) {
    .imprints:lang(zh) {
      --limit: 4;
    }
  }
  @container player-build (width < 390px) {
    .imprints {
      --limit: 2;
    }
  }
  @container player-build (width < 300px) {
    .imprints {
      --limit: 1;
    }
  }
</style>
