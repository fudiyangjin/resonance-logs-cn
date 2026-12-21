# Live Monitor

**{{ui:routes.tools.skillMonitor}}** lays a transparent overlay (the live monitor overlay) on top of the game screen, showing **your own** skill CDs, resources, Buffs, factors, character attributes and shields.

![Live monitor overlay](../../../shared/img/monitor/buff_4.png)

## What you can do with it

- Keep track of key skill cooldowns without looking at the skill bar, with a voice reminder when a CD comes back;
- Keep an eye on whether burst Buffs, Fantasy boosts, and food / potions are still active;
- Automatically show the **factor energy and season node effects** you currently have equipped;
- Track {{ui:game.panelAttr.11720}}, {{ui:game.panelAttr.11710}} and shield absorption in real time.
- Track the coverage of your own key boosts.

## Top switches

The **{{ui:skillMonitor.profile.title}}** drop-down on the right of the page header shows the monitor configuration the current loadout uses (with its class after the name); create, copy, rename and delete configurations there. The class is set by **{{ui:skillMonitor.profile.classLabel}}** in the **{{ui:skillMonitor.main.general.title}}** card at the top of the page; the name does not determine the class.

If multiple loadouts share a configuration, their names appear below the selector. **{{ui:skillMonitor.profile.copy}}** creates an independent copy linked only to the current loadout; you can rename it afterward.

Changing class clears selected skills, skill voice settings, and occupied skill cells while preserving Buffs, custom panels, and resource layouts. When skills or voices exist, confirmation is required. Shared configurations always offer a choice between copying for the current loadout and changing the shared configuration.

These are visible at the top of the page on every tab:

| Switch                                                   | What it does                                                                                                            |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **{{ui:hudDomain.toggle.show}}** / **{{ui:hudDomain.toggle.hide}}** (page header) | Master switch; when off, the overlay no longer receives data. The current state is shown under the title |
| **{{ui:skillMonitor.main.autoHideInDailyScenes.label}}** | Hides the overlay automatically in daily scenes such as the main city, and brings it back when you enter a combat scene |
| **{{ui:hudEdit.open}}**         | Enters layout editing, where you drag and resize each area                                                              |
| **{{ui:hudTextStyle.base.title}}** | Text shadow and background of the icon panels; text panels follow it with **{{ui:overlay.style.followBase}}** on |

## Page layout

| Tab                                       | Shown in the overlay                                                  | Docs                                   | Examples                                                                                                                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **{{ui:skillMonitor.tabs.skillCd}}**      | Skill cooldown icons                                                  | [Skill CD](./skill-cd.md)              | [Class skills and imagine skills in separate areas](./examples/skill-cd-regions.md)                                                                                                           |
| **{{ui:skillMonitor.tabs.buff}}**         | Your own Buff icons or progress bars                                  | [Buff Monitor](./buff.md)              | [Voice reminder when Tina's CD is ready](./examples/tina-cd.md) · [Track 3-stack buff](./examples/attribute-symphony.md) · [Show only the one to refresh](./examples/symphony-most-urgent.md) |
| **{{ui:skillMonitor.tabs.panelAttr}}**    | Character attribute values                                            | [Character Panel](./panel-attr.md)     | [Check your attributes during burst](./examples/burst-attributes.md)                                                                                                                          |
| **{{ui:skillMonitor.tabs.customPanel}}**  | Factor zone, season node zone, and freely combined Buffs and counters | [Custom Monitor](./custom-panel.md)    | [Show factor energy and season nodes](./examples/factor-energy.md) · [Track Absolute Luck with a preset counter](./examples/preset-counter.md)                                                |
| **{{ui:skillMonitor.tabs.shieldDetail}}** | HP and shield bars                                                    | [HP/Shield Area](./shield.md)          | [How much more can the tank take](./examples/tank-shield.md)                                                                                                                                  |
| **{{ui:skillMonitor.tabs.buffCoverage}}** | Boost coverage                                                        | [Buff Coverage](./buff-coverage.md)    | [Review your team's boost coverage](./examples/buff-coverage.md) · [Check a history fight's Buff coverage in the live window](../dps/examples/live-buff-coverage.md)                          |
| **{{ui:skillMonitor.tabs.resource}}**     | Class resource bar, resource points and class counter                 | [Overlay Display & Layout](./overlay.md#resource-sections) | [Keep an eye on class resources with resource sections](./examples/resource-bar.md)                                                                                                           |

**{{ui:hudPanel.showOnOverlay}}** at the top of each tab decides whether that area appears in the overlay; a green dot on the tab means it is shown. See [Overlay Display & Layout](./overlay.md).

All settings are saved in the **skill monitor profile** of the current loadout, so switching loadouts swaps the whole setup at once. See [Loadouts](../app/loadouts.md).

> [!WARNING]
> If you open the app partway through a play session, skill CDs, attributes and factors may be incomplete, because the game only pushes data that changes. **Change scenes once** to get a full sync.
