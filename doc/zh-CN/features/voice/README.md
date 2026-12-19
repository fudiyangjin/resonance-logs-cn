# 语音播报

**{{ui:routes.tools.voice}}** 可以在关键时刻用语音提醒你：蒂娜 CD 好了、易伤快掉了、Boss 要放大招了、匹配成功待确认……不用一直盯着浮窗。

新安装默认使用 **{{ui:voice.cloud.calm}}**，联网即可生成。音色由服务指定，不能手动更换。生成时，文本会发送给第三方 AI 语音服务。试听和战斗播报都使用本机保存的音频。升级会保留原来的选择。

## 工作方式

使用语音播报分两步：

1. **决定什么时候播、播什么**：在 Buff、技能 CD、怪物监控等功能页中，为某个事件绑定一句播报。
2. **把文字变成声音**。可以使用云端语音、本地模型或配置好的 HTTP 服务生成播报，也可以直接导入录音。详见 [音色与短句](./voices.md)。

## 快速开始

1. 在 **{{ui:voice.tabs.overview}}** 中打开 **{{ui:voice.overview.enabled}}**，调整音量。
2. 使用默认的 **{{ui:voice.cloud.calm}}** 时，直接进入下一步。若要更换音色，请在 **{{ui:voice.tabs.voices}}** 中选择。仅使用本地模型生成时，才需要在 **{{ui:voice.tabs.advanced}} → {{ui:voice.model.title}}** 中选择下载源并点 **{{ui:voice.model.install}}**。
3. 到功能页绑定一条播报（见下文）。
4. 回到 **{{ui:voice.tabs.overview}}**，点 **{{ui:voice.bindings.generateMissing}}** 即可开始生成。
5. 点 **{{ui:voice.bindings.tryPlay}}** 试听，没问题就可以进游戏了。

![播报总开关与音量](../../../shared/img/voice/v0.4/overview.zh-CN.png)


> [!TIP]
> 使用本地模型时，**{{ui:voice.tabs.advanced}}** 中的 **{{ui:voice.backend.title}}** 保持 **{{ui:voice.backend.auto}}** 即可；显卡支持 Vulkan 时生成会快很多。如果显示 **{{ui:voice.backend.missing}}**，安装 Vulkan 运行时后点 **{{ui:voice.overview.status.refresh}}**，或者改用 CPU。

## 中文界面也能播日文

在 **{{ui:voice.tabs.overview}}** 设置 **{{ui:voice.overview.defaultLanguage}}**。初始为「跟随界面」，也可以固定为中文、日文或英文。只想让某个 Buff 播日文时，保持全局设置不变，在这个 Buff 的事件里把 **{{ui:voice.binding.generationLanguage}}** 设为 **{{ui:voice.language.jaJP}}**。

- 选 **{{ui:voice.binding.source.auto}}** 时，先看生成按钮上方的日文预览。例如「救护」生效时会播「救護が発動」。你设置的别名会保留原文。
- 选 **{{ui:voice.binding.source.custom}}** 时，直接输入「ティナ、準備完了」等日文。应用会把所选语言和原文交给语音服务，不会根据文字猜语言或自动翻译。
- 选 **{{ui:voice.binding.source.phrase}}** 时，使用短句已有的语言和音频。

切换语言后，若没有对应音频，这条播报和它的倒数都会暂停。点 **{{ui:voice.binding.generate}}**，或到 **{{ui:voice.tabs.overview}}** 点 **{{ui:voice.bindings.generateMissing}}**。要恢复全局设置，把这一条的语言选回「跟随默认」。

## 在功能页绑定播报

以 **{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.customPanel}}** 里的「风雷之力」为例，点击该行的 **{{ui:buffSettings.settings}}** 打开完整弹窗。

![在 Buff 监控中配置播报](../../../shared/img/voice/v0.4/bind.zh-CN.png)

