# FAQ · Installation & Packet Capture

## Data capture

### No data / packets not captured?

1. Enter the game and deal damage. If you launched the app while playing, try changing zones once.
2. Open **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.network}}** to see the active source and any failure reason. Stay connected while the app checks adapters for game traffic.
3. If Npcap is missing, install or repair [Npcap](https://npcap.com/) and select **{{ui:settings.network.retry}}**.
4. Toggling UU or a VPN, or switching networks, can move game traffic to a different adapter. Select **{{ui:settings.network.retry}}** once the game is online. If you pinned an adapter, choose **{{ui:settings.network.autoDevice}}** first, or select **{{ui:settings.network.refresh}}** and pick a new one. Game traffic may use a virtual adapter.
5. If the app still cannot recognize game traffic, try detecting again with the proxy disconnected. If that fails, use **{{ui:settings.debug.createDiagnosticsBundle}}** in **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}}** and attach the bundle to your report.

### WinDivert or Npcap?

We recommend **{{ui:settings.network.auto}}**. The app tries WinDivert first, then Npcap if it is installed and needed. Selecting WinDivert or Npcap explicitly limits capture to that driver. Switching drivers or adapters requires no restart. A failed switch leaves your settings unchanged. See [Getting Started](../getting-started/README.md#3-set-up-packet-capture).

### WinDivert is blocked by a firewall or antivirus?

Check the reason shown on the Network page. Missing files, insufficient permissions and system restrictions can all prevent WinDivert from starting. Check administrator permissions and your security software’s quarantine history.

If Auto is already receiving game data through Npcap, no further action is needed. You can also install [Npcap](https://npcap.com/), select it directly and leave automatic adapter detection enabled.

![WinDivert blocked by Huorong](../../shared/img/faq/faq_1.png)

### Skill CDs, attributes or Buffs are incomplete?

The game only pushes data that **changes**. If you open the app while the game is already running, the app can't get the full state. **Change zones once** (teleport, enter/leave a dungeon, or switch channels) to fix it.

## Installation & configuration

### Will I lose my settings after upgrading?

No. Both in-app [automatic updates](../features/app/update.md#auto-update) and installing over the existing version keep all your loadouts, themes, voices and history, as long as you **don't delete the user settings directory**.

### How do I share my configuration with someone else?

In **{{ui:routes.tools.loadouts}}**, use **{{ui:loadout.page.exportButton}}** and send the resulting JSON file to the other person; they import it with **{{ui:loadout.page.importButton}}**. See [Example: Share a loadout with your teammates](../features/app/examples/share-loadout.md).

Appearance, shortcut and packet capture settings are local to your machine and are not shared with a loadout.

### Where are the log files?

**{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}} → {{ui:settings.debug.openLogs}}**.

### The app is still running after I click the close button?

By default the close button only hides the app to the system tray. Right-click the tray icon and choose **Quit** to fully exit. To make the close button quit directly, turn on **{{ui:appSettings.behavior.exitOnClose}}** in **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}}**.

### An overlay has moved off-screen?

Right-click the tray icon and choose **Reset All Windows**; all windows return to their default position and size.

### A message says the monitor config was automatically recovered?

When a monitor config file is corrupted, the app recovers it automatically and keeps the original file. See [Config recovery](../features/app/update.md#config-recovery) for details.

### Problems after upgrading from 0.0.2 / 0.0.3?

Only applies if you're upgrading from a very early version: close the app, delete `resonance-logs-cn.db` in the `%LOCALAPPDATA%\resonance-logs-cn` directory, then restart the app.
