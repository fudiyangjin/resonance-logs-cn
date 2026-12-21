# Character Panel

Open **{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.panelAttr}}** to track {{ui:game.panelAttr.11720}}, {{ui:game.panelAttr.11710}}, {{ui:game.panelAttr.11020}}, {{ui:game.panelAttr.11930}} and {{ui:game.panelAttr.11780}} in the overlay. The values update in real time as Buffs take effect during combat.

## Settings

- Under **{{ui:panelAttr.addTitle}}**, click an attribute to show it in the overlay. Click × on its row to hide it.
- Use **{{ui:skillMonitor.panelAttr.displayColor}}** to choose a color for each attribute.
- To change the order in the overlay, drag a row by its left handle or use **{{ui:monitorUi.moveUp}}** and **{{ui:monitorUi.moveDown}}**.
- Under **{{ui:panelStyle.title}}**, adjust the font size, row spacing and gap between names and values.

If attributes are incomplete or clearly lagging, change scenes once to restore a full sync.

Whether this area is shown in the overlay is controlled by **{{ui:hudPanel.showOnOverlay}}** at the top of this tab, see [Overlay Display & Layout](./overlay.md).

## Examples

- [Check your attributes during burst](./examples/burst-attributes.md)
