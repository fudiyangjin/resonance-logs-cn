# 显示设置

在 **{{ui:routes.tools.dps}} → {{ui:routes.dps.settings}}** 中选择要配置的内容。

- **{{ui:dps.config.rules}}** — 排除目标、打桩时长和锁定方式影响后续统计。历史录制与保留数量在应用设置。
- **{{ui:dps.config.live}}** — 设置战斗中和浮窗回看时的列、姓名和单位。紧凑模式显示总量、DPS 或 TDPS 及占比。切到完整表格可编辑列，原有选择和顺序会保留。
- **{{ui:dps.config.history}}** — 单独设置主窗口历史表格的字段、姓名、数字格式和时间轴。修改实时浮窗不会覆盖这里的选择。 在实时浮窗或主窗口复盘的「死亡回放列」中调整，两端同步。
- **{{ui:dps.config.appearance}}** — 颜色和尺寸预设在对应页签内预览。推荐样式可先查看再应用，职业色与行高亮由两个窗口共用。

页首列出引用当前 DPS 方案的总方案。要单独调整当前总方案，可先复制一份。

> [!NOTE]
> 这些设置保存在 **DPS 设置子方案** 中，会随 [总方案](../app/loadouts.md) 切换和导出。抓包、快捷键、日志等应用级设置已移到 [应用设置](../app/README.md)。

在方案分享中选中完整总方案，即可选择 **{{ui:share.publish.exportLegacy}}** 生成 0.3.1 可读的文件。部分分享和新版资源继续使用普通分享文件。

## 实时

### 通用设置

| 设置 | 说明 |
| --- | --- |
| **{{ui:settings.common.name.your}}** / **{{ui:settings.common.name.others}}** | 显示名称、职业、名称 - 职业、名称 - 专精，或隐藏（录视频时常用） |
| **能力评分 / 赛季强度** | 是否在名字旁显示你和他人的评分 |
| **以最高值为基准** | 条形长度相对全场最高者，还是相对总量 |
| **缩写数值** | DPS / TPS / 能力评分是否缩写 |
| **{{ui:settings.common.abbreviationStyle}}** | {{ui:settings.common.abbreviationStyle.western}} 或 {{ui:settings.common.abbreviationStyle.cn}} |
| **{{ui:settings.common.decimalPlaces}}** | 1～4 位 |
| **{{ui:settings.live.fantasyCastIcons}}** | 在玩家名字旁显示携带的 2 个幻想图标，悬停查看改造阶段 |
| **{{ui:settings.live.refreshRate}}** | 50～2000 ms，越低越流畅，也越耗 CPU |

### 列

**{{ui:settings.common.columns.dpsPlayers}}**、**{{ui:settings.common.columns.dpsSkills}}**、治疗、承伤以及 **{{ui:settings.common.columns.deathReplay}}** 各有一组列配置：

- 开关控制列是否显示；
- 箭头调整列顺序；
- 可以输入**自定义表头**，留空则用默认列名。

死亡回放列在实时与历史之间共用。

### 打桩

| 设置 | 说明 |
| --- | --- |
| **{{ui:settings.live.trainingWindow}}** | 从你命中木桩起计时，到点结束本轮，默认 3:03（183 秒） |
| **{{ui:settings.live.trainingLockPolicy}}** | **{{ui:settings.live.trainingLockPolicy.eliteDummies}}**：只认训练场的精英木桩；**{{ui:settings.live.trainingLockPolicy.firstMonster}}**：锁定你（含召唤物）打中的下一只怪物，适合在野外或副本中测试 |

打桩流程见 [例：用打桩模式测一轮 3 分钟输出](./examples/dummy-rotation.md)。

### 排除目标

**{{ui:settings.live.excludedMonsters}}** 列出不该算作输出的怪物。打到这些怪物的伤害不计入 DPS 统计和历史记录；只打它们不会开始一场战斗，「{{ui:settings.live.trainingLockPolicy.firstMonster}}」也不会锁定到它们。

- **{{ui:settings.live.excludedMonsters.presets}}**：点一下即可添加。目前内置 **{{ui:settings.live.excludedMonsters.preset.relayDummy}}**（#3000090）：这个战斗幻想摆出的敌对木桩会把受到伤害的一部分转给周围怪物，打木桩本身不是真实输出。转出去的伤害照常算在召唤者名下，技能列表里显示为「鲨鱼王-木桩被动」。
- **{{ui:settings.live.excludedMonsters.searchTitle}}**：按名称或怪物 ID 搜索后点击添加；表里查不到的纯数字 ID 也能直接添加。
- 点击已排除的怪物即可移除。

> [!NOTE]
> 伤害数字浮窗和计数器不受影响，仍会显示、计入这些命中。修改只影响之后的命中，已保存的历史记录不会改变。

## 历史

主窗口复盘的姓名、数字格式、字段和时间轴独立保存。

| 设置 | 说明 |
| --- | --- |
| **{{ui:settings.history.timeline.laneH}}** | 每条泳道的高度 |
| **{{ui:settings.history.timeline.curveH}}** | DPS 曲线区域的高度 |
| **{{ui:settings.history.timeline.instantWindow}}** | 瞬时 DPS 曲线统计最近多少秒 |
| **{{ui:settings.history.fantasyCastIcons}}** | 在玩家名字旁显示整场最近释放的 2 种幻想 |

## 例

- [修改表格里的展示列](./examples/table-columns.md)
