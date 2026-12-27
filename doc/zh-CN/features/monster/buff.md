# 目标 Buff

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.buff}}** 配置在怪物 Buff 区中显示目标身上的哪些 Buff。

## 独立面板

在页面顶部选一个面板，再搜索要放进去的 Buff。例如，把自己维持的易伤放在技能栏旁的面板，把团队机制放在 Boss 血条旁的面板。点 **{{ui:monsterBuffPanel.add}}** 可添加面板；每个面板都能单独改名（默认面板除外）、设置样式，并在编辑布局时移动和缩放。

每个 Buff 只占一个面板。搜索结果会标出它当前所在的面板，点「移到当前面板」即可移动，来源、优先级、告警和语音都会保留。删除自建面板会把其中的 Buff 移回默认面板。旧版的配置和布局也会出现在默认面板。

## 两种监控方式

页面上有两张卡片，各自搜索添加：

| 方式 | 显示条件 | 适合 |
| --- | --- | --- |
| **{{ui:monsterMonitor.buffGroups.self.title}}** | 只显示**你**施加到目标身上的 | 自己负责维持的易伤、DoT |
| **{{ui:monsterMonitor.buffGroups.global.title}}** | 不论谁施加，目标身上有就显示 | Boss 自身的机制 Buff、团队共享的 Debuff |

同一个 Buff 只能属于其中一种；在另一张卡片中添加会自动转移过去。

开启 **{{ui:monsterMonitor.buffGroups.self.monitorAll}}** 后，已经分组的 Buff 继续在指定面板显示，其余自身施加的 Buff 出现在默认面板。监控期间也可以搜索、分组和调整优先级。

加入的 Buff 显示为标签：**★** 置前显示，**⚙** 修改名称、告警和语音，**×** 移除。

页面底部的 **{{ui:panelStyle.title}}**（默认折叠）可调行间距、字号、**{{ui:panelStyle.rowWidth}}**、**{{ui:panelStyle.rowHeight}}**、名称 / 数值 / 进度条颜色与透明度、**{{ui:panelStyle.trackColor}}**，还可以打开 **{{ui:panelStyle.showIcon}}**。宽度和条高的用法见 [自定义监控](../monitor/custom-panel.md#监控区样式)；想让多个面板外观一致，可以用 [共享样式](../monitor/custom-panel.md#共享样式)。

## 优先显示

**{{ui:priorityList.title}}** 只需挑几个要排在前面的 Buff，其余按默认顺序显示；在 Buff 标签上点 **★** 也能置前。可以搜索添加任意 Buff，包括只靠「{{ui:monsterMonitor.buffGroups.self.monitorAll}}」显示的 Buff。把 Buff 从监控中移除时，它在表中的位置会保留。

## Buff 设置

**{{ui:buffSettings.tab}}** 子标签列出目标 Buff（仅自身施加、全局监控）和 [队友 Buff](./teammate.md)，展开一行就地修改；Buff 标签上的 **⚙** 打开同一个编辑器。

| 设置 | 作用 |
| --- | --- |
| **{{ui:buffSettings.name}}** | 浮窗中显示的名称，与 [实时监控](../monitor/buff.md) 共用同一份，所有方案共用 |
| **{{ui:buffSettings.alert}}** | 剩余 ≤ 设定秒数时高亮，可选闪烁；秒数直接输入，0.1–3600 秒，精度 0.1 秒 |
| **{{ui:monitorUi.voice}}** | 生效时 / 剩 x 秒 / 失效时播报，见下文 |

告警和语音只能给已加入两张卡片之一的 Buff 设置（开启「{{ui:monsterMonitor.buffGroups.self.monitorAll}}」时任何 Buff 都可以）；Buff 从监控中移除后，它的告警和语音会一并清理。队友 Buff 只能改名称。

## 语音播报

在 **{{ui:buffSettings.tab}}** 的 **{{ui:monitorUi.voice}}** 中可以为已监控的 Buff 配置 **生效时 / 剩 x 秒 / 失效时** 播报。来源范围由 Buff 所在的卡片决定，[语音总览](../voice/README.md) 中也会标出：

- **{{ui:monsterMonitor.buffVoice.scope.localPlayerSource}}**：严格按你施加的那一份判断，队友挂的同名 Buff 不会触发或延长你的播报；
- **{{ui:monsterMonitor.buffVoice.scope.anySource}}**：按 Buff 整体是否存在判断，多人施加时第一份出现算生效、最后一份消失算失效。

## 常用 Debuff 参考

| 幻想 | 搜索名 | Buff ID | 效果 |
| --- | --- | --- | --- |
| 剧毒蜂巢 | 蜂巢易伤 | 2110099 | 怪物易伤 |
| 罗罗拉 | 罗罗拉增伤 | 2110111 | 怪物增伤 |
| 罗罗拉 | 罗罗拉叠层增伤 | 2110135 | 叠层增伤 |

玩家侧的增益和幻想 CD 见 [实时监控 · Buff 监控](../monitor/buff.md#常用-buff-参考)。

## 例

- [盯住自己挂的易伤，快掉时提醒](./examples/vulnerability.md)
- [监听罗罗拉幻想 Buff 与叠层](./examples/lorola.md)