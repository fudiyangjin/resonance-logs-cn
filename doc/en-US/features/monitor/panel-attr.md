# Character Panel

**{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.panelAttr}}** shows your live attributes in the overlay, such as attack speed, crit rate, intelligence, haste and luck, so you can check how Buffs change your attributes during combat.

## Settings

- **Enabled attributes**: check the attributes to show; the top shows "x / total attributes enabled".
- **{{ui:skillMonitor.panelAttr.displayColor}}**: each attribute can have its own color.
- The list order is the overlay order: drag a row by the handle on its left or move it up / down, × hides one. Hidden attributes are listed under **{{ui:panelAttr.addTitle}}**; click one to add it back.
- **{{ui:panelStyle.title}}**: row spacing, font size, and spacing between name and value.

If attributes are incomplete or clearly lagging, change scenes once to restore a full sync.

Whether this area is shown in the overlay is controlled by **{{ui:hudPanel.showOnOverlay}}** at the top of this tab, see [Overlay Display & Layout](./overlay.md).

## Examples

- [Check your attributes during burst](./examples/burst-attributes.md)
