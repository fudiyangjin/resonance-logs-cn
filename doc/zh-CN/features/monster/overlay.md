# 浮窗显示与布局

页头的 **{{ui:hudDomain.toggle.show}}** / **{{ui:hudDomain.toggle.hide}}** 是怪物遮罩的总开关，下方显示当前状态。每个区域是否显示，由对应标签顶部的 **{{ui:hudPanel.showOnOverlay}}** 决定，标签上的绿点表示已显示。

目标 Buff 的显示开关控制所有怪物 Buff 面板。编辑布局时，可以分别拖动和缩放每个面板。

| 区域 | 开关所在标签 | 默认 | 内容 |
| --- | --- | --- | --- |
| **怪物 Buff 区** | **{{ui:monsterMonitor.tabs.buff}}** | 显示 | [目标 Buff](./buff.md) |
| **队友 Buff 区** | **{{ui:monsterMonitor.tabs.teammate}}** | 显示 | [队友 Buff](./teammate.md) |
| **队友 CD 区** | **{{ui:monsterMonitor.tabs.teammateCd}}** | 隐藏 | [队友 CD](./teammate-cd.md) |
| **仇恨列表区** | **{{ui:monsterMonitor.tabs.hate}}** | 隐藏 | [仇恨列表](./hate.md) |
| **韧性条区** | **{{ui:monsterMonitor.tabs.stun}}** | 隐藏 | [韧性条](./status.md#韧性条) |
| **生命条区** | **{{ui:monsterMonitor.tabs.hp}}** | 隐藏 | [生命条](./status.md#生命条) |
| **战斗名单区** | **{{ui:monsterMonitor.tabs.roster}}** | 隐藏 | [战斗名单](./roster.md) |
| **队友幻想区** | **{{ui:monsterMonitor.tabs.fantasy}}** | 隐藏 | [队友幻想](./status.md#队友幻想) |
| **Boss DBM 区** | **{{ui:monsterMonitor.tabs.bossDbm}}** | 隐藏 | [Boss DBM](./boss-dbm.md) |
| **实体监控区** | **{{ui:monsterMonitor.tabs.entityDuration}}** | 隐藏 | [实体持续](./entity-duration.md) |
| **怪物技能区** | **{{ui:monsterMonitor.tabs.monsterSkill}}** | 隐藏 | [怪物技能](./monster-skill.md) |

## 文字样式

页面顶部 **{{ui:skillMonitor.main.general.title}}** 卡片里的 **{{ui:hudTextStyle.base.title}}** 设定怪物遮罩的文字阴影和背景。各面板的样式里打开 **{{ui:overlay.style.followBase}}** 后跟随这里；关闭后恢复面板自己的设置。升级时，原本和默认一致的面板会自动跟随，显示效果不变。

## 编辑布局

点击顶部 **{{ui:hudEdit.open}}** 后，每个区域可以拖动和缩放，没有实时数据时显示占位预览。对齐、微调和编辑工具栏见 [编辑布局](../monitor/overlay.md#编辑布局)。

## 例

- [按职责摆好怪物遮罩](./examples/tank-overlay.md)
