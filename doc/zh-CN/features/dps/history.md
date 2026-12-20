# 历史记录

**{{ui:routes.tools.dps}} → {{ui:routes.dps.history}}** 保存每一场自动切分的战斗，可以随时打开复盘。

浮窗回看时，点击 **{{ui:dps.config.openReview}}** 可在主窗口打开同一场战斗，浮窗保留当前位置。你仍可在浮窗切换前后场或返回实时。

![历史记录](../../../shared/img/dps/dps_3.png)

## 在实时窗口查看历史

实时窗口也可以直接打开历史记录，不必先回到主窗口：

1. 在 **{{ui:routes.dps.settings}} → {{ui:dps.config.live}} → {{ui:themes.header.title}}** 中开启 **显示历史按钮**。
2. 点击实时窗口标题栏的历史按钮，按场景、Boss、玩家或 UID 搜索，也可以使用当前场景、当前 Boss、今天和收藏等快捷筛选。
3. 选择一条记录后，实时窗口中的 DPS、HEAL、TANKED、DEATH 页面都会切换到这场战斗；顶部横幅可以切换更早或更晚的记录，或返回实时数据。

![实时窗口查看历史记录](../../../shared/img/changelog/v0.2.6_1.zh-CN.png)

实时窗口历史中的 DPS 页和技能页支持目标筛选，只查看对某个目标的伤害。查看历史期间如果实时开始了新战斗，横幅会提示 **战斗中**，不会自动切回实时；重置、暂停等实时控制按钮也会暂时隐藏。

![实时窗口历史技能明细](../../../shared/img/changelog/v0.2.6_2.zh-CN.png)

横幅中的 **{{ui:live.history.banner.coverage}}** 按钮可以打开这场战斗的覆盖率页：在 **{{ui:live.coverage.playersLabel}}** 条中选一名玩家，查看他每个监听 Buff 的覆盖率和触发次数。切换更早 / 更晚一场时停留在覆盖率页，再点一次按钮回到原来的统计页。只有在 [Buff 覆盖率](../monitor/buff-coverage.md) 中加入监听的 Buff 才有数据，完整流程见 [例：在实时窗口查看历史战斗的 Buff 覆盖率](./examples/live-buff-coverage.md)。

![实时窗口查看历史战斗的 Buff 覆盖率](../../../shared/img/dps/live_coverage_2.zh-CN.png)

### 在游戏浮窗查看本场配装

回看一场战斗时，在 **{{ui:live.tabs.dps}}**、**{{ui:live.tabs.heal}}** 或 **{{ui:live.tabs.tanked}}** 玩家表中点击职业图标，即可查看该玩家本场的配装。点击另一名玩家的职业图标可以换人。查看 **{{ui:history.build.recent}}** 时，先点横幅上的 **{{ui:dps.config.openReview}}**。

游戏浮窗（HUD）需要至少有一个图层正在显示，且未在编辑布局。只有职业图标可见、该玩家有本场配装记录时，点击图标才会打开配装。其他情况下，点击仍进入原来的明细页。

配装卡沿用[队伍栏旁的详情位置和缩放](../monster/teammate-cd.md)。无需组队或开启队友 CD。无法定位时，卡片显示在 HUD 基准屏中央。

切回游戏后卡片仍会保留，期间暂停用 Alt 或自定义快捷键查看实时队友详情。

- 再点同一图标、在实时窗口内右键，或在实时窗口获得焦点时按 Esc，即可关闭卡片。
- 离开玩家表、切换场次、返回实时数据、进入 **{{ui:hudEdit.open}}**，或隐藏、最小化实时窗口或 HUD 时，卡片会自动关闭。

## 历史列表

- **筛选**：按 **{{ui:history.list.filters.favorite}}**、首领、玩家、场景过滤；点 **{{ui:history.list.filters.favoriteOnly}}** 只看收藏。
- **批量删除**：勾选多条后点 **{{ui:history.list.actions.delete}}**，删除不可撤销。
- **分页**：底部可设置每页行数。

