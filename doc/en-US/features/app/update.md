# Updates, tray and config recovery

## Auto update

On Windows, the app checks for updates once, two seconds after startup. **{{ui:appSettings.behavior.autoUpdate}}** is off by default. When an update is available, the app brings the main window to the front and opens a dialog with a preview of up to three changes. Click **{{ui:updater.expand}}** to read the full release notes.

- Click **{{ui:updater.install}}** to start the download.
- Click **{{ui:updater.later}}**, close the dialog, or press Esc to get a reminder the next time you start the app.
- Click **{{ui:updater.skip}}** to stop reminders for this version. You’ll still get a reminder when a newer version is available.

Even if you postponed or skipped the update, you can click **{{ui:updater.available}}** at the bottom of the left sidebar to reopen the dialog. Then click **{{ui:updater.install}}** to start the download.

Turn on **{{ui:appSettings.behavior.autoUpdate}}** under **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}} → {{ui:appSettings.behavior.title}}** to download new versions automatically without opening the update dialog or bringing the main window to the front. Turning it on downloads an available update, uses a check already in progress, or starts a new check if the app is idle or up to date.

The sidebar shows download progress. After verification, the app installs the update and restarts immediately. Turning the switch off allows an active download or installation to finish. If an update fails, click **{{ui:updater.retry}}** in the sidebar to try again.

Updating keeps all your loadouts, themes, voice and history. You can also download the installer from the [download page](https://github.com/fudiyangjin/resonance-logs-cn/releases/latest) at any time and install over the existing version; this doesn't lose data either, as long as you **don't delete the user settings folder**.

> [!TIP]
> An automatic restart can interrupt the current combat record. Leave automatic updates off if you prefer to install updates between fights.

## System tray

By default, clicking the main window's close button only hides it to the tray in the bottom-right corner, and the overlays, statistics and voice keep working. Right-click the tray icon:

| Menu item | Effect |
| --- | --- |
| **Show Settings** | Reopens the main window |
| **Show Live Meter** | Shows the live DPS window |
| **Reset All Windows** | Restores all windows to their default position and size; use it when a window has gone off-screen |
| **Disable Clickthrough** | Turns off click-through on the DPS window so it can be dragged again |
| **Quit** | Fully quits the app |

If you want the close button to quit the app, turn on **{{ui:appSettings.behavior.exitOnClose}}** in **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}}**.

## Config recovery

If the monitor configuration file gets corrupted (for example due to a power loss while it was being written), the app automatically restores a usable state on startup and shows **{{ui:monitoring.recovery.noticeTitle}}**:

- The unreadable original configuration is kept in the recovery folder shown in the notice; it is not deleted.
- Other app settings are not affected.

If automatic recovery fails, **{{ui:monitoring.recovery.errorTitle}}** is shown. First click **{{ui:monitoring.recovery.reload}}**; if that still doesn't work, click **{{ui:monitoring.recovery.openLogs}}**, then use **{{ui:settings.debug.createDiagnosticsBundle}}** in **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}}** and attach it to your report.

> [!TIP]
> Regularly [exporting your loadouts](./loadouts.md#import-and-export) is the simplest way to back up. When you reinstall your system or change computers, just import them again.
