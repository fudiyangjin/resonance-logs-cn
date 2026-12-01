# 韧性、生命与队友幻想

这三个标签分别对应怪物遮罩中的三块区域，都跟随当前目标。

## 韧性条

**{{ui:monsterMonitor.tabs.stun}}** 显示目标的当前韧性 / 最大韧性，降到 0 即破防。适合队伍配合在破防窗口集中爆发。

**{{ui:monsterMonitor.stun.styleTitle}}** 可以调整颜色与尺寸。

## 生命条

**{{ui:monsterMonitor.tabs.hp}}** 显示目标的生命值与百分比，适合卡阶段转换或斩杀线。

**{{ui:monsterMonitor.hp.styleTitle}}** 可以调整颜色与尺寸。

## 队友幻想

**{{ui:monsterMonitor.tabs.fantasy}}** 显示队友刚释放的共鸣幻想。

- 开启 **{{ui:monsterMonitor.fantasy.showAll}}**，列出所有队友幻想；
- 或按名称 / 技能 ID 搜索，只显示你关心的几个。

**{{ui:monsterMonitor.fantasy.styleTitle}}** 可以调整行距、字号和颜色。

### 队友施放播报

**{{ui:monsterMonitor.fantasy.voice.title}}** 在队友施放所选幻想时播报，默认文案如「队友蒂娜已释放」。

- 搜索幻想名称或技能 ID 添加，开启 **{{ui:voice.binding.event.cast}}** 后才会保存；
- 只播报队伍里的其他人：自己施放不播（自己的幻想在 [技能 CD](../monitor/skill-cd.md) 里设置），附近不在队伍里的玩家也不播；20 人团时团里所有人都算；
- 这份列表和上面的面板列表、**{{ui:monsterMonitor.fantasy.showAll}}**、浮窗是否显示都无关；
- 可以 [按施放者的幻想阶数播不同的语音](../voice/playback.md#按阶数播不同的语音)，例如满阶的时间法令单独提醒；
- 文案里不能带队友的名字：语音是按文字提前生成的。几名队友同时放同一个幻想只播一次。

> [!NOTE]
> **韧性条区**、**生命条区** 默认关闭，需要分别在 **{{ui:monsterMonitor.tabs.stun}}**、**{{ui:monsterMonitor.tabs.hp}}** 标签顶部打开 **{{ui:hudPanel.showOnOverlay}}**。

## 例

- [卡破防和斩杀线爆发](./examples/break-burst.md)
