# 在队伍栏旁看队友的减伤

对应页面：[队友 CD](../teammate-cd.md)

**场景**：你在 5 人副本里负责指挥，想在游戏右上角队伍栏每位队友旁边看到他们的大招和减伤还要多久转好，安排谁来接下一个大招。

## 第 1 步：双方开启共享

队友的 CD 由队友自己的插件共享过来，你和队友都要安装本插件并开启共享：

1. 打开 **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}} → {{ui:appSettings.teamShare.title}}**，确认已勾选 **{{ui:appSettings.teamShare.enable}}**（默认开启）。
2. 进入游戏组队，状态显示为「已连接」即可。

## 第 2 步：选要显示的技能

打开 **{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.teammateCd}}**：

1. 在 **{{ui:monsterMonitor.teammateCd.duty.title}}** 里点选减伤类职责技能，只需选一次，所有能学会它的职业都会显示；
2. 在 **{{ui:monsterMonitor.teammateCd.classSkills}}** 里点职业按钮切换到队友的职业，点技能图标把大招加进来。每个可能出现的职业都要选。

## 第 3 步：对齐游戏队伍栏

1. 在 **{{ui:monsterMonitor.tabs.teammateCd}}** 标签顶部打开 **{{ui:hudPanel.showOnOverlay}}**，显示方式保持 **{{ui:monsterMonitor.teammateCd.mode.slots}}**。
2. 格子会按游戏窗口自动贴到队伍栏旁边。点击 **{{ui:hudEdit.open}}** 可以看到每张成员卡片位置的虚线框，和游戏里的队伍栏对照；如有几像素偏差，拖动整组格子微调。
3. 用 **{{ui:monsterMonitor.teammateCd.slots.side}}** 决定图标往哪边排。

## 效果

有队友放出减伤后，他那一行旁边的图标变暗并显示剩余秒数；转好后恢复亮色。有人进出队伍时，图标跟着队伍栏一起移动。

> [!NOTE]
> 没装插件的队友只显示职责技能和幻想，机器人那一行留空。20 人团同样自动贴合，改了游戏窗口大小后见 [对齐游戏队伍栏](../teammate-cd.md#对齐游戏队伍栏)。