1. 先把想监控的 Buff 加入显示区，再打开该行的设置。
2. 勾选事件：**{{ui:voice.binding.event.gained}}**、**{{ui:voice.binding.event.expiring}}**、**{{ui:voice.binding.event.lost}}**。
3. 为每个事件选择文案来源：
   - **{{ui:voice.binding.source.auto}}**：按名称和事件自动生成，例如「蒂娜 失效」。
   - **{{ui:voice.binding.source.custom}}**：自己写，例如「蒂娜好了」。幻想 Buff 还可以带上阶数，见 [幻想阶数占位符](./playback.md#幻想阶数占位符)。
   - **{{ui:voice.binding.source.phrase}}**：选短句库中已有的短句，包括自己导入的音频。
4. 按需设置 **{{ui:voice.binding.priority}}**，然后点 **{{ui:voice.binding.tryPlay}}**。显示 **{{ui:voice.binding.pendingGeneration}}** 说明还没生成音频。

所有可以绑定播报的地方：

| 位置 | 可用事件 | 例 |
| --- | --- | --- |
| [实时监控 · Buff](../monitor/buff.md) | 生效时 / 剩 x 秒 / 失效时 / 叠层时（达到 N 层起，只播一次或每层都播） | [蒂娜 CD 转好时语音提醒](../monitor/examples/tina-cd.md) |
| [实时监控 · 技能 CD](../monitor/skill-cd.md) | 释放时 / 就绪时 / 就绪前 x 秒 | — |
| [实时监控 · 自定义面板计数器](../monitor/custom-panel.md) | 达到目标时 / 剩 x 秒（有计时的槽位） | — |
| [怪物监控 · Buff](../monster/buff.md) | 生效时 / 剩 x 秒 / 失效时 | [盯住自己挂的易伤，快掉时提醒](../monster/examples/vulnerability.md) |
| [怪物监控 · Boss DBM](../monster/boss-dbm.md) | 触发时 / 剩 x 秒 | [给 Boss 技能起别名并语音预警](../monster/examples/boss-alias.md) · [用自己的音效提醒 Boss 大招](./examples/custom-sfx.md) |
| [怪物监控 · 实体持续时间](../monster/entity-duration.md) | 出现时 / 剩 x 秒 / 消失时 | [显示镰车剩余时间](../monster/examples/scythe-cart.md) |
| [怪物监控 · 怪物技能](../monster/monster-skill.md) | 触发时 | — |
| [怪物监控 · 战斗名单技能](../monster/roster.md) | 触发时 / 就绪前 x 秒 | — |
| [怪物监控 · 队友幻想](../monster/status.md#队友施放播报) | 释放时（可按阶数分段） | — |
| [副本机制 · 机制语音播报](../minimap/README.md#机制语音播报) | 各副本已接入的机制 | [团本开荒前的小地图设置](../minimap/examples/raid-setup.md) |
| [{{ui:voice.tabs.alerts}}](./playback.md#匹配提醒) | 匹配成功 / 准备确认 / 进本投票 | [挂机排本时听到匹配成功](./examples/match-found.md) |

注意几点：

- 技能播报只针对自己，不需要把技能加入技能 CD 监控。多层充能技能**每恢复一层**都会播报「就绪」，「就绪前 x 秒」也对每一层生效。
- 「剩 x 秒」「就绪前 x 秒」默认在剩 x 秒时**开始**念。秒数旁有两个开关，默认都不勾选：
  - **{{ui:voice.binding.finishBefore}}**：按语音长度提前开口，在剩 x 秒时正好**念完**（3 秒的语音设 5 秒，会在剩 8 秒时开口）。语音还没生成时无从得知长度，按不提前处理。
  - **{{ui:voice.binding.countdown}}**：语音念完后逐秒倒数，每个数字落在对应的那一秒上，最多从 10 开始数。和上一项一起勾选时从 x 开始数；只勾选这一项时，从语音念完后剩下的整秒开始数（3 秒的语音设 5 秒，念完后数「2、1」）。倒数跟随这条播报的语言。应用自带三种语言的数字。想换成自己的音色，在 **{{ui:voice.tabs.voices}}** 页底部的 **{{ui:voice.countdown.title}}** 里把 **{{ui:voice.countdown.source}}** 改为 **{{ui:voice.countdown.source.custom}}** 并生成。自己生成的数字和预置数字分开保存，随时可以切回 **{{ui:voice.binding.source.preset}}**；还没生成的数字会用同一语言的预置音频。
  - 倒数和其他语音**同时播放**，不会互相等待；同一时刻只有一个倒数在数，优先级更高的可以接管。
  - 倒数跟着对象的真实剩余时间走：Buff 被续上、技能被减 CD、机制重新触发时，没数完的数字立即停下，等新的时间走到 x 秒时重新播报并倒数；对象消失则直接停止。
- 「剩 x 秒」「就绪前 x 秒」：如果剩余时间被更新（如减 CD、Buff 被缩短、机制重新触发）刚好越过 x 秒（不超过 1.5 秒），会立即补播一次；越过得更多（比如设 5 秒却只剩 3 秒）或已经结束的不补播，排队等前一条语音超过 1.5 秒的也不再播。刚出现时剩余就不足 x 秒的不播报。
- 实体的「剩 x 秒」需要为条目设置持续时间；实体提前消失时只播「消失」。
- 实体播报按实体 ID 记录，修改范围（仅自己 / 任意）后照常有效。在怪物监控页点 **{{ui:hudDomain.toggle.hide}}** 只会隐藏浮窗，实体播报照常工作。
- 播报跟随它的对象：删除实体或 DBM 条目、把 Buff 移出监控列表时，对应的播报设置会一起删除。技能播报有自己的列表，在技能 CD 页切换职业时清空。这只影响当前方案，其他方案里同一对象的播报不受影响。

## 播报总览

**{{ui:voice.tabs.overview}}** 页上方是播放设置、默认音色和默认播报语言，下方汇总所有功能页中的播报，按来源分组，显示每一条的对象、事件、文案来源、**{{ui:voice.bindings.column.voice}}**、优先级和状态。请到对应功能页新建播报。

- 状态为 **{{ui:voice.bindings.status.pending}}** 时，点 **{{ui:voice.bindings.generateMissing}}**。
- 音色列标为黄色（**{{ui:voice.overview.filter.mismatched}}**）时，说明音频是用别的音色生成的，点 **用当前音色重新生成** 更新。只更换默认音色且语言不变时，更新前仍会播放原音频。
- 可以用上方的筛选只看待生成或音色不一致的播报。
- 点「前往…」跳转到对应功能页修改。

> [!NOTE]
> 语音绑定随各自的监控方案保存。切换或导入 [监控方案](../app/loadouts.md) 后，建议到播报总览看一眼是否都是 **{{ui:voice.bindings.status.ready}}**，换电脑后通常需要重新生成一次。不同方案为同一对象写了不同文案时，各自的音频互不覆盖，来回切换不需要重新生成。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 试听提示播放失败 | 确认这条播报已生成音频。若尚未生成，使用云端语音时请检查网络，使用本地模型时请确认模型已安装 |
| 生成加速显示不可用 | 安装 Vulkan 运行时后点 **{{ui:voice.overview.status.refresh}}**，或改用 CPU / 自动 |
| 提示已有语音操作正在进行 | 等待当前下载或生成完成，或者取消后再试 |
| 副本机制页看不到可播报项 | 当前副本尚未接入机制语音 |
| 写了 `${阶数}` 但播报没有阶数 | 见 [幻想阶数占位符](./playback.md#幻想阶数占位符) |
| 微调音色不可用 | 见 [方式三：微调音色（进阶）](./voices.md#方式三微调音色进阶) |

## 例

- [为 Buff 设置语音播报并生成](./examples/buff-voice.md)
