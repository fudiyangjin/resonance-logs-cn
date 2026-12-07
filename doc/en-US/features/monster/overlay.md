# Overlay Display & Layout

**{{ui:hudDomain.toggle.show}}** / **{{ui:hudDomain.toggle.hide}}** in the page header is the master switch of the monster overlay; the state is shown under the title. Whether each area is shown is decided by **{{ui:hudPanel.showOnOverlay}}** at the top of its tab; a green dot on the tab means it is shown.

The Target Buffs visibility switch controls all monster buff panels. In layout edit mode you can move and resize each panel separately.

| Area | Switch on tab | Default | Content |
| --- | --- | --- | --- |
| **Monster Buff Area** | **{{ui:monsterMonitor.tabs.buff}}** | Shown | [Target Buffs](./buff.md) |
| **Teammate Buff Area** | **{{ui:monsterMonitor.tabs.teammate}}** | Shown | [Teammate Buffs](./teammate.md) |
| **Teammate CD Area** | **{{ui:monsterMonitor.tabs.teammateCd}}** | Hidden | [Teammate CD](./teammate-cd.md) |
| **Hate List Area** | **{{ui:monsterMonitor.tabs.hate}}** | Hidden | [Threat List](./hate.md) |
| **Stun Bar Area** | **{{ui:monsterMonitor.tabs.stun}}** | Hidden | [Stun bar](./status.md#stun-bar) |
| **HP Bar Area** | **{{ui:monsterMonitor.tabs.hp}}** | Hidden | [HP bar](./status.md#hp-bar) |
| **Battle Roster** | **{{ui:monsterMonitor.tabs.roster}}** | Hidden | [Battle roster](./roster.md) |
| **Teammate Fantasy Area** | **{{ui:monsterMonitor.tabs.fantasy}}** | Hidden | [Teammate fantasies](./status.md#teammate-fantasies) |
| **Boss DBM Area** | **{{ui:monsterMonitor.tabs.bossDbm}}** | Hidden | [Boss DBM](./boss-dbm.md) |
| **Entity Duration Area** | **{{ui:monsterMonitor.tabs.entityDuration}}** | Hidden | [Entity Duration](./entity-duration.md) |
| **Monster Skills Area** | **{{ui:monsterMonitor.tabs.monsterSkill}}** | Hidden | [Monster Skills](./monster-skill.md) |

## Text style

**{{ui:hudTextStyle.base.title}}** in the **{{ui:skillMonitor.main.general.title}}** card at the top of the page sets the monster overlay's text shadow and background. Panels follow it once **{{ui:overlay.style.followBase}}** is on in their style, and use their own settings again when it is off. When you update, panels that already looked like the default follow it automatically, so nothing changes on screen.

## Edit layout

After clicking **{{ui:hudEdit.open}}** at the top, every area can be dragged and resized, and placeholder previews are shown when there is no live data. For aligning, nudging and the edit toolbar, see [Editing the layout](../monitor/overlay.md#editing-the-layout).

## Examples

- [Set up the monster overlay for your role](./examples/tank-overlay.md)
