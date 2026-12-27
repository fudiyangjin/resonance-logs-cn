# History

**{{ui:routes.tools.dps}} → {{ui:routes.dps.history}}** stores every automatically split fight so you can open and review it at any time.

While reviewing a fight in the live window, choose **{{ui:dps.config.openReview}}** to open the same fight in the main window. The live window keeps its place and can still step between fights or return to live combat.

![History](../../../shared/img/dps/dps_3.png)

## View history in the live window

You can open history directly from the live window without returning to the main window:

1. Turn on **Show History Button** under **{{ui:routes.dps.settings}} → {{ui:dps.config.live}} → {{ui:themes.header.title}}**.
2. Click the History button in the live window header. Search by scene, Boss, player, or UID, or use the quick filters for the current scene, current Boss, today, and favorites.
3. Select a record. The DPS, HEAL, TANKED, and DEATH pages in the live window switch to that fight; use the banner at the top to move to an older or newer record, or return to live data.

![Viewing history in the live window](../../../shared/img/changelog/v0.2.6_1.en-US.png)

The DPS and skill pages in live history include a target filter for damage against one target. If a new fight starts while you are viewing history, the banner shows **In combat** and stays on the selected record; live controls such as Reset and Pause are temporarily hidden.

![Skill details of a history record in the live window](../../../shared/img/changelog/v0.2.6_2.en-US.png)

