<script lang="ts">
  /**
   * @file Live-window wrapper: reads one player's equipped fantasies (or the
   * viewed history encounter's recorded casts) and renders the shared icon
   * row.
   */
  import FantasyCastIcons from "$lib/components/fantasy-cast-icons.svelte";
  import {
    loadoutCastDisplays,
    type FantasyCastDisplay,
  } from "$lib/fantasy-icons";
  import { SETTINGS } from "$lib/settings-store";
  import { liveFantasyStore } from "$lib/stores/live-topics.svelte";
  import { liveView } from "$lib/stores/live-view-source.svelte";

  let { entityUuid, size = 16 }: { entityUuid: string; size?: number } =
    $props();

  const showFantasyCastIcons = $derived(
    SETTINGS.live.general.state.showFantasyCastIcons === true,
  );
  const casts = $derived.by((): FantasyCastDisplay[] => {
    if (!showFantasyCastIcons) return [];

    const history = liveView.history;
    if (history) return history.fantasyCasts.get(entityUuid) ?? [];

    return loadoutCastDisplays(
      liveFantasyStore.data?.loadouts.find(
        (loadout) => loadout.entityUuid === entityUuid,
      ),
    );
  });
</script>

<FantasyCastIcons {casts} {size} />
