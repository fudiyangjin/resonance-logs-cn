# App Settings

**{{ui:routes.tools.appSettings}}** gathers the global settings that aren't tied to any particular feature: language, main window appearance, what history records, packet capture, shortcuts and diagnostic tools. These settings are saved on this computer and are **not exported or shared with loadouts**.

| Tab | Contents |
| --- | --- |
| [{{ui:appSettings.tabs.general}}](#general) | UI language, close button behavior, team sharing, boss HP reports, author credential |
| [{{ui:appSettings.tabs.history}}](#history) | Sustained casts and buffs recorded for the burst review, history retention |
| [{{ui:appSettings.tabs.appearance}}](#appearance) | Main window colors, background image, fonts |
| [{{ui:appSettings.tabs.network}}](#network) | Capture method and network adapter |
| [{{ui:appSettings.tabs.shortcuts}}](#shortcuts) | Global shortcuts |
| [{{ui:appSettings.tabs.diagnostics}}](#diagnostics) | Logs and the diagnostics bundle |
| [{{ui:appSettings.tabs.about}}](#about) | Introductory video and user guide |

## General

- **{{ui:appSettings.language.title}}**: 简体中文 / English / 日本語. It's best to match your game client. Buff and skill names switch along with it, and the preset voice is also chosen by the UI language.
- **{{ui:appSettings.behavior.exitOnClose}}**: off by default, so clicking the main window's close button only hides it to the system tray while the overlays and voice keep working. When it is on, the close button quits the app.
- **{{ui:appSettings.teamShare.title}}**: on by default. You and teammates who also have it on share skill cooldowns, shown in the [Teammate CD](../monster/teammate-cd.md) panel; the current connection state is shown below the switch.
- **{{ui:appSettings.authorCredential.title}}**: the [share codes](./loadouts.md#share-codes) you create belong to this install's anonymous credential. **{{ui:appSettings.authorCredential.export}}** saves it to a file; after reinstalling or on another PC, **{{ui:appSettings.authorCredential.import}}** lets you keep updating and deleting your shares. The file works like a password, so don't give it to anyone.
- **{{ui:appSettings.hpReport.title}}**: on by default. When a tracked field boss or magical creature is in view, its HP is reported to bptimer.cn, which shows every boss's HP by line; nothing is reported inside dungeons. The current connection state is shown below the switch.

> [!NOTE]
> Boss HP reports send only: the game region (as determined by the game client), your line, the monster ID, its HP (in 5% steps), and a rough position for the few magical creatures whose spawn point matters. No account, character ID or character name is sent.

## History

- **{{ui:historyRecording.casts.title}}** and **{{ui:historyRecording.buffs.title}}**: choose what history records in addition to combat data, for the [burst review](../dps/history.md#burst-review). Buffs are recorded on you and every visible player; the buffs in the active skill monitor profile's [Buff Coverage](../monitor/buff-coverage.md) watch list are recorded too. Concerto tiers 2 and 3 and Battle Imagine buffs are built in: they are always recorded and do not count toward the 64 "Recorded buffs"; the **{{ui:historyRecording.builtin.title}}** section lists them all. Changes apply only to fights recorded afterwards.
- **{{ui:appSettings.historyRetention.title}}**: how many non-favorite history records to keep, 200 by default and adjustable from 1 to 2000. Older records are cleaned up by time on the next launch.

## Appearance

These settings only affect the **main window**. The DPS window's colors and layout are set separately in [Themes and appearance](../dps/themes.md).

- **{{ui:themes.presets.colorTitle}}**: choose a preset color scheme, or adjust each color and its opacity in **{{ui:themes.section.customColorTheme}}**.
- **{{ui:themes.background.title}}**: use a PNG / JPG / WebP image as the background, with adjustable **{{ui:themes.background.opacity}}** and **{{ui:themes.background.imageMode}}** (**{{ui:themes.background.imageMode.cover}}** or **{{ui:themes.background.imageMode.contain}}**; with Contain you can also set **{{ui:themes.background.fillColor}}**).
- **{{ui:themes.fonts.title}}**: import .woff2 / .woff / .ttf / .otf fonts to replace the **{{ui:themes.fonts.sansTitle}}** and the **{{ui:themes.fonts.monoTitle}}** separately. When **{{ui:themes.fonts.applyToOverlay}}** is on, the skill, monster and minimap overlays also use the custom sans-serif font.

## Network

**{{ui:settings.network.auto}}** tries WinDivert first and can use [Npcap](https://npcap.com/) if installed. You can also select WinDivert or Npcap exclusively. In Npcap mode, use **{{ui:settings.network.device}}** to detect the adapter automatically or pin a specific one.

The app attempts each change immediately and shows both the requested and actual source. It saves a change only after a successful switch. Otherwise it shows the reason and retains the previous settings. **{{ui:settings.network.refresh}}** only updates the adapter list. If data stops after toggling UU or changing networks, select **{{ui:settings.network.retry}}**. There is no need to restart the app.

Upgrading moves existing WinDivert users to Auto. Existing Npcap users get automatic adapter detection based on the current game connection and their previous adapter. Select the adapter again to pin it. See [Getting Started · Set up packet capture](../../getting-started/README.md#3-set-up-packet-capture).

## Shortcuts

Bind global shortcuts to common actions; they work even while you are in the game. Click an item and press the key combination you want; **right-click** it to clear.

| Action | Purpose |
| --- | --- |
| **{{ui:settings.shortcuts.toggleLiveMeter}}** / **{{ui:settings.shortcuts.showLiveMeter}}** / **{{ui:settings.shortcuts.hideLiveMeter}}** | Show or hide the live DPS window |
| **{{ui:settings.shortcuts.toggleClickthrough}}** / **{{ui:settings.shortcuts.enableClickthrough}}** / **{{ui:settings.shortcuts.disableClickthrough}}** | Toggle whether the DPS window can be clicked with the mouse |
| **{{ui:settings.shortcuts.resetEncounter}}** | Clear the current combat data and start counting again |
| **{{ui:settings.shortcuts.togglePauseEncounter}}** | Pause / resume counting |
| **{{ui:settings.shortcuts.toggleBossHp}}** | Show or hide Boss HP in the DPS window |
| **{{ui:settings.shortcuts.toggleOverlayWindow}}** | Turn the Live Monitor overlay on or off |
| **{{ui:settings.shortcuts.toggleOverlayEdit}}** | Enter / exit the overlay's layout edit mode |
| **{{ui:settings.shortcuts.inspectTeammate}}** | Hold Alt or your chosen shortcut and point at a teammate to view [gear and talents](../monster/teammate-cd.md) |
| **{{ui:settings.shortcuts.toggleMinimizeAll}}** | Collapse or restore the DPS window and all overlays in one go; handy when switching screens or taking screenshots |

For recommended bindings, see [Example: Adjust overlays in combat with shortcuts](./examples/combat-shortcuts.md).

> [!TIP]
> Avoid keys that conflict with the game. For example, `Ctrl+\` is the game's built-in hide-UI key, so don't bind it here.

## Diagnostics

- **{{ui:settings.debug.openLogs}}**: opens the folder containing the log files.
- **{{ui:settings.debug.createDiagnosticsBundle}}**: packs the logs and the necessary configuration into a single Zip file. Attaching it when you report a problem greatly speeds up troubleshooting.

## About

Select **{{ui:appSettings.about.watchVideo}}** or **{{ui:appSettings.about.openGuide}}** to open the video or guide in your default browser. Both links update automatically when you change the app language.

## Examples

- [Adjust overlays in combat with shortcuts](./examples/combat-shortcuts.md)
## Related pages

- [Loadouts](./loadouts.md): save, switch and share complete monitor configurations.
- [Updates, tray and config recovery](./update.md)
