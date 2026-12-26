# Display Settings

Open **{{ui:routes.tools.dps}} → {{ui:routes.dps.settings}}** and choose a page.

- **{{ui:dps.config.rules}}** — Excluded targets, dummy duration and target locking apply to subsequent combat. Recording and retention are in App Settings.
- **{{ui:dps.config.live}}** — Set the columns, names and units used in combat and while reviewing a fight in the live window. Compact mode shows total, DPS or TDPS, and share. Switch to the full table to edit columns. Your selection and order are retained.
- **{{ui:dps.config.history}}** — Choose the main window’s history columns, player names, number format and timeline independently of the live window. Expand the death replay columns in either window’s display settings. Edits apply to both windows.
- **{{ui:dps.config.appearance}}** — Preview colors and sizes in their respective tabs. Review the recommended style before applying it. Both windows share class colors and row highlights.

The profile picker lists the loadouts that use the current DPS profile. Copy the profile for the current loadout before making changes that should only apply there.

> [!NOTE]
> These settings are stored in the **DPS settings profile**, and are switched and exported along with the [loadout](../app/loadouts.md). App-level settings such as packet capture, shortcuts, and logs have moved to [App Settings](../app/README.md).

Select the entire loadout in Share and choose **{{ui:share.publish.exportLegacy}}** to create a file for 0.3.1. Use the normal share file for partial shares and newer assets.

## Live

### General settings

| Setting | Description |
| --- | --- |
| **{{ui:settings.common.name.your}}** / **{{ui:settings.common.name.others}}** | Show the name, class, Name - Class, Name - Spec, or hide it (commonly used when recording videos) |
| **Ability Score / Season Strength** | Whether to show your and others' scores next to names |
| **Scale to Top** | Whether bar length is relative to the top performer or to the total |
| **Shorten values** | Whether DPS / TPS / Ability Score are abbreviated |
| **{{ui:settings.common.abbreviationStyle}}** | {{ui:settings.common.abbreviationStyle.western}} or {{ui:settings.common.abbreviationStyle.cn}} |
| **{{ui:settings.common.decimalPlaces}}** | 1–4 digits |
| **{{ui:settings.live.fantasyCastIcons}}** | Show the 2 equipped Fantasy icons next to player names; hover to see the remodel stage |
| **{{ui:settings.live.refreshRate}}** | 50–2000 ms; lower is smoother but uses more CPU |

### Columns

**{{ui:settings.common.columns.dpsPlayers}}**, **{{ui:settings.common.columns.dpsSkills}}**, healing, damage taken, and **{{ui:settings.common.columns.deathReplay}}** each have their own column configuration:

- Toggles control whether a column is shown;
- Arrows change the column order;
- You can enter a **custom header**; leave it empty to use the default column name.

Death replay columns are shared between Live and History.

### Training dummy

| Setting | Description |
| --- | --- |
| **{{ui:settings.live.trainingWindow}}** | The timer starts when a target is locked. The default is 3:03 (183 seconds). |
| **{{ui:settings.live.trainingLockPolicy}}** | **{{ui:settings.live.trainingLockPolicy.eliteDummies}}** limits the choice to training ground dummies 115 and 122. With **{{ui:settings.live.trainingLockPolicy.firstMonster}}**, any monster outside the exclusion list is eligible. |

Both modes use only the first packet in which you or your summons deal damage to an eligible target. If that packet contains hits on several eligible targets, the meter locks onto the one closest to your character, using horizontal distance on the X/Z plane. Only damage to that target counts for the rest of the round, even if you move or switch targets.

Targets with a known distance take priority. If several targets tie for the shortest distance or all distances are unknown, hit order in the packet breaks the tie.

For the training dummy workflow, see [Example: Test a 3-minute rotation with training dummy mode](./examples/dummy-rotation.md).

### Excluded targets

Damage dealt to monsters in **{{ui:settings.live.excludedMonsters}}** is omitted from DPS stats and history. Hitting only these monsters will not start an encounter. Both training modes ignore them when choosing a target.

- **{{ui:settings.live.excludedMonsters.presets}}**: add with one click. The built-in entry is **{{ui:settings.live.excludedMonsters.preset.relayDummy}}** (#3000090): this battle imagine places a hostile dummy that passes part of the damage it takes on to nearby monsters, so hitting the dummy itself is not real output. The damage it passes on still counts for the summoner and shows in the skill list as the dummy passive.
- **{{ui:settings.live.excludedMonsters.searchTitle}}**: search by name or monster ID and click to add; a numeric ID missing from the tables can be added directly.
- Click an excluded monster to remove it.

> [!NOTE]
> The damage-number overlay and counters are unaffected and still show and count these hits. Changes apply to later hits only; saved history records do not change.

## History

Main window review has its own names, number formats, columns and timeline settings.

| Setting | Description |
| --- | --- |
| **{{ui:settings.history.timeline.laneH}}** | Height of each lane |
| **{{ui:settings.history.timeline.curveH}}** | Height of the DPS curve area |
| **{{ui:settings.history.timeline.instantWindow}}** | How many recent seconds the instant DPS curve averages over |
| **{{ui:settings.history.fantasyCastIcons}}** | Show the 2 Fantasies most recently cast during the whole fight next to player names |

## Examples

- [Customize displayed columns in tables](./examples/table-columns.md)
