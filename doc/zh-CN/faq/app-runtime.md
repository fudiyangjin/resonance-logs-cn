# 常见问题 · 安装与抓包

## 数据捕获

### 没有数据 / 抓不到包怎么办？

1. 进入游戏，打一次伤害。中途启动应用时，可以切换一次场景。
2. 打开 **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.network}}**，查看当前来源和失败原因。如果仍在探测网卡，请保持游戏连接，让应用识别游戏流量。
3. 提示缺少 Npcap 时，安装或修复 [Npcap](https://npcap.com/)，然后点击 **{{ui:settings.network.retry}}**。
4. 开关 UU 加速器、VPN 或切换网络后，已选定的网卡可能不再承载游戏流量。请在游戏联网后点击 **{{ui:settings.network.retry}}**。固定网卡时，先选择 **{{ui:settings.network.autoDevice}}**，或点击 **{{ui:settings.network.refresh}}** 后指定新网卡。游戏流量也可能经过虚拟网卡。
5. 如果始终无法识别游戏流量，可以暂时断开代理后再检测。仍然无数据时，在 **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}}** 中 **{{ui:settings.debug.createDiagnosticsBundle}}**，附在反馈中。

### 选 WinDivert 还是 Npcap？

建议使用 **{{ui:settings.network.auto}}**。应用首先尝试 WinDivert，无法使用时尝试已安装的 Npcap。手动选择 WinDivert 或 Npcap 会限定驱动。切换方式和网卡都无需重启，失败时原设置保持不变。详见 [快速入门](../getting-started/README.md#3-设置抓包方式)。

### WinDivert 被防火墙或杀毒软件拦截怎么办？

请查看网络页的具体原因。权限不足、文件缺失和系统拦截都可能导致 WinDivert 无法启动。可以核对管理员权限和安全软件的隔离记录。

如果自动模式已通过 Npcap 收到游戏数据，无需额外操作。也可以安装 [Npcap](https://npcap.com/) 后直接选择 Npcap，使用自动选卡。

![WinDivert 被火绒拦截](../../shared/img/faq/faq_1.png)

### 技能 CD、属性或 Buff 显示不全？

游戏只推送**变化的**数据。如果在游戏中途才打开应用，应用拿不到完整状态。**切换一次场景**（传送、进出副本或换线）即可恢复。

## 安装与配置

### 升级后设置会丢失吗？

不会。应用内 [自动更新](../features/app/update.md#自动更新) 和覆盖安装都会保留所有方案、主题、语音和历史记录，只要**不删除用户设置目录**。

### 如何把我的配置分享给别人？

在 **{{ui:routes.tools.loadouts}}** 中 **{{ui:loadout.page.exportButton}}**，把得到的 JSON 文件发给对方，对方用 **{{ui:loadout.page.importButton}}** 导入即可，见 [例：把方案分享给队友](../features/app/examples/share-loadout.md)。

外观、快捷键和抓包设置属于本机设置，不随方案分享。

### 日志文件在哪里？

**{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}} → {{ui:settings.debug.openLogs}}**。

### 点关闭按钮后应用还在运行？

默认关闭按钮只会隐藏到系统托盘。右键托盘图标选 **Quit** 完全退出；想让关闭按钮直接退出，在 **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}}** 中开启 **{{ui:appSettings.behavior.exitOnClose}}**。

### 浮窗跑到屏幕外面了？

右键托盘图标选 **Reset All Windows**，所有窗口会恢复默认位置和大小。

### 提示监控配置已自动恢复？

监控配置文件损坏时，应用会自动恢复，并保留原始文件。详见 [配置恢复](../features/app/update.md#配置恢复)。

### 从 0.0.2 / 0.0.3 升级后出现异常？

仅适用于从很早期版本升级的用户：关闭应用，删除 `%LOCALAPPDATA%\resonance-logs-cn` 目录下的 `resonance-logs-cn.db`，然后重新启动。
