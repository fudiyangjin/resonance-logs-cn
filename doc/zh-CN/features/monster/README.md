# 怪物监控

**{{ui:routes.tools.monsterMonitor}}** 用一个独立的**怪物遮罩**浮窗，显示你**当前攻击目标**的信息：身上的 Buff / Debuff、队友挂上的效果、仇恨、韧性、生命，以及 Boss 技能预警和场上实体的持续时间。

## 你可以用它做什么

- 盯住自己挂在 Boss 身上的易伤、增伤是否还在，快掉时高亮提醒；
- 看队友的 Debuff 是否都挂上了；
- 坦克查看仇恨排名，输出查看 Boss 韧性还差多少破防；
- Boss 读条时弹出 DBM 预警条并语音提醒；
- 附近任意怪物释放指定技能时直接显示技能名；
- 为召唤物、地面装置（如镰车）显示剩余时间。

## 跟随当前目标

浮窗内容跟随你角色的**攻击目标**自动切换，不需要事先指定怪物：

- 攻击或选中另一只怪，浮窗就切到它；
- 目标死亡或丢失后，相关内容清空，直到有新的目标；
- 木桩和小怪同样适用，只要它是你当前的攻击目标。

## 顶部开关与子方案

| 开关 | 作用 |
| --- | --- |
| **{{ui:hudDomain.toggle.show}}** / **{{ui:hudDomain.toggle.hide}}**（页头） | 总开关；页头下方显示当前状态 |
| **{{ui:monsterMonitor.autoHideInDailyScenes.label}}** | 在日常场景自动隐藏浮窗 |
| **{{ui:hudEdit.open}}** | 拖动、缩放各区域；无实时数据时显示占位预览 |
| **{{ui:hudTextStyle.base.title}}** | 打开 **{{ui:overlay.style.followBase}}** 的面板跟随这里的文字阴影和背景 |

怪物监控有自己的**配置子方案**，在页头右侧的下拉里切换、新建、重命名、删除，总方案会引用其中一个，见 [监控方案](../app/loadouts.md)。

## 页面结构

标签按 **{{ui:monsterMonitor.tabGroups.target}}**、**{{ui:monsterMonitor.tabGroups.team}}**、**{{ui:monsterMonitor.tabGroups.alert}}** 分组，窗口较窄时整组换行。每个标签顶部的 **{{ui:hudPanel.showOnOverlay}}** 决定对应区域是否出现在怪物遮罩中，标签上的绿点表示已显示。

| 标签 | 文档 | 例 |
| --- | --- | --- |
| **{{ui:monsterMonitor.tabs.buff}}** | [目标 Buff](./buff.md) | [盯住自己挂的易伤，快掉时提醒](./examples/vulnerability.md) · [监听罗罗拉幻想 Buff 与叠层](./examples/lorola.md) |
| **{{ui:monsterMonitor.tabs.teammate}}** | [队友 Buff](./teammate.md) | [辅助确认全队增益都在](./examples/team-buffs.md) |
| **{{ui:monsterMonitor.tabs.teammateCd}}** | [队友 CD](./teammate-cd.md) | [在队伍栏旁看队友的减伤](./examples/teammate-cd-slots.md) |
| **{{ui:monsterMonitor.tabs.hate}}** | [仇恨列表](./hate.md) | [输出时避免 OT](./examples/avoid-ot.md) |
| **{{ui:monsterMonitor.tabs.stun}}** / **{{ui:monsterMonitor.tabs.hp}}** / **{{ui:monsterMonitor.tabs.fantasy}}** | [韧性、生命与队友幻想](./status.md) | [卡破防和斩杀线爆发](./examples/break-burst.md) |
| **{{ui:monsterMonitor.tabs.roster}}** | [战斗名单](./roster.md) | [拉一群怪时看清全场血量](./examples/roster-pull.md) |
| **{{ui:monsterMonitor.tabs.bossDbm}}** | [Boss DBM](./boss-dbm.md) | [给 Boss 技能起别名并语音预警](./examples/boss-alias.md) |
| **{{ui:monsterMonitor.tabs.monsterSkill}}** | [怪物技能](./monster-skill.md) | [精英怪危险读条提醒](./examples/elite-cast-warning.md) |
| **{{ui:monsterMonitor.tabs.entityDuration}}** | [实体持续](./entity-duration.md) | [显示镰车剩余时间](./examples/scythe-cart.md) |
| 各标签顶部的 **{{ui:hudPanel.showOnOverlay}}** | [浮窗显示与布局](./overlay.md) | [按职责摆好怪物遮罩](./examples/tank-overlay.md) |

## 和实时监控有什么不同

| | 实时监控 | 怪物监控 |
| --- | --- | --- |
| 看谁 | 你自己 | 你当前的目标 |
| 典型内容 | 技能 CD、自身 Buff、因子、属性 | 目标 Debuff、仇恨、韧性、Boss 技能 |
| 浮窗 | 实时监控遮罩 | 怪物遮罩 |

两者配置互不影响，可以同时开启。
