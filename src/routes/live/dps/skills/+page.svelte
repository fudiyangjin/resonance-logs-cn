<script lang="ts">
 import {page} from "$app/state";
 import {liveView} from "$lib/stores/live-view-source.svelte";
 import {ipcNumber} from "$lib/ipc-decimal";
 import DpsSkillTable from "../../meter-table/DpsSkillTable.svelte";
 import HistoryTargetStrip from "../../history-target-strip.svelte";
 const entityUuid=$derived(page.url.searchParams.get("entityUuid"));
 const combat=$derived(liveView.combat);
 const entity=$derived(combat?.entities.find(e=>e.entityUuid===entityUuid));
</script>
<svelte:window oncontextmenu={() => window.history.back()} />
<HistoryTargetStrip/>
<DpsSkillTable {entity} elapsedSecs={ipcNumber(combat?.damageElapsedMs)/1000} local={entityUuid===combat?.localPlayerUuid}/>
