# 更新、托盘与配置恢复

## 自动更新

Windows 应用在启动 2 秒后检查一次更新。**{{ui:appSettings.behavior.autoUpdate}}** 默认关闭。发现新版时，应用会将主窗口切到前台并弹出更新提醒。弹窗最多预览三条更新内容，点击 **{{ui:updater.expand}}** 可阅读完整说明。

- 点击 **{{ui:updater.install}}** 开始下载。
- 点击 **{{ui:updater.later}}**、关闭弹窗或按 Esc，下次启动应用时会再次提醒。
- 点击 **{{ui:updater.skip}}** 后，应用会跳过这个版本，等下一版发布后再提醒你。

即使已推迟或跳过更新，也可以点击左侧栏底部的 **{{ui:updater.available}}** 重新打开弹窗，再点击 **{{ui:updater.install}}** 开始下载。

在 **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}} → {{ui:appSettings.behavior.title}}** 中开启 **{{ui:appSettings.behavior.autoUpdate}}**，以后发现新版就会自动下载，不会弹出更新提醒或唤起主窗口。开启时如果已有新版，会直接下载。如果正在检查，会沿用本次结果。如果还没检查或上次显示已是最新版，会立即检查一次。

侧栏会显示下载进度。校验通过后，应用立即安装并重启。关闭开关后，已经开始的下载和安装仍会完成。如果更新失败，点击侧栏的 **{{ui:updater.retry}}** 可以重试。

更新会保留所有方案、主题、语音和历史记录。也可以随时从 [下载页](https://github.com/fudiyangjin/resonance-logs-cn/releases/latest) 下载安装包覆盖安装，同样不会丢失数据，只要**不删除用户设置目录**。

> [!TIP]
> 自动更新可能中断当前战斗记录。希望在两场战斗之间自行更新时，请保持自动更新关闭。

## 系统托盘

点击主窗口的关闭按钮默认只是隐藏到右下角托盘，浮窗、统计和语音继续工作。右键托盘图标：

| 菜单项 | 作用 |
| --- | --- |
| **Show Settings** | 重新打开主窗口 |
| **Show Live Meter** | 显示实时 DPS 窗口 |
| **Reset All Windows** | 把所有窗口恢复到默认位置和大小，窗口跑出屏幕时使用 |
| **Disable Clickthrough** | 关闭 DPS 窗口的点击穿透，让它重新可以拖动 |
| **Quit** | 完全退出应用 |

想让关闭按钮直接退出，在 **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}}** 中开启 **{{ui:appSettings.behavior.exitOnClose}}**。

## 配置恢复

如果监控配置文件损坏（例如写入时断电），应用启动时会自动恢复到可用的状态，并显示 **{{ui:monitoring.recovery.noticeTitle}}**：

- 无法读取的原始配置会保留在通知中显示的恢复目录中，不会被删除；
- 其他应用设置不受影响。

如果自动恢复失败，会显示 **{{ui:monitoring.recovery.errorTitle}}**。先点 **{{ui:monitoring.recovery.reload}}**；仍然不行时点 **{{ui:monitoring.recovery.openLogs}}**，并在 **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}}** 中 **{{ui:settings.debug.createDiagnosticsBundle}}**，附在反馈中。

> [!TIP]
> 定期 [导出方案](./loadouts.md#导入与导出) 是最简单的备份方式，重装系统或换电脑时直接导入即可。