> [!NOTE]
> 默认保留 **200 条未收藏记录**，可在 [应用设置 → 历史记录](../app/README.md#历史记录) 中调整为 1–2000 条。修改后会在下次启动时按时间清理较早的记录。**加入收藏** 可以避免重要记录被清理后找不到。

## 查看玩家配装

在主窗口按玩家名或 UID 搜索，点击对应角色的 **{{ui:history.build.recent}}**。同名时可核对发行区和 UID。选择一套配装，展开 **{{ui:history.build.encounters}}** 回到对应战斗。在单场战斗中，点击玩家姓名可查看技能。点击姓名旁的职业图标，可查看该角色第一次造成伤害、治疗或承伤时的配装。

应用只记录本人和参战队友。本人优先使用已同步的专精加点和镶嵌因子，队友仅展示能确认的信息。首次参战后换装不会改写本场记录。缺少同步数据的场次仍能在单场查看，不计入近期配装次数。配装随本地战斗记录保留或删除，旧场次无法补录。

![近期配装示例，使用模拟数据](../../../shared/img/dps/player-build-history.zh-CN.png)

## 战斗详情

点击任意一条记录进入详情，顶部有四个标签：**{{ui:history.detail.tabs.damage}}**、**{{ui:history.detail.tabs.tanked}}**、**{{ui:history.detail.tabs.healing}}**、**{{ui:history.detail.tabs.death}}**。

右上角的操作：

| 按钮                                          | 作用                                       |
| --------------------------------------------- | ------------------------------------------ |
| **{{ui:history.detail.actions.addFavorite}}** | 收藏这场战斗，可在列表中快速筛选           |
| **编辑备注**                                  | 为这场战斗添加备注，备注会显示在历史列表中 |
| **在网站打开**                                | 在 resonance-logs.com 查看这场战斗         |
| **删除**                                      | 删除该记录                                 |

点击某位玩家可以查看技能明细（含最大 / 最小 / 平均伤害），以及 **伤害目标 / 治疗目标 / 伤害来源** 的拆分——例如确认你的伤害是打在 Boss 上还是小怪上。

## 时间轴

时间轴默认展开。只想看统计表时，点击 **{{ui:burst.overview}}** 和 **{{ui:burst.title}}** 右侧的 **{{ui:history.timeline.collapse}}**。需要复盘时，在原处点击 **{{ui:history.timeline.expand}}**。

总览和玩家明细共用同一个展开状态，切换战斗、切换配装或重启应用后仍会保留。收起后仍可查看 **{{ui:burst.title}}** 和 **{{ui:history.buffCoverage.title}}**。

详情页的 **{{ui:history.timeline.title}}** 把整场战斗按时间展开：

- **曲线**：**{{ui:history.timeline.series.instant}}** 反映当下输出的起伏，**{{ui:history.timeline.series.average}}** 反映整体走势；可选择要显示的队友曲线。
- **泳道**：**{{ui:history.timeline.lanes.boss}}** 泳道显示 Boss 技能，**{{ui:history.timeline.lanes.team}}** 泳道显示队友关键技能与幻想施放。

![历史时间轴](../../../shared/img/changelog/v0.2.1_2.png)

操作方式：**拖拽** 选出一段时间 · **Shift + 拖拽** 平移 · **滚轮** 缩放 · **双击** 重置 · 拖动底边调整高度。

选中一段时间后，页面上的伤害统计会**只按选区重新计算**；点 **{{ui:history.timeline.selection.zoomToRange}}** 可放大查看。

此时点击 **{{ui:history.timeline.collapseAndClear}}** 会恢复**全场统计**，保留当前玩家、目标和统计标签。再次展开时会显示整场战斗。

## 爆发复盘

在时间轴表头切到 **{{ui:burst.title}}**，选择持续技能、增益或战斗幻想作为来源，再选择轮次。增益可以是你自己的，也可以是队友的，队友增益按专精分组列出（例如协奏）。幻想每轮按设定的秒数计算，每个幻想各自记住时长。

例如想看「机械之力」期间队伍打得怎么样：来源选 **增益 · 自己 → 机械之力**，每次机械之力就是一轮。

- **{{ui:burst.coverage}}**：按拥有者分组（先是自己，再是各专精的队友），列出本轮出现过的所有已记录增益。每行是增益名、一条填充条和它在**整轮内的时间覆盖率**；填充条的长度就是覆盖率，不表示时间位置。同一组内按覆盖率从高到低排列。
- 玩家表：统计整轮。玩家表按同一时段、同一伤害目标比较历史伤害榜上的所有玩家，使用与历史 DPS 相同的展示列（含伤害占比）；来源是持续技能时，一轮从释放到完成。点击任意玩家可查看其在本轮内的技能组成，再返回本轮玩家表。
- **{{ui:burst.round}}**：下拉框里每轮显示开始时间和时长，方便挑选；标 * 的轮次记录不完整（没有记录到结束，或战斗先结束了）。
- 来源按本人专精记住，幻想时长按幻想记住，换一场战斗或重启后仍会沿用；本场没有记录到的来源会自动换成第一个。上次停在总览还是爆发复盘也会记住。
- 队友增益记住的是「队伍里的某个专精」，换了队友也能沿用。同一专精有多人时，任一人身上有就算生效。只统计伤害榜上的队友，路人不计。

**{{ui:burst.coverage}}** 默认展开。点击标题可收起或展开，收起后仍显示本轮的增益条目数。折叠状态与时间轴、总览中的 **{{ui:history.buffCoverage.title}}** 分开保存，切换轮次、查看玩家技能、换一场战斗或重启应用后仍会保留。

### 记录哪些内容

记录内容在 [应用设置 → 历史记录](../app/README.md#历史记录) 中设置，复盘面板里的 **{{ui:burst.recordSettings}}** 也能跳转过去。这些设置是全局的，不随配装或技能监控方案切换，只影响之后录制的战斗。

- **持续技能**：按职业添加；默认记录寒冰射线和灌注，关闭伤害浮窗也会记录。一轮从释放到完成，可能包含排队等待。同一技能连续释放时，完成按先后顺序配给最早未完成的那次释放。缺少完成记录的轮次会标记为不完整。
- **增益**：在你和所有可见玩家身上记录三部分增益：
  - 内置列表：协奏二档、三档和战斗幻想增益，始终记录，不占名额；
  - 「记录增益」列表（最多 64 个）；
  - 当前技能监控方案 [Buff 覆盖率](../monitor/buff-coverage.md) 监听列表中的增益（技能监控方案关闭时不记录）。

  队友离开同步范围时会有空档。

## Buff 覆盖

如果你在 [Buff 覆盖率](../monitor/buff-coverage.md) 中配置了监听列表，历史详情会额外显示：

- **{{ui:history.timeline.buff.title}}** 轨道：点时间轴表头的 **{{ui:history.timeline.buff.title}}** 展开（默认收起），技能泳道和曲线之间会列出自己每个 Buff 的生效时段，左侧是覆盖率；想看其他人，在旁边的 **{{ui:history.timeline.buff.players}}** 选择器中勾选（自己排在第一位，和队友泳道的选择互不影响）。可在 **{{ui:history.timeline.buff.groupByPlayer}}** / **{{ui:history.timeline.buff.groupByBuff}}** 之间切换分组；灰色斜线是不计入覆盖率的非活跃战斗时段。悬停、拖拽选区、缩放都和上面的泳道一致；
- **{{ui:history.buffCoverage.title}}**：每行一个 Buff，列出每位玩家按活跃战斗时间计算的覆盖率与触发次数。

![Buff 覆盖时间轴](../../../shared/img/changelog/v0.2.3_2.png)

![Buff 覆盖率汇总](../../../shared/img/changelog/v0.2.3_3.png)

> [!NOTE]
> 覆盖数据从 v0.2.3 开始记录，更早的历史记录没有这部分内容。

从配置监听到打完复盘的完整流程，见 [例：复盘队伍的增益覆盖率](../monitor/examples/buff-coverage.md)。

## 历史页显示设置

泳道行高、曲线高度、瞬时 DPS 统计窗口和历史表格的列，都在 **{{ui:routes.dps.settings}} → {{ui:dps.config.history}}** 中设置，见 [显示设置](./settings.md#历史)。

## 例

- [用时间轴找出输出空窗](./examples/timeline-gaps.md)
- [在实时窗口查看历史战斗的 Buff 覆盖率](./examples/live-buff-coverage.md)
