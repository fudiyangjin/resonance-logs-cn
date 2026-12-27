# Getting Started

Follow this page and in about 5 minutes you'll go from installing the app to seeing your first combat data.

## 1. Install the app

Get the latest Windows x64 installer from the [download page](https://github.com/fudiyangjin/resonance-logs-cn/releases/latest) and install it.

- To upgrade, just install over the existing version. **Do not delete the user settings directory** — your loadouts, themes and history are all kept.
- Later versions can be updated in-app with one click; see [Updates, Tray & Config Recovery](../features/app/update.md).

After the first launch, you can switch the interface language in **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}}** (简体中文 / English / 日本語). We recommend matching your game client's language, since Buff and skill names switch along with it.

![main window after first launch, with the left toolbar highlighted](../../shared/img/start/start_1.en-US.png)

## 2. Pick a starter loadout

The first time you open the app, **{{ui:loadout.firstRun.title}}** pops up. If your class spec is in the list (e.g. Radiant Shield, Recovery, Block, Earthfort, Smite, Lifebind, Vanguard, Concerto), just select it to get a complete, ready-made set of skill CD, Buff, Monster Monitor and DPS settings. Otherwise click **{{ui:loadout.firstRun.skip}}** and build your own later in [Loadouts](../features/app/loadouts.md).

![the "Pick a starter loadout" dialog on first launch](../../shared/img/start/start_2.en-US.png)

## 3. Set up packet capture

Leave **{{ui:settings.network.auto}}** selected on first launch. Enter the game, then open **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.network}}** to see the capture status and the driver and adapter in use.

| Method                                     | How it works                                                                                                                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **{{ui:settings.network.auto}}** (default) | Tries WinDivert first. If it fails to open or read packets, the app tries Npcap. If the game is connected but no game data arrives for about 30 seconds, the app checks adapters with Npcap in the background and switches once it finds game traffic. |
| **WinDivert**                              | Uses only the included driver. Requires administrator privileges.                                                                                                                                                                                      |
| **Npcap**                                  | Install [Npcap](https://npcap.com/) first. The app detects the adapter carrying game traffic. You can also pin an adapter under **{{ui:settings.network.device}}**.                                                                                    |

Waiting for a connection is normal before entering the game. If the page says Npcap is missing, install it and select **{{ui:settings.network.retry}}**. You can change capture methods or adapters without restarting. A failed switch leaves your previous settings in place.

If data stops after toggling UU or switching networks, select **{{ui:settings.network.retry}}**. If you pinned an adapter, choose **{{ui:settings.network.autoDevice}}** first.

## 4. Verify your first combat data

1. Launch the game and go somewhere you can fight (for example, the training dummies in the training ground).
2. Deal some damage. The **Live DPS window** appears on screen showing your name and damage.
3. If you opened the app while the game was already running, **change zones once** (teleport, enter/leave a dungeon, or switch channels) so the game resends your full character data.

![Live DPS window](../../shared/img/dps/dps_1.png)

If you see data, everything is ready. If not, work through [No data / packets not captured?](../faq/app-runtime.md#no-data--packets-not-captured) step by step.

> [!TIP]
> The game only pushes data that **changes**. Whenever skill CDs, character attributes or Buffs look incomplete, change zones once — that usually fixes it.

## 5. What's next

| I want to… | Go to |
| --- | --- |
| Understand the DPS window and review a fight | [DPS Meter](../features/dps/README.md) |
| Show my own skill CDs, Buffs and factors on screen | [Live Monitor](../features/monitor/README.md) |
| Watch Debuffs, threat and mechanic countdowns on the Boss | [Monster Monitor](../features/monster/README.md) |
| See positioning and target callouts in dungeons | [Dungeon Mechanics](../features/minimap/README.md) |
| Get voice reminders for key events | [Voice Announcements](../features/voice/README.md) |
| Calculate the best module combination | [Module Calculator](../features/module-calc/README.md) |
| Save / switch / share a complete setup | [Loadouts](../features/app/loadouts.md) |

If you're not familiar with the interface yet, read the [Interface Tour](./interface.md) first, or just follow [Example: Preparing for your first dungeon](./examples/first-dungeon.md).

## Examples

- [Preparing for your first dungeon](./examples/first-dungeon.md)
