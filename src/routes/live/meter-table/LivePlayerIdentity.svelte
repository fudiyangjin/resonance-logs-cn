<!--
  The player cell of a live table: class icon, power badge, name, challenge
  warning and fantasy casts. Full rows put the power in front of the name;
  compact rows use the small badge after it.
-->
<script lang="ts">
  import type { PlayerRow } from "$lib/api";
  import AbbreviatedNumber from "$lib/components/abbreviated-number.svelte";
  import ChallengeWarningIcon from "$lib/components/ChallengeWarningIcon.svelte";
  import LivePlayerPowerBadge from "$lib/components/live-player-power-badge.svelte";
  import { formatClassSpecLabel } from "$lib/class-labels";
  import { t } from "$lib/i18n/index.svelte";
  import { revealedClassName } from "$lib/live-meter-table";
  import getDisplayName from "$lib/name-display";
  import { SETTINGS } from "$lib/settings-store";
  import { getClassIcon, tooltip } from "$lib/utils.svelte";
  import FantasyCastIcons from "../fantasy-cast-icons.svelte";

  interface Props {
    player: PlayerRow;
    isLocalPlayer: boolean;
    compact: boolean;
  }

  let { player, isLocalPlayer, compact }: Props = $props();

  const general = $derived(SETTINGS.live.general.state);
  const tableSettings = $derived(SETTINGS.live.tableCustomization.state);
  const colors = $derived(SETTINGS.live.appearance.state.themeColors);
  const displayName = $derived(
    getDisplayName({
      player: {
        entityUuid: player.entityUuid,
        displayUid: player.displayUid,
        name: player.name,
        className: player.className,
        classSpecName: player.classSpecName,
      },
      showYourNameSetting: general.showYourName,
      showOthersNameSetting: general.showOthersName,
      isLocalPlayer,
    }),
  );
  const className = $derived(
    revealedClassName(
      player.className,
      isLocalPlayer,
      general.showYourName,
      general.showOthersName,
    ),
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

<img
  style="width: {tableSettings.playerIconSize}px; height: {tableSettings.playerIconSize}px;"
  class="shrink-0 object-contain"
  src={getClassIcon(className)}
  alt={t("live.table.classIconAlt")}
  {@attach tooltip(
    () =>
      formatClassSpecLabel(player.className, player.classSpecName) ||
      t("live.player.unknownClass"),
  )}
/>
{#if compact}
  <div class="flex min-w-0 flex-1 items-center gap-1">
    <span
      class="min-w-0 truncate font-medium"
      style="color: {colors.tableTextColor};"
      >{displayName || `#${player.displayUid}`}</span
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
    <span
      class="inline-flex items-center gap-0 tabular-nums"
      style="color: {colors.tableTextColor};"
    >
      {#if showAbilityScore}
        {#if general.shortenAbilityScore}
          <AbbreviatedNumber
            num={player.abilityScore}
            suffixFontSize={tableSettings.abbreviatedFontSize}
            suffixColor={colors.tableAbbreviatedColor}
          />
        {:else}
          <span>{player.abilityScore}</span>
        {/if}
      {/if}
      {#if showSeasonStrength}
        <span class="tabular-nums" style="color: {colors.tableTextColor};"
          >({player.seasonStrength})</span
        >
      {/if}
    </span>
  {/if}
  <span class="truncate font-medium" style="color: {colors.tableTextColor};"
    >{displayName || `#${player.displayUid}`}</span
  >
  {#if player.forbiddenHit}
    <ChallengeWarningIcon hits={player.forbiddenHits} />
  {/if}
  <FantasyCastIcons
    entityUuid={player.entityUuid}
    size={tableSettings.playerIconSize}
  />
{/if}
