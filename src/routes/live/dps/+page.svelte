<script lang="ts">
  import { goto } from "$app/navigation";
  import { SETTINGS } from "$lib/settings-store";
  import { liveView } from "$lib/stores/live-view-source.svelte";
  import { computePlayerRows } from "$lib/live-derived";
  import { collectForbiddenDamageIds } from "$lib/challenge-watch";
  import DpsPlayerTable from "../meter-table/DpsPlayerTable.svelte";
  import HistoryTargetStrip from "../history-target-strip.svelte";
  const liveData = $derived(liveView.combat);
  const forbiddenIds = $derived(
    collectForbiddenDamageIds(SETTINGS.challengeWatch.state.groups),
  );
  const rows = $derived(
    liveData ? computePlayerRows(liveData, "dps", forbiddenIds) : [],
  );
</script>

<HistoryTargetStrip />
<DpsPlayerTable
  {rows}
  localPlayerUuid={liveData?.localPlayerUuid}
  onrowclick={(row) => goto("/live/dps/skills?entityUuid=" + row.entityUuid)}
/>
