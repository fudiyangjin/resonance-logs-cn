# 模组计算

背包里的模组越攒越多，手动挑 4 个或 5 个很难算清楚哪套最好。**{{ui:routes.tools.moduleCalc}}** 读取你身上的全部模组，枚举所有组合，按战力评分给出最优的前几套方案。

## 准备数据

模组数据来自游戏下发的完整角色数据，不需要手动录入：

1. 启动应用后登录游戏，或者**切换一次场景**，让游戏重新下发角色数据。
2. 打开 **{{ui:routes.tools.moduleCalc}}**，点击 **{{ui:moduleCalc.refresh}}**。
3. **{{ui:moduleCalc.dataStatus.title}}** 中显示模组数量，说明读取成功。

获得新模组或者分解了模组之后，切一次场景再刷新即可。

## 计算最优组合

1. 在 **{{ui:moduleCalc.settings.title}}** 中选择 **{{ui:moduleCalc.settings.moduleCount}}**：4 模组或 5 模组，与你当前能装备的槽位数一致。
2. 按需设置筛选条件（见下文）。什么都不设也可以，会在所有模组中找战力最高的组合。
3. 点击 **{{ui:moduleCalc.start}}**，等待进度条完成。
4. **计算结果** 中按 **{{ui:moduleCalc.results.score}}** 从高到低列出方案，点 **{{ui:moduleCalc.results.viewDetail}}** 查看每个模组的品质、属性和属性总值。

### 评分怎么算

方案得分对应模组组合带来的战力，主要看两部分：

- **各属性的等级**：组合中同一属性的数值相加，达到 1 / 4 / 8 / 12 / 16 / 20 点时分别升到 1～6 级。等级越高战力越多，名称带「极-」的特殊属性（如极-伤害叠加）比基础属性的收益更高。
- **属性总值**：所有属性的数值总和。

所以通常把少数几个属性堆到高阈值（例如 16 或 20）比把点数平摊到很多属性更划算。

## 筛选设置

| 设置 | 作用 | 什么时候用 |
| --- | --- | --- |
| **排除总值低的模组** | 属性总值低于设定值的模组不参与计算 | 模组很多、计算慢时，先排除明显的垃圾模组 |
| **{{ui:moduleCalc.filters.targetAttributes}}** | 预筛选：只有携带所选属性的模组才会参与计算 | 模组很多、计算太慢时再考虑。要谨慎，不要只选一个，否则容易漏掉好组合 |
| **{{ui:moduleCalc.filters.excludeAttributes}}** | 不筛选模组，只把所选属性的计算贡献值清零 | 某些属性对你的职业完全没用，不想让它们抬高得分 |
| **{{ui:moduleCalc.filters.minRequirements}}** | 方案中某属性的合计值必须达到设定值 | 你需要某个属性至少达到某个等级，例如合计 ≥ 20、≥ 16 |

**{{ui:moduleCalc.dataStatus.title}}** 会同时显示总模组数和按总值筛选后的数量，调节时可以参考。

> [!TIP]
> 推荐直接用 **{{ui:moduleCalc.filters.minRequirements}}** + **{{ui:moduleCalc.filters.excludeAttributes}}** 一步一步筛选出当前职业的最强组合：先给核心属性设最小要求（例如 20、16），排除用不上的属性，计算后再逐步调整要求。目标属性会直接去掉不带所选属性的模组，选得太少容易漏掉好组合。

## GPU 加速

模组多、选 5 模组时，组合数量会非常大。**{{ui:moduleCalc.settings.gpuAcceleration}}** 会显示 **{{ui:moduleCalc.settings.cuda}}** 和 **{{ui:moduleCalc.settings.opencl}}** 是否 **{{ui:moduleCalc.settings.available}}**：

- NVIDIA 显卡通常可以使用 CUDA；其他显卡可以使用 OpenCL。
- 都不可用时自动使用 CPU 计算，结果相同，只是更慢。

## 例

- [为输出职业找智力 + 暴击的最优组合](./examples/intellect-crit.md)
## 常见问题

遇到读取失败、没有方案等问题，见 [常见问题 · 模组计算](../../faq/module-calc.md)。
