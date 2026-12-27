# Target Buffs

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.buff}}** configures which Buffs on the target are shown in the monster Buff area.

## Separate panels

Select a panel before searching for buffs. For example, place your vulnerability debuff next to your skills and the boss mechanics next to its health bar. Choose **{{ui:monsterBuffPanel.add}}** to add a panel. Each panel has its own style, position and scale. You can rename any panel you create.

Each buff belongs to one panel. If a search result names another panel, choose “Move here” to move the buff with its source, priority, alert and voice settings. Deleting a panel returns its buffs to the default panel. Upgrading also puts your previous selections and layout in the default panel.

## Two monitoring modes

The page has two cards, and you search and add Buffs in each:

| Mode | Shown when | Best for |
| --- | --- | --- |
| **{{ui:monsterMonitor.buffGroups.self.title}}** | Only Buffs **you** applied to the target | Vulnerability and DoTs you are responsible for keeping up |
| **{{ui:monsterMonitor.buffGroups.global.title}}** | The target has it, no matter who applied it | The Boss's own mechanic Buffs, Debuffs shared by the whole party |

A Buff can belong to only one of the two; adding it in the other card moves it there automatically.

With **{{ui:monsterMonitor.buffGroups.self.monitorAll}}** enabled, assigned buffs appear in their chosen panel. Other buffs you apply appear in the default panel. You can keep sorting and assigning buffs while this is on.

Each added Buff shows as a tag: **★** shows it first, **⚙** changes its name, alert and voice, **×** removes it.

**{{ui:panelStyle.title}}** at the bottom of the page (collapsed by default) sets row spacing, font size, **{{ui:panelStyle.rowWidth}}**, **{{ui:panelStyle.rowHeight}}**, name / value / progress bar colors and opacity, and **{{ui:panelStyle.trackColor}}**, and can turn on **{{ui:panelStyle.showIcon}}**. See [Custom monitor](../monitor/custom-panel.md#monitor-area-style) for how width and bar height work, and [shared styles](../monitor/custom-panel.md#shared-styles) to give several panels the same look.

## Shown first

In **{{ui:priorityList.title}}**, pick just the few Buffs that should come first; the rest keep their default order. **★** on a Buff tag pins it too. You can search for any Buff, including ones shown only by "{{ui:monsterMonitor.buffGroups.self.monitorAll}}". Removing a Buff from monitoring keeps its place on the list.

## Buff settings

The **{{ui:buffSettings.tab}}** sub-tab lists the target Buffs (applied by you, global) and [teammate Buffs](./teammate.md); expand a row to edit it in place. The **⚙** on a Buff tag opens the same editor.

| Setting | Effect |
| --- | --- |
| **{{ui:buffSettings.name}}** | The name shown in the overlay; shared with [Live Monitor](../monitor/buff.md) and by all profiles |
| **{{ui:buffSettings.alert}}** | Highlights when the remaining time is ≤ the set number of seconds, optionally blinking; type the seconds directly (0.1–3600, in 0.1 s steps) |
| **{{ui:monitorUi.voice}}** | On gain / x seconds left / on expiry announcements, see below |

Alerts and voice can only be set on Buffs in one of the two cards (with "{{ui:monsterMonitor.buffGroups.self.monitorAll}}" on, any Buff works); removing a Buff from monitoring cleans up its alert and voice. Teammate Buffs only take a name.

## Voice announcements

Under **{{ui:monitorUi.voice}}** in **{{ui:buffSettings.tab}}** you can set **on gain / x seconds left / on expiry** announcements for monitored Buffs. The card a Buff is in decides its source scope, which the [voice overview](../voice/README.md) also shows:

- **{{ui:monsterMonitor.buffVoice.scope.localPlayerSource}}**: judged strictly by the instance you applied; a Buff of the same name applied by a teammate will not trigger or extend your announcement;
- **{{ui:monsterMonitor.buffVoice.scope.anySource}}**: judged by whether the Buff exists at all; when several players apply it, the first instance to appear counts as gained and the last one to disappear counts as expired.

## Common Debuff reference

| Fantasy | Search name | Buff ID | Effect |
| --- | --- | --- | --- |
| Poison Hive | Venom Vulnerability (Poison Hive) | 2110099 | Monster vulnerability |
| Lorola | Enchantment (Lorola) | 2110111 | Monster damage amp |
| Lorola | Enchantment Stacks (Lorola) | 2110135 | Stacking damage amp |

For player-side buffs and fantasy CDs, see [Live Monitor · Buff Monitor](../monitor/buff.md#common-buff-reference).

## Examples

- [Watch the vulnerability you applied and get alerted before it drops](./examples/vulnerability.md)
- [Monitor Lorola fantasy buffs and stacks](./examples/lorola.md)