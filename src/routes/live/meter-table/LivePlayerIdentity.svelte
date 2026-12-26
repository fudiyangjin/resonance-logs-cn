<!--
  The player cell of a live table: class icon, power badge, name, challenge
  warning and fantasy casts. Full rows put the power in front of the name;
  compact rows use the small badge after it.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { PlayerRow } from "$lib/api";
  import AbbreviatedNumber from "$lib/components/abbreviated-number.svelte";
  import ChallengeWarningIcon from "$lib/components/ChallengeWarningIcon.svelte";
  import LivePlayerPowerBadge from "$lib/components/live-player-power-badge.svelte";
  import { formatClassSpecLabel } from "$lib/class-labels";
  import { t } from "$lib/i18n/index.svelte";
  import { liveBuildTarget } from "$lib/live-meter-table";
  import PlayerName from "$lib/components/meter-player-name.svelte";
  import { meterAppearance, meterTableStyle } from "$lib/meter-drafts.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import { liveBuild } from "$lib/stores/live-build.svelte";
  import { liveView } from "$lib/stores/live-view-source.svelte";
  import { getClassIcon, tooltip } from "$lib/utils.svelte";
  import FantasyCastIcons from "../fantasy-cast-icons.svelte";

  interface Props {
    player: PlayerRow;
    className: string;
    isLocalPlayer: boolean;
    compact: boolean;
    preview: boolean;
    rowButton: Snippet<[Snippet]>;
  }

  let { player, className, isLocalPlayer, compact, preview, rowButton }: Props =
    $props();

  const general = $derived(SETTINGS.live.general.state);
  const tableSettings = meterTableStyle();
  const appearance = meterAppearance();
  const colors = $derived(appearance().themeColors);
  const classLabel = $derived(
    formatClassSpecLabel(player.className, player.classSpecName) ||
      t("live.player.unknownClass"),
  );
  const iconSize = $derived(tableSettings.playerIconSize);
  const classIcon = $derived(getClassIcon(className, player));
  // Switching between the image and the button can remove a hovered icon
  // before Tippy's delay expires. Its leave handler releases the pending
  // document listener, which destroy() alone only does after the tip opens.
  function iconTooltip(label: () => string): Attachment {
    return (element) => {
      const detach = tooltip(label)(element);
      return () => {
        element.dispatchEvent(new Event("mouseleave"));
        detach?.();
      };
    };
  }

  const target = $derived(
    !preview && liveBuild.available
      ? liveBuildTarget(
          liveView.history,
          player.displayUid,
          className,
          iconSize,
          isLocalPlayer ? general.showYourName : general.showOthersName,
        )
      : null,
  );
  const showAbilityScore = $derived(
    player.abilityScore > 0 &&
      (isLocalPlayer
        ? general.showYourAbilityScore
        : general.showOthersAbilityScore),
  );
  const showSeasonStrength = $derived(
    player.seasonStrength > 0 &&
      (isLocalPlayer
        ? general.showYourSeasonStrength
        : general.showOthersSeasonStrength),
  );
</script>

{#if target}
  {@const selected =
    liveBuild.selected?.encounterId === target.encounterId &&
    liveBuild.selected.uid === target.uid}
  {@const label = t(selected ? "history.build.close" : "history.build.view", {
    class: classLabel,
  })}
  <button
    type="button"
    class="hover:bg-primary/15 hover:ring-primary/50 focus-visible:outline-ring aria-pressed:bg-primary/20 aria-pressed:ring-primary -m-1 shrink-0 cursor-pointer rounded-md p-1 transition-colors hover:ring-1 focus-visible:outline-2 aria-pressed:ring-2"
    aria-label={label}
    aria-pressed={selected}
    {@attach iconTooltip(() => label)}
    onclick={(event) => {
      event.stopPropagation();
      event.currentTarget.dispatchEvent(new Event("mouseleave"));
      liveBuild.toggle(target);
    }}
  >
    <img
      style="width: {iconSize}px; height: {iconSize}px;"
      class="object-contain"
      src={classIcon}
      alt=""
    />
  </button>
{/if}
{@render rowButton(identity)}

{#snippet identity()}
  {#if !target}
    <img
      style="width: {iconSize}px; height: {iconSize}px;"
      class="shrink-0 object-contain"
      src={classIcon}
      alt={t("live.table.classIconAlt")}
      {@attach iconTooltip(() => classLabel)}
    />
  {/if}
  {#if compact}
    <div class="flex min-w-0 flex-1 items-center gap-1">
      <span class="min-w-0 truncate font-medium"
        ><PlayerName {player} local={isLocalPlayer} {general} /></span
      >
      {#if player.forbiddenHit}
        <ChallengeWarningIcon hits={player.forbiddenHits} />
      {/if}
      <LivePlayerPowerBadge
        abilityScore={player.abilityScore}
        seasonStrength={player.seasonStrength}
        {isLocalPlayer}
        suffixFontSize={tableSettings.abbreviatedFontSize}
        suffixColor={colors.tableAbbreviatedColor}
        textColor={colors.tableTextColor}
      />
      <FantasyCastIcons
        entityUuid={player.entityUuid}
        size={tableSettings.playerIconSize}
      />
    </div>
  {:else}
    {#if showAbilityScore || showSeasonStrength}
      <span class="inline-flex items-center gap-0 tabular-nums">
        {#if showAbilityScore}
          {#if general.shortenAbilityScore}
            <AbbreviatedNumber
              num={player.abilityScore}
              decimalPlaces={general.abbreviatedDecimalPlaces}
              abbreviationStyle={general.abbreviationStyle}
              suffixFontSize={tableSettings.abbreviatedFontSize}
              suffixColor={colors.tableAbbreviatedColor}
            />
          {:else}
            <span>{player.abilityScore}</span>
          {/if}
        {/if}
        {#if showSeasonStrength}
          <span>({player.seasonStrength})</span>
        {/if}
      </span>
    {/if}
    <span class="truncate font-medium"
      ><PlayerName {player} local={isLocalPlayer} {general} /></span
    >
    {#if player.forbiddenHit}
      <ChallengeWarningIcon hits={player.forbiddenHits} />
    {/if}
    <FantasyCastIcons
      entityUuid={player.entityUuid}
      size={tableSettings.playerIconSize}
    />
  {/if}
{/snippet}
