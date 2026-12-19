# 播放与提醒

本页介绍播报在实战中如何排队和播放、如何在文案中带上幻想阶数，以及排本时的匹配提醒。

## 播放设置

在 **{{ui:routes.tools.voice}} → {{ui:voice.tabs.overview}}** 中：

- **{{ui:voice.overview.enabled}}**：总开关，关闭后所有播报都不会播放。
- **音量**：所有播报共用。
- **{{ui:voice.overview.stopPlayback}}**（页面右上角，各标签页都有）：立即停止正在播放的语音（包括试听），并丢掉排队中的；之后触发的播报照常播放。
- 模型文件、生成加速和生成引擎的状态在 **{{ui:voice.tabs.advanced}}** 中。

## 优先级与队列

战斗中可能同时触发好几条播报。每条播报都可以设置 **{{ui:voice.binding.priority}}**：

| 档位 | 建议用途 |
| --- | --- |
| **{{ui:voice.binding.priority.default}}** | 不重要的提示 |
| **{{ui:voice.binding.priority.low}}** / **{{ui:voice.binding.priority.medium}}** | 日常循环提醒，如 Buff 就绪 |
| **{{ui:voice.binding.priority.high}}** | 需要马上反应的，如 Boss 大招 |
| **{{ui:voice.binding.priority.urgent}}** | 不处理就会团灭的机制 |

同一优先级的播报不会互相打断，按顺序逐条播放。在 **{{ui:voice.overview.queuePolicy}}** 中还可以开启：

- **{{ui:voice.overview.queue.drop}}**：高峰时丢掉排在后面的低优先级播报，避免提醒越积越晚。
- **{{ui:voice.overview.queue.interrupt}}**：只有优先级**严格高于**当前播报的事件才能打断它。

> [!TIP]
> 大部分播报保持默认或低优先级，只把少数真正关键的设为高或紧急，打断才有意义。

## 幻想阶数占位符

部分 Buff 由幻想施加，其来源幻想有 **0～5 阶**。想在播报中说出阶数，可以在 **生效时 / 失效时** 的自定义文本中写占位符：

| 占位符 | 说明 |
| --- | --- |
| `${阶数}` | 中文写法 |
| `${remodelLevel}` | 与上面等价 |

两个占位符都按本条播报语言展开。5 阶时，中文为 `5阶`，日文为 `5階`，英文为 `Tier 5`。例如，日文文案「ティナ${remodelLevel}が発動」会读作「ティナ5階が発動」。占位符以外的文字保持原样。

- 可用于**实时监控 Buff** 和**怪物 Buff** 的生效与失效、个人 Buff 的 **{{ui:voice.binding.event.stacks}}**，以及 [队友幻想](../monster/status.md#队友施放播报) 的 **{{ui:voice.binding.event.cast}}**。「剩 x 秒」、计数器、Boss DBM 和副本机制不会展开阶数。
- 应用会为 0～5 阶各生成一条音频，再加一条去掉占位符的兜底文案，用于识别不到阶数的情况。
- **试听**按 5 阶示例播放（5 阶另设了语音时，按没有另设的最高阶）；实战中按当次识别到的阶数选择音频。
- 改完文案后记得到 **{{ui:voice.tabs.overview}}** 中 **{{ui:voice.bindings.generateMissing}}**。

### 按阶数播不同的语音

在上面这几处开启播报后，下方有 **{{ui:voice.binding.tierRanges.add}}**。每一行选一个阶数范围，以及这几阶要播的内容：自动生成、自定义文本（也能写 `${阶数}`）或短语库引用；每一行都能单独生成和试听。自动文案和自定义文本可按行选择语言和音色。行内的「跟随默认」使用全局默认播报语言。

例如 0～4 阶播「蒂娜来了」、5 阶播「满阶蒂娜」：把上面的语音写成「蒂娜来了」，再加一行「5 阶 至 5 阶」，填「满阶蒂娜」。

- 各行的阶数范围不会重叠。没有被任何一行覆盖的阶数，以及识别不到阶数时，播上面的语音。 指定了分段但该语言的音频尚未生成时，这一段暂时不播报。
- 一行的文本不带 `${阶数}` 时，这几阶共用一条音频；带的话每阶各生成一条。
- 阶数在 Buff 出现、叠层、消失或队友施放的那一刻确定。Buff 还在时被别人用更高阶刷新，不会重复触发生效播报。
- 导出配装和分享方案时会一起带上。

浮窗中能识别来源幻想阶数的 Buff，也会显示为「名称 | n阶」，与是否配置语音无关。完整示例见 [例：蒂娜 CD 转好时语音提醒](../monitor/examples/tina-cd.md)。

## 匹配提醒

**{{ui:voice.tabs.alerts}}** 可以在切出游戏时提醒你排本进度，三种通知可以分别开启：

| 通知 | 何时触发 | 预置播报内容 |
| --- | --- | --- |
| **{{ui:voice.alerts.matchReady.title}}** | 匹配成功，需要你点确认 | {{ui:voice.alerts.autoText.matchReady}} |
| **{{ui:voice.alerts.readyCheck.title}}** | 队长发起准备确认 | {{ui:voice.alerts.autoText.readyCheck}} |
| **{{ui:voice.alerts.teamVote.title}}** | 队伍发起进本投票 | {{ui:voice.alerts.autoText.teamVote}} |

三种提醒都自带中文、日文和英文录音。打开 **{{ui:voice.overview.enabled}}**，在每条预置提醒中选好 **{{ui:voice.binding.generationLanguage}}** 即可播放，无需安装模型。改为自定义文本后，需要先生成音频。

## 例

- [挂机排本时听到匹配成功](./examples/match-found.md)
