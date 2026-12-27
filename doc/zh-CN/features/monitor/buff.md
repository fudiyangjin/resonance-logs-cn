# Buff 监控

**{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.buff}}** 监控**你自己身上**的 Buff：持续时间、层数，快结束时告警，生效或失效时语音提醒。

> [!TIP]
> 想看的是 Boss 身上的 Debuff（例如你挂上的易伤）？那属于 [怪物监控 · Buff 监控](../monster/buff.md)。

## 添加 Buff

先在 **{{ui:skillBuff.mode.label}}** 中选择显示方式，见 [显示模式](#显示模式)。单独图标模式下，在搜索框中输入 **名称或 ID**，点击结果加入 **{{ui:skillBuff.icons.title}}**；分组模式下在各个分组里分别搜索添加。结果较多时会分页显示；即使某个 ID 不在内置表中，也可以直接按 ID 添加。

加入的 Buff 显示为一个标签，上面有三个按钮：

- **★**：置前显示，见 [优先显示](#优先显示)；
- **⚙**：修改名称、图标、告警和语音，见 [Buff 设置](#buff-设置)；
- **×**：移除。

不确定 Buff 叫什么？先开启 **{{ui:skillBuff.catchAll.label}}**（分组模式下把一个分组设为 **{{ui:skillBuff.groups.monitorAll}}**），浮窗会显示你当前获得的 Buff；找到目标后再精确添加，最后关闭开关。关闭 **{{ui:skillBuff.catchAll.label}}** 会清除这个网格在编辑布局里的位置。

> [!NOTE]
> 在哪里设置就在哪里显示：同一个 Buff 可以同时放在这里、[自定义监控](./custom-panel.md) 和 [Buff 覆盖率](./buff-coverage.md)，各区域互不影响。**{{ui:skillBuff.catchAll.label}}** 只显示其他已开启区域没有显示的 Buff，赛季因子 / 节点区可能用到的 Buff 也不会混进来。

### 分类快捷监听

**{{ui:skillBuff.categories.title}}** 可以一次性监听所有 **食物** 或 **炼金** Buff，出本前检查吃没吃药很方便。整个分类只占一个图标，显示其中正在生效的那个。

## 显示模式

在 **{{ui:skillBuff.mode.label}}** 中二选一：

| 模式 | 特点 |
| --- | --- |
| **{{ui:skillBuff.mode.individual}}** | 每个 Buff 单独一个图标，可分别拖动位置、调整大小 |
| **{{ui:skillBuff.mode.grouped}}** | 多个 Buff 归入一组，统一按行列排列 |

![独立模式](../../../shared/img/monitor/buff_2.png)

![分组模式](../../../shared/img/monitor/buff_1.png)

### 分组模式

在 **{{ui:skillBuff.groups.title}}** 中，每个分组是一张卡片：

- 点 **{{ui:skillMonitor.buff.group.new}}** 新建；删除分组前会确认，组内的 Buff 一起移除；
- 每组单独搜索添加 Buff，或开启 **{{ui:skillBuff.groups.monitorAll}}**：不在其他分组和显示区的 Buff 都显示在这一组。开启期间组内的单独选择变灰、暂不生效，关闭后恢复；
- 一键为分组添加或移除食物、炼金分类；
- 每组可设置 **{{ui:skillBuff.layout.iconSize}}**、**{{ui:skillBuff.layout.columns}}**、**{{ui:skillBuff.layout.rows}}**、**{{ui:skillBuff.layout.gap}}**，以及是否显示名称、剩余时间、层数。图标大小也可以在 [编辑布局](./overlay.md) 中拖动缩放，拖动时看到的就是松手后的效果（名称和时间文字大小不变）。
- 分组在浮窗上始终占满「每行个数 × 最多行数」的位置：编辑布局时空位显示为虚线格，提前留出图标填满后的空间。

### 无图标 Buff

没有游戏图标的 Buff 显示在 **{{ui:skillBuff.text.title}}** 中，以一行文字 + 进度条显示，可选 **{{ui:skillBuff.text.modern}}** 或 **{{ui:skillBuff.text.classic}}**，并用 **{{ui:skillBuff.text.max}}** 限制条数。在 [Buff 设置](#buff-设置) 中给它选一个图标后，会改为图标显示。它的样式和自定义监控区一样可调 **{{ui:panelStyle.rowWidth}}**；现代样式下还可调 **{{ui:panelStyle.rowHeight}}**、**{{ui:panelStyle.trackColor}}**，并打开 **{{ui:panelStyle.showIcon}}**：这里的 Buff 本身没有图标，只有「{{ui:skillMonitor.buff.composite.modeSequence}}」组合会显示当前生效成员的图标，其余行留出空位。

### 职业计数

游戏主界面那组职业计数（例如青岚骑士「追击身法」的风纹、雷影剑士的雷印层数、赤炎狂战士的评级字母）不在 Buff 区显示，而是资源区的「职业计数」分区，见 [资源分区](./overlay.md#资源分区)。

## 组合 Buff

有些效果要几个 Buff 同时存在才算触发。在本页选择区下方的 **{{ui:skillMonitor.buff.composite.title}}**（标题旁显示已建数量）中新建组合：填写名称，搜索并加入 2~8 个成员 Buff，设置 **{{ui:skillMonitor.buff.composite.condition}}**，还可以选一个成员的图标（不选则以文字显示）。

- **{{ui:skillMonitor.buff.composite.condition}}** 默认要求全部成员同时存在，也可以改为至少 k 个同时存在（k 可以是 1，即任意一个）；
- 组合持续到同时存在的成员少于所需数量为止。要求全部时，剩余时间就是最先结束的成员；例如 5 选 3、当前 4 个成员分别剩 10、8、6、4 秒时，组合剩 6 秒；
- 层数：要求全部时取成员中最小的层数；设置了至少 k 个时显示当前存在的成员数；
- 保存后，组合可以像普通 Buff 一样在本页、[自定义监控](./custom-panel.md)、[Buff 覆盖率](./buff-coverage.md)中搜索添加，搜索结果会标注「组合 Buff」，也能在 [Buff 设置](#buff-设置) 中设置告警和语音；
- 监听组合不影响成员 Buff 自己的显示；
- 组合和别名一样是全局设置，不随方案导出。导入的方案如果引用了本机没有的组合，这些引用会被自动移除；删除组合时，也会从所有方案中移除对它的引用。

### 显示方式：最急成员

**{{ui:skillMonitor.buff.composite.mode}}** 默认为 **{{ui:skillMonitor.buff.composite.modeJoint}}**，即上面描述的规则。如果建组合是为了方便盯住每个成员（例如几个需要轮流续上的 Buff），可以改为 **{{ui:skillMonitor.buff.composite.modeMostUrgent}}**：

- 任一成员存在时就显示一格，全部不在时不显示；这种方式下没有生效条件和图标可选；
- 有成员缺失时，这一格灰显缺失的成员并标「缺失」（多个缺失时取成员列表里排在前面的）；
- 没有缺失时，显示剩余时间最短的成员，图标、剩余时间和层数都跟随该成员；剩余时间相同时取排在前面的成员；
- 在文字区和自定义监控中，名称显示为「组合名·成员名」；
- Buff 覆盖率按任一成员存在统计；
- 语音播报按组合整体触发：开始 = 第一个成员出现，结束 = 最后一个成员消失，即将结束 = 最后一个成员到期前。想单独提醒某个成员，在 [Buff 设置](#buff-设置) 中展开该组合，给成员配置语音；
- 组合只占一格，不会隐藏成员自己的显示：成员如果还单独加在其他区域，会照常各显示一条。只想看一格时，把这些成员从对应区域删掉。

![成员都在时显示最快到期的成员](../../../shared/img/monitor/composite_4.zh-CN.png)

![有成员缺失时提示缺失的成员](../../../shared/img/monitor/composite_5.zh-CN.png)

完整设置步骤见 [用「最急成员」只看该补的那个属性交响](./examples/symphony-most-urgent.md)。

### 显示方式：依次接替

有些效果的持续和冷却是两个 Buff（例如「三色启示」和「三色启示-冷却」）。想在同一行先看持续、持续结束后接着看冷却，把 **{{ui:skillMonitor.buff.composite.mode}}** 改为 **{{ui:skillMonitor.buff.composite.modeSequence}}**：

- 按成员顺序显示第一个存在的成员：先加持续 Buff、再加冷却 Buff。成员前面会显示序号，点 **←**（{{ui:skillMonitor.buff.composite.moveEarlier}}）可以调整顺序；
- 名称、剩余时间、进度条和层数都跟随当前显示的成员，所以持续时显示「三色启示」，冷却时显示「三色启示-冷却」。想换个名字，在 [Buff 设置](#buff-设置) 中展开这个组合，在 **{{ui:buffSettings.members}}** 里给成员改名；
- 不管冷却 Buff 是和持续一起出现，还是持续结束后才出现，显示的都是排在前面的那个；
- 全部成员结束后这一行消失；勾选 **{{ui:skillMonitor.buff.composite.showReady}}** 后，改为显示「组合名 就绪」；
- 只以文字显示，没有图标，也没有生效条件可选。放在 [自定义监控](./custom-panel.md) 里最合适；勾选了 **{{ui:skillMonitor.customPanel.entries.stateOnly}}** 时，成员存在显示「激活」，都不在时显示「未激活」（或「就绪」）；
- 组合的倒计时告警对每个阶段都生效；
- Buff 覆盖率按任一成员存在统计；
- 语音播报按组合整体触发：开始 = 第一个成员出现，结束 = 全部成员结束（也就是就绪），即将结束 = 最晚结束的成员到期前。冷却 Buff 和持续一起出现时，「即将结束」就是「就绪前几秒」；
- 和其他组合一样，不会隐藏成员自己的显示；
- 旧版本收到分享的这种组合，会把它当成「全部同时存在」的普通组合。

## 优先显示

每个方案一张 **{{ui:priorityList.title}}** 表，单独图标、各个分组和文字 Buff 面板都按它排序：

- 只需挑几个要排在前面的 Buff，其余按默认顺序显示，不必给所有 Buff 排序；
- 在 Buff 标签上点 **★** 即可置前，再点一次取消；也可以在表中搜索添加任意 Buff，包括只靠「显示全部」显示的 Buff；
- 用 ↑ ↓ 调整先后，× 移出表。把 Buff 从显示区移除时，它在表中的位置会保留。

> [!NOTE]
> 旧版本的全局优先级和各分组的组内优先级，升级后合并为这一张表：先全局，再按分组顺序接上各组的置前 Buff，浮窗中的顺序不变。

## Buff 设置

**{{ui:buffSettings.tab}}** 子标签集中管理 Buff 的名称、图标、倒计时告警和语音播报：

- 列出本方案用到的所有 Buff（单独图标、分组、[自定义监控](./custom-panel.md)、[Buff 覆盖率](./buff-coverage.md)、资源条倒计时和计数圆环、置前表），一行一个，标出用在哪里、已经设置了什么；展开一行就地修改；
- 其他标签页 Buff 上的 **⚙** 打开同一个编辑器；
- 顶部的搜索框按名称或 ID 筛选列表，同时列出不在列表里的匹配 Buff，点一下就地展开。按分类监控的 Buff 不逐个列出，要单独设置时也在这里搜索；
- 任意 Buff 都能改名称和图标，不需要先监控；
- 设置过名称或图标、但本方案没有用到的 Buff 单独列在后面，可以修改或恢复默认；
- 被用到的 [组合 Buff](#组合-buff) 也会列出，名称下方列出成员，搜索成员名也能找到它。展开后可以改组合名称、设置告警和语音；在 **{{ui:buffSettings.members}}** 里展开某个成员，可以改它的名称和图标、配置语音（成员的告警跟随组合）。成员的语音在组合不再显示、或成员被移出组合时一起删除；改过名的成员不会出现在后面的「没有用到」列表里。增删成员、顺序和条件在 **{{ui:skillMonitor.tabs.buff}}** 页修改。

### 名称与图标

| 设置 | 作用 | 生效范围 |
| --- | --- | --- |
| **{{ui:buffSettings.name}}** | 给名称不直观的 Buff 起别名，例如把「[热枕]」显示为「生命波动」 | 所有方案共用 |
| **{{ui:buffSettings.icon}}** | 为 Buff 选择自定义图片作为图标 | 所有方案共用 |

名称同时用于 [因子区](./custom-panel.md#因子配置区) 中 Buff 效果的显示名；[怪物监控](../monster/buff.md) 也使用同一份名称。

来源为幻想的 Buff，在能识别幻想阶数时会显示为「名称 | n阶」。

### 倒计时告警

在 **{{ui:buffSettings.alert}}** 中点 **{{ui:buffSettings.alertAdd}}**：剩余时间 ≤ 设定秒数时用指定颜色高亮，可选**闪烁**。秒数直接输入，范围 0.1–3600 秒，精度 0.1 秒，输入后回车或点别处生效。适合盯快要断掉的增益。

想让单个限时 Buff 全程高亮，可以把告警秒数设为该 Buff 的持续时间并关闭**闪烁**。例如，持续 2 分钟的 Buff 填 120 秒即可。永久 Buff（∞）不会触发倒计时告警。

告警属于当前方案。Buff 要先加入某个显示区（单独图标、分类、分组、自定义监控、资源条）或置前表，才能设置告警和语音；从这些位置全部移除后，告警和语音会一起删除。只出现在 [Buff 覆盖率](./buff-coverage.md) 中的 Buff 不算。资源区计数圆环用到的 Buff（如月刃「神罚之镰」的两个 Buff）只能配置语音：圆环不显示告警。

### 语音播报

在 **{{ui:monitorUi.voice}}** 中添加规则（Buff 同样要先加入显示区，见上一节），可选 **生效时 / 剩 x 秒 / 失效时 / 叠层时** 四种事件，文案可以自动生成、自定义或引用短句库。详见 [语音播报](../voice/README.md#在功能页绑定播报)。

**{{ui:voice.binding.event.stacks}}** 在层数叠到设定的 N 层及以上时播报，可以和「生效时」同时开启。N 旁边可选：

- **{{ui:voice.binding.stacks.repeat.once}}**：从不到 N 层叠到 N 层及以上时播一次；层数降到 N 层以下（包括 Buff 消失）后，再叠上来会再播。
- **{{ui:voice.binding.stacks.repeat.everyLayer}}**：达到 N 层时播，之后每多叠一层再播一次；层数下降不播。

自动文案分别是「名称已叠到N层」和「名称叠层」。同一条播报 2 秒内不重复，叠得很快时中间几层可能不念。

![Buff 语音播报配置](../../../shared/img/voice/voice_1.png)

## 常用 Buff 参考

可以直接在搜索框中输入下表的搜索名：

| 类型 | 幻想 | 搜索名 | Buff ID |
| --- | --- | --- | --- |
| 增益 | 山贼头目 | 山贼增伤 | 2110065 |
| 增益 | 塔塔 | 塔塔免死 | 2110061 |
| 增益 | 蒂娜 | 冷却缩减 | 2110034 |
| 增益 | 巴西利斯克 | 巴西增伤 | 2110125 |
| 增益 | 卡特格里夫 | 卡特增伤 | 2110140 |
| 幻想 CD | 卡特格里夫 | 卡特CD | 2110049 |
| 幻想 CD | 蒂娜 | 蒂娜CD | 2110056 |
| 幻想 CD | 塔塔 | 塔塔CD | 2110055 |
| 幻想 CD | 复活类 | 复活CD | 2110057 |
| 幻想 CD | 巴西利斯克 | 巴西CD | 2110050 |

挂在怪物身上的易伤、增伤（如蜂巢易伤、罗罗拉增伤）见 [怪物监控 · Buff 监控](../monster/buff.md#常用-debuff-参考)。

## 例

- [蒂娜 CD 转好时语音提醒](./examples/tina-cd.md)
- [用组合 Buff 监控「属性交响」3 层效果](./examples/attribute-symphony.md)
- [用「最急成员」只看该补的那个属性交响](./examples/symphony-most-urgent.md)