The **{{ui:live.history.banner.coverage}}** button in the banner opens the coverage page of this fight: pick a player in the **{{ui:live.coverage.playersLabel}}** strip to see the coverage and trigger count of each watched Buff. Switching to an older / newer fight keeps you on the coverage page, and pressing the button again returns to the meter tab you came from. Only Buffs watched in [Buff Coverage](../monitor/buff-coverage.md) have data; for the full walkthrough see [Example: check a history fight's Buff coverage in the live window](./examples/live-buff-coverage.md).

![Buff coverage of a history fight in the live window](../../../shared/img/dps/live_coverage_2.en-US.png)

### View a saved build on the game overlay

While reviewing a fight, click a player's class icon in the **{{ui:live.tabs.dps}}**, **{{ui:live.tabs.heal}}**, or **{{ui:live.tabs.tanked}}** table to see their build for that fight. Click another player's icon to switch. For **{{ui:history.build.recent}}**, choose **{{ui:dps.config.openReview}}** in the banner first.

At least one game overlay (HUD) layer must be visible, with the layout editor closed. The player must have a visible class icon and a build recorded for this fight. Otherwise, clicking the icon opens the usual details page.

The card uses the [position and scale of the teammate details beside the team panel](../monster/teammate-cd.md). You can view it while solo or with teammate cooldowns turned off. If the position is unavailable, the card appears in the center of the HUD's base display.

The card stays open when you switch back to the game. Live teammate inspection with Alt or a custom shortcut is paused until you close the card.

- Click the same icon again, right-click inside the live window, or press Esc while the live window has focus to close the card.
- The card closes automatically when you leave the player table, switch fights, return to live data, open **{{ui:hudEdit.open}}**, or hide or minimize the live window or HUD.

## History list

- **Filter**: filter by **{{ui:history.list.filters.favorite}}**, Boss, player, or encounter; click **{{ui:history.list.filters.favoriteOnly}}** to show only favorites.
- **Bulk delete**: select several entries and click **{{ui:history.list.actions.delete}}**. Deletion cannot be undone.
- **Pagination**: set the number of rows per page at the bottom.

> [!NOTE]
> The default is **200 non-favorite records**. You can change it to 1–2000 under [App Settings → History](../app/README.md#history). Older records are automatically cleaned up by time on the next launch. **Add to favorites** to keep important records from being cleaned up.

## Player builds

Search the main window by player name or UID and select **{{ui:history.build.recent}}**. Check the distribution and UID when names match. Select a build and expand **{{ui:history.build.encounters}}** to open a fight. In a fight, select a player's name to see skills. Select their class icon to see their equipment when they first dealt damage, healed or took damage.

Only you and teammates who participated are recorded. Your own build uses synced specialization nodes and equipped factors when available. Teammates show confirmed information only. Later changes never overwrite the snapshot. Fights missing sync data remain accessible individually and do not count toward recent builds. Builds are kept or removed with the local fight history. Older fights cannot be backfilled.

S4 and S5 build cards show identified imprints. Once your imprints have fully synced, changing an effect, quality or count creates a separate recent build. Swapping slots alone keeps the same build. Teammate imprints show only the effects detected in that fight and do not affect grouping. Each group shows its most recent fight.

Older records without imprint data remain available and may appear separately from builds with a full imprint record.

![Recent builds with sample data](../../../shared/img/dps/player-build-history.en-US.png)

## Fight details

Click any entry to open its details. There are four tabs at the top: **{{ui:history.detail.tabs.damage}}**, **{{ui:history.detail.tabs.tanked}}**, **{{ui:history.detail.tabs.healing}}**, **{{ui:history.detail.tabs.death}}**.

Actions in the top-right corner:

| Button                                        | Purpose                                                          |
| --------------------------------------------- | ---------------------------------------------------------------- |
| **{{ui:history.detail.actions.addFavorite}}** | Favorite this fight so you can filter for it quickly in the list |
| **Edit note**                                 | Add a note to identify this fight in the history list            |
| **Open on website**                           | View this fight on resonance-logs.com                            |
| **Delete**                                    | Delete this record                                               |

Click a player to see their skill breakdown (including max / min / average damage), plus a split by **Damage target / Healing target / Damage source**, e.g. to check whether your damage went into the Boss or into adds.

## Timeline

The timeline starts expanded. To focus on the tables, click **{{ui:history.timeline.collapse}}** to the right of **{{ui:burst.overview}}** and **{{ui:burst.title}}**. Click **{{ui:history.timeline.expand}}** in the same spot to bring it back.

The overview and player details share this setting. The app remembers it across fights, loadout changes and restarts. You can still open **{{ui:burst.title}}** and the **{{ui:history.buffCoverage.title}}** when the timeline is collapsed.

The **{{ui:history.timeline.title}}** on the details page lays out the whole fight over time:

- **Curves**: **{{ui:history.timeline.series.instant}}** shows the moment-to-moment ups and downs of output, and **{{ui:history.timeline.series.average}}** shows the overall trend; you can choose which teammates' curves to display.
- **Lanes**: the **{{ui:history.timeline.lanes.boss}}** lane shows Boss skills, and the **{{ui:history.timeline.lanes.team}}** lane shows teammates' key skills and Fantasy casts.

![History timeline](../../../shared/img/changelog/v0.2.1_2.png)

Controls: **drag** to select a time range · **Shift + drag** to pan · **scroll wheel** to zoom · **double-click** to reset · drag the bottom edge to adjust the height.

After you select a time range, the damage stats on the page are **recalculated for the selection only**; click **{{ui:history.timeline.selection.zoomToRange}}** to zoom in on it.

Click **{{ui:history.timeline.collapseAndClear}}** to restore **full-fight stats** while keeping the current player, target and stats tab. Expanding the timeline again shows the whole fight.

## Burst review

Open **{{ui:burst.title}}** in the timeline header. Choose a sustained cast, a buff or a Battle Imagine as the source, then select a round. Buffs can be your own or a teammate's; teammates' buffs are grouped by spec (for example Concerto). An Imagine round lasts the number of seconds you set, remembered per Imagine.

For example, to see how the party performed during Mechanical Power, choose **Buff · You → Mechanical Power** as the source; each Mechanical Power is one round.

- **{{ui:burst.coverage}}**: every recorded buff present in the round, grouped by owner (you first, then teammates by spec). Each row shows the buff name, a fill bar and its **time coverage across the whole round**; the bar's length is the coverage, not a position in time. Within an owner, the highest coverage comes first.
- The player table counts the whole round. It compares everyone on the history damage board over the same window and target, using the same columns as the regular DPS table (including damage share). For a cast, a round runs from activation to completion. Select any player to inspect their skill breakdown for the round, then return to the round's player table.
- **{{ui:burst.round}}**: the picker shows each round's start time and length. Rounds marked * are partial: no end was recorded, or the encounter ended first.
- Your source is remembered per spec, and Imagine lengths per Imagine, across encounters and restarts; a source an encounter did not record falls back to the first one. Whether you last viewed Overview or the burst review is remembered too.
- A teammate's buff is remembered as "the party's player of this spec", so it carries over to other parties. With several players of that spec, the buff counts while any of them has it. Only teammates on the damage board count; bystanders are ignored.

**{{ui:burst.coverage}}** starts expanded. Click the heading to collapse or expand it. The heading still shows the number of buff entries for the round when collapsed. The app remembers this choice separately from the timeline and the **{{ui:history.buffCoverage.title}}** in the overview, even when you switch rounds, inspect a player's skills, open another fight or restart the app.

### What is recorded

Choose what is recorded under [App Settings → History](../app/README.md#history); **{{ui:burst.recordSettings}}** in the review panel links there. These settings are global: they do not change with loadouts or skill monitor profiles, and apply only to fights recorded afterwards.

- **Sustained casts**: add them by class. Frost Ray and Infusion are included by default, and recording works with the damage overlay closed. A round runs from activation to completion and may include queued waiting time. When the same skill is cast again before completing, each completion belongs to the earliest unfinished cast. Rounds without a recorded completion are marked as partial.
- **Buffs**: three sets of buffs are recorded on you and every visible player:
  - the built-in list: Concerto tiers 2 and 3 and Battle Imagine buffs, always recorded and not counted toward the limit;
  - the "Recorded buffs" list (up to 64);
  - the active skill monitor profile's [Buff Coverage](../monitor/buff-coverage.md) watch list (not while that profile is disabled).

  Gaps appear while a teammate is out of sync range.

## Buff coverage

If you have configured a watch list in [Buff Coverage](../monitor/buff-coverage.md), the history details additionally show:

- **{{ui:history.timeline.buff.title}}** rows: click **{{ui:history.timeline.buff.title}}** in the timeline header to expand it (collapsed by default) and list when each of your Buffs was active, between the skill lanes and the curve, with its coverage on the left; tick other players in the **{{ui:history.timeline.buff.players}}** picker next to it (you are listed first, and it is independent of the teammate lane picker). Switch grouping between **{{ui:history.timeline.buff.groupByPlayer}}** and **{{ui:history.timeline.buff.groupByBuff}}**; gray hatching marks inactive combat time that coverage does not count. Hover, drag-select, and zoom work the same as on the lanes above;
- **{{ui:history.buffCoverage.title}}**: one row per Buff, with each player's coverage and trigger count calculated over active combat time.

![Buff coverage timeline](../../../shared/img/changelog/v0.2.3_2.png)

![Buff coverage summary](../../../shared/img/changelog/v0.2.3_3.png)

> [!NOTE]
> Coverage data has been recorded since v0.2.3; older history records don't include it.

For the full workflow from setting up the list to reviewing a fight, see [Example: Review your team's boost coverage](../monitor/examples/buff-coverage.md).

## History page display settings

Lane height, curve height, the instant DPS window, and the history table columns are all set under **{{ui:routes.dps.settings}} → {{ui:dps.config.history}}**; see [Display Settings](./settings.md#history).

## Examples

- [Find DPS gaps with the timeline](./examples/timeline-gaps.md)
- [Check a history fight's Buff coverage in the live window](./examples/live-buff-coverage.md)
