# Teammate Buffs

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.teammate}}** shows the monitored Buffs on each teammate. Useful for shot-callers and supports who want to confirm the party's buffs are still up.

The default **{{ui:monsterMonitor.teammate.layout.matrix}}** makes it easy to see who is missing a Buff. The panel keeps room for a column per monitored Buff, so the frame you see while editing the layout is the room it takes in combat, and however many columns show, the overlay does not resize; with a background on, the background only covers the columns shown. Choose **{{ui:monsterMonitor.teammate.layout.compact}}** to list active monitored Buffs beside each name. Tags show the icon, name and remaining time and wrap within the row. Each category shows its newest active Buff. Permanent Buffs display ∞, including those with zero or one stack.

## Settings

- Search for Buffs to add them to **{{ui:monsterMonitor.teammate.groupTitle}}**, or add them quickly by category;
- Each monitored column can override **{{ui:monsterMonitor.style.progressColor}}** and **{{ui:monsterMonitor.style.valueColor}}** on its own. **{{ui:monsterMonitor.teammate.columnColorReset}}** restores the panel colors;
- **{{ui:panelStyle.title}}**: **{{ui:monsterMonitor.style.rowHeight}}**, **{{ui:monsterMonitor.style.nameColumnWidth}}**, **{{ui:monsterMonitor.style.buffColumnWidth}}** (matrix only), **{{ui:monsterMonitor.style.deadNameColor}}**, and **{{ui:monsterMonitor.style.deadRowPlacement}}**. A dead teammate keeps a row, the name uses the dead color, and the row moves to the chosen position.
- **{{ui:monsterMonitor.style.preciseTimer}}**: Off by default, so countdowns show whole seconds. Turn it on to show countdowns to 0.1s and update the progress bar every 100ms.

Whether it appears in the overlay is controlled by **{{ui:hudPanel.showOnOverlay}}** at the top of this tab.

## Examples

- [Check that the whole party has your buffs](./examples/team-buffs.md)
