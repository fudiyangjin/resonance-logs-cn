# 队友 Buff

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.teammate}}** 显示每位队友身上被监控的 Buff。适合指挥或辅助确认全队的增益是否还在。

默认的 **{{ui:monsterMonitor.teammate.layout.matrix}}** 方便按列查看谁缺少增益。面板按全部监控项预留宽度，编辑布局时看到的外框就是战斗中占用的位置，战斗中有几列都不会改变浮窗大小；开启背景时，背景只铺在显示出来的列上。切换到 **{{ui:monsterMonitor.teammate.layout.compact}}** 后，每个名字后只排列该玩家当前拥有的监控项，宽度不足时自动换行。标签显示图标、名称和剩余时间。按分类监控时显示最新生效且仍在的 Buff。永久 Buff 显示为 ∞，0 层和 1 层也会显示。

## 设置

- 搜索 Buff 加入 **{{ui:monsterMonitor.teammate.groupTitle}}**，也可以按分类快捷添加；
- 已监控的每一列可以单独覆盖 **{{ui:monsterMonitor.style.progressColor}}** 和 **{{ui:monsterMonitor.style.valueColor}}**，用 **{{ui:monsterMonitor.teammate.columnColorReset}}** 回到面板颜色；
- **{{ui:panelStyle.title}}**：**{{ui:monsterMonitor.style.rowHeight}}**、**{{ui:monsterMonitor.style.nameColumnWidth}}**、**{{ui:monsterMonitor.style.buffColumnWidth}}**（仅矩阵模式）、**{{ui:monsterMonitor.style.deadNameColor}}**，以及 **{{ui:monsterMonitor.style.deadRowPlacement}}**。阵亡队友仍保留一行，名字改用阵亡颜色，并按所选位置排列。
- **{{ui:monsterMonitor.style.preciseTimer}}**：默认关闭，倒计时按整秒显示；开启后倒计时显示到 0.1 秒，进度条每 100ms 更新一次。

浮窗中是否显示由本标签顶部的 **{{ui:hudPanel.showOnOverlay}}** 控制。

## 例

- [辅助确认全队增益都在](./examples/team-buffs.md)
