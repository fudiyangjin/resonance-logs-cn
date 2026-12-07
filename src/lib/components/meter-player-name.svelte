<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import getDisplayName, { type Player } from "$lib/name-display";
  import type { meterGeneral } from "$lib/meter-display-settings";
  let {
    player,
    local,
    general,
  }: {
    player: Player;
    local: boolean;
    general: Pick<
      ReturnType<typeof meterGeneral>,
      "showYourName" | "showOthersName"
    >;
  } = $props();
  const name = $derived(
    getDisplayName({
      player,
      isLocalPlayer: local,
      showYourNameSetting: general.showYourName,
      showOthersNameSetting: general.showOthersName,
    }),
  );
</script>

<span class="truncate">{name || t("live.table.player")}</span>
