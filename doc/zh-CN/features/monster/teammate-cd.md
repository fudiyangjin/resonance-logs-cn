# 队友 CD

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.teammateCd}}** 在怪物遮罩里显示队友的技能冷却：默认画在游戏队伍栏里对应角色那一行旁边，也可以改成独立的列表面板。适合指挥或辅助掌握全队的大招、减伤和团队增益什么时候转好。

游戏只会把**你自己**的技能 CD 发给你，所以队友的 CD 由队友自己的插件共享过来：队友也在使用本插件并开启共享时，才会显示全部所选技能。没有安装插件的队友只显示职责技能和携带的幻想，CD 由你这边按看到的施放推算，见下方「没有安装插件的队友」。

## 开启共享

1. 打开 **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}} → {{ui:appSettings.teamShare.title}}**，确认已勾选 **{{ui:appSettings.teamShare.enable}}**（默认开启）。需要显示的一方和被显示的一方**都要开启**。
2. 进入游戏并组队。状态显示为「已连接」后，队友放技能时你这边会立即更新。

- 你的插件会把自己的**全部**技能 CD 共享出去；每个人在自己这边决定看哪些技能。
- 冷却时间以游戏服务器时间为基准，两台电脑的时钟误差和网络转发延迟都不会让倒计时变快或变慢。
- 同一游戏的 Steam、Epic 与官方启动器视为同一发行区，可以互相共享。

> [!NOTE]
> 开启后会向 bptimer.cn 发送：角色 ID、角色名、职业、队伍 ID 和技能冷却。服务器只把这些数据转发给同队且同样开启共享的队友，只保存在内存里，不写数据库；离开队伍或关闭后即删除。

## 设置要显示的技能

在 **{{ui:monsterMonitor.tabs.teammateCd}}** 标签页，每位队友那一行依次是：幻想 → 职责技能 → 职业技能。

1. 开启 **{{ui:monsterMonitor.teammateCd.showFantasies}}** 后，每位队友携带的 2 个幻想排在最前面，不分职业，按技能 ID 排序（游戏不同步队友的幻想在左槽还是右槽）；
2. **{{ui:monsterMonitor.teammateCd.duty.title}}**：按攻击、生存、辅助、图鉴分组列出全部职责技能，只需选一次。每位队友只显示他的职业能学会的那些，例如选了「生命屏障」只会出现在治疗职业的队友那一行；下方可以用 ← → 调整显示顺序；
3. **{{ui:monsterMonitor.teammateCd.classSkills}}**：点职业按钮切换职业（按钮上的数字是已选的职业技能数），点技能图标加入或移出显示，同样可以用 ← → 调整顺序。职业技能只有开启共享的队友才会显示；
4. 一个队友既没有选中的职责技能和职业技能、也没有开启显示幻想时，他那一行不显示。

> [!NOTE]
> 开启显示幻想后，原来选中的技能图标会往外移两格，格子位置不用重新对齐。

## 没有安装插件的队友

队友没有安装插件或没有开启共享时，职责技能的 CD 由你这边按看到的施放推算。职责技能不受任何冷却缩减和冷却加速影响，CD 只由技能和等级决定，所以看到施放就能算准。

- 显示的是队友**已学会**、并且你勾选了的职责技能。游戏只同步队友学会了哪些职责技能和各自的等级，不同步他装备了哪 4 个，所以学会了但没装备的技能会一直显示为就绪。
- 图鉴职责技能（雷霆天引等）按队友自己的等级计算 CD。
- 团灭、副本开始和第一次进入 Boss 房间时，游戏会清空所有人的 CD，这里也会一起变为就绪。
- 只能看到附近队友的施放。队友离开同步范围时（20 人团分散站位、不在同一线或同一场景）放的技能会漏掉，之后会错误地显示为就绪。
- 职业技能不推算，仍需要队友开启共享。

### 幻想

开启 **{{ui:monsterMonitor.teammateCd.showFantasies}}** 后，没有共享的队友的幻想 CD 也按看到的施放推算：

- 显示队友当前携带的 2 个幻想，按各自的改造阶段计算 CD：3 阶起冷却缩短，充能幻想缩短的是每层的充能时间。队友更换幻想后跟着更新。
- 蒂娜给全队加的冷却加速期间，幻想 CD 按加速后的速度走；职责技能不受影响。
- 装备、模组、天赋等提供的冷却缩减和冷却加速，游戏不会同步给其他人，所以算不进去；带这类效果的队友，幻想实际会比显示的更早转好。
- 巨魔这类需要蓄力的幻想从施放开始计算，可能比实际早几秒显示就绪。溪谷游猎者的冷却不按时间恢复，不显示。
- 插件晚于队友进入视野才启动时，要等换场景或进副本后才知道队友携带的幻想；在此之前只显示看到施放过的幻想，并按 0 阶计算。

## 显示方式

在 **{{ui:monsterMonitor.teammateCd.displayTitle}}** 卡片中切换：

- **{{ui:monsterMonitor.teammateCd.mode.slots}}**（默认）：把每位队友选中的技能图标画在游戏右上角队伍栏里该角色那一行旁边。有人进出队伍、队长调整分组时，图标跟着游戏队伍栏一起移动。自己和机器人那一行留空，没装插件的队友只画职责技能和幻想。
- **{{ui:monsterMonitor.teammateCd.mode.list}}**：独立面板，每行是队友的名字、职业图标和技能 CD，顺序与游戏队伍栏一致。

> [!NOTE]
> 插件晚于组队启动时，队伍会在下一次有人入队或切换场景（例如进本）时补齐。20 人团的分组位置要等有人入队或队长调整分组后才能对上。

## 对齐游戏队伍栏

使用 **{{ui:monsterMonitor.teammateCd.mode.slots}}** 时不需要手动对齐：游戏队伍栏挂在游戏窗口右上角，位置和大小只由游戏窗口决定（游戏界面按 1920×1080 设计，窗口变大变小时整体等比缩放），这里按同样的规则算出 5 人和 20 人队伍栏每张成员卡片的位置，图标大小也跟着游戏界面一起缩放。

- 计算用的是浮窗记下的游戏窗口，和其他面板对齐的是同一个。不会一直检测游戏窗口：改了游戏窗口大小、分辨率或系统缩放后，点 **{{ui:hudEdit.open}}**，按提示点 **{{ui:hudEdit.followGame}}**，格子就会重新贴好。还没记下过游戏窗口时，会在需要显示格子时读取游戏窗口；游戏没开、也没记下过窗口时不显示格子。
- 编辑布局时，每个槽位会画出游戏成员卡片所在位置的虚线框和编号，可以直接和游戏里的队伍栏对照；**{{ui:monsterMonitor.teammateCd.slots.editKind}}** 选择编辑时显示 **{{ui:monsterOverlay.teammateCd.slotKind.five}}** 还是 **{{ui:monsterOverlay.teammateCd.slotKind.twenty}}**。
- 如果和游戏画面有几像素偏差，可以在编辑布局里拖动整组格子微调。偏移按游戏界面比例保存，换分辨率后仍然有效；**{{ui:hudEdit.resetPanel}}** 可以清除偏移。
- 格子拖离原位后，编辑布局会用虚线框标出「{{ui:hudEdit.attachedHome}}」，拖近会吸附回去（按住 `Alt` 不吸附）。只要还有偏移，进入编辑布局时工具栏都会提示没有贴在游戏队伍栏上，面板列表也会标出「{{ui:hudEdit.detachedTag}}」；点 **{{ui:hudEdit.reattach}}** 贴回，不点就保持现在的位置。选「{{ui:monsterMonitor.teammateCd.mode.list}}」时没有这个提示，偏移会保留，切回贴队伍栏后照常提示。
- **{{ui:monsterMonitor.teammateCd.slots.side}}** 决定从哪一侧排列技能。**{{ui:monsterMonitor.teammateCd.slots.firstIconGap}}** 向左从职业图标底框左沿量起，向右从血条底框右沿量起。设为 0 时首图贴边，血量变化不会移动图标。
- 20 人团可以分别调整 **{{ui:monsterMonitor.teammateCd.slots.leftFirstIconGap}}** 和 **{{ui:monsterMonitor.teammateCd.slots.rightFirstIconGap}}**。队长需要看清左侧确认按钮时，只调大左列首图距离。把 **{{ui:monsterMonitor.teammateCd.style.iconGap}}** 设为 0，后续图标仍会紧排。右列默认向右贴着血条展开，超出屏幕的图标不会自动换行或改向。

20 人队伍栏的 4 个组位置固定：左上第 1 组、右上第 2 组、左下第 3 组、右下第 4 组。组内有人离开时，下面的人会上移，图标也跟着上移。

## 队友专精

开启 **{{ui:monsterMonitor.teammateCd.slots.showSpec}}**（默认开启）后，贴队伍栏模式会在游戏队伍栏每位队友职业图标的下方显示专精简称，例如「居合」「月刃」「协奏」。这里原本显示等级数字，会被盖住。

- 专精来自游戏同步的队友属性，看到过这位队友后才知道；之后队友离开视野或切换场景仍保留最后一次看到的专精。
- 自己那一格不显示。没有选择任何技能时也会显示专精。

## 查看队友的装备和天赋

1. 开启 **{{ui:hudPanel.showOnOverlay}}** 并选择 **{{ui:monsterMonitor.teammateCd.mode.slots}}**。在游戏前台按住 **Alt** 即可查看。点击 **{{ui:settings.shortcuts.inspectTeammate}}** 可切换为 **{{ui:settings.shortcuts.inspectMode.shortcut}}** 并录入组合键。两种方式只能选一种，切回 Alt 会保留之前的组合键。
2. 按住快捷键，将鼠标移到游戏队伍栏中的一名队友上。左侧列出 11 个装备部位，右侧显示该队友当前的专精天赋树。沿队伍栏移动即可换人，松开或移出队伍栏即可关闭。
3. 每次指向只读取一次。想看队友换装后的资料，移开再指向即可。
4. 展开 **{{ui:monsterMonitor.teammateCd.styleTitle}}**，用 **{{ui:monsterMonitor.teammateCd.style.detailScale}}** 单独调整详情大小，范围为 70%～150%，默认 100%。空间不足时详情会自动缩小，队伍栏和 CD 图标大小不变。

![队友详情示例，左侧为装备及词条，右侧为空枪专精树，底部为战斗幻想和因子](../../../shared/img/monster/teammate-detail.zh-CN.png)

每件装备的图标旁会显示名称和装等。下方的彩色数字是**进阶属性上限**，按最高可突破阶段计算。例如「急速 13500、暴击 6750」表示这两条属性各自能达到的最大值。队友实际的突破阶段和词条数值可能更低。随机词条有多种可能时会提示「随机词条未确认」。

专精树从顶部的六边形向下展开。**输出用红色，治疗用青绿色，坦克用蓝色**。亮起的图标表示已确认激活，暗色图标表示未确认，可能是没点、错过了同步，或该天赋没有可识别的 Buff。小圆图标只显示属性类型，无法判断是否加点。连线两端都确认激活时，连线才会亮起。

两个战斗幻想在左下角并排显示，各自标注名称和改造阶数。右侧显示已识别的 **S4 心相仪因子**。图标下的 X 编号用于区分同类因子，「职稳」和「通稳」分别代表职业稳态和通用稳态。因子按类型和编号排列，无法确认 G 等级和实际孔位。

S4 的 **{{ui:teammateDetail.imprints}}** 显示在因子下方，S5 优先显示在战斗幻想右侧。相同效果合并显示，蓝、紫、金、红色实心圆点表示品质，圆点后的数字表示该品质的数量。箭头表示属性增减。队友的部分印痕（如纯属性加成）无法通过增益效果识别。没有可识别的印痕时，这一栏会隐藏。

这些资料来自游戏在本场景的同步，无需队友开启共享，也无需勾选 CD 技能。中途启动可能只收到部分装备或因子。切场后资料会重新同步。

## 样式

**{{ui:monsterMonitor.teammateCd.styleTitle}}** 默认收起：

- **{{ui:monsterMonitor.teammateCd.mode.slots}}**：**{{ui:monsterMonitor.teammateCd.slots.editKind}}**、**{{ui:monsterMonitor.teammateCd.slots.side}}**、**{{ui:monsterMonitor.teammateCd.slots.firstIconGap}}**、**{{ui:monsterMonitor.teammateCd.style.iconSize}}** 和 **{{ui:monsterMonitor.teammateCd.style.iconGap}}**（按 1920×1080 游戏窗口计，随游戏界面缩放）。**{{ui:monsterMonitor.teammateCd.slots.showSpec}}** 在 **{{ui:monsterMonitor.teammateCd.displayTitle}}** 卡片中。
- **{{ui:monsterMonitor.teammateCd.mode.list}}**：**{{ui:monsterMonitor.teammateCd.style.iconSize}}**、**{{ui:monsterMonitor.teammateCd.style.iconGap}}**、**{{ui:monsterMonitor.teammateCd.style.rowGap}}**、**{{ui:monsterMonitor.teammateCd.style.nameColumnWidth}}**、**{{ui:monsterMonitor.teammateCd.style.fontSize}}**、**{{ui:monsterMonitor.teammateCd.style.showClassIcon}}**、**{{ui:monsterMonitor.style.nameColor}}**、**{{ui:monsterMonitor.style.deadNameColor}}** 和 **{{ui:monsterMonitor.style.deadRowPlacement}}**。

技能格子的显示与 [技能 CD](../monitor/skill-cd.md) 相同：冷却中变暗并显示剩余秒数，充能技能在右上角显示可用层数。贴队伍栏模式下队友阵亡时图标变暗。与服务器的连接中断时，共享过来的图标（列表模式下为整行）变淡，表示显示的是最后一次收到的状态；推算的队友不受影响。

浮窗中是否显示由本标签顶部的 **{{ui:hudPanel.showOnOverlay}}** 控制。

## 例

- [在队伍栏旁看队友的减伤](./examples/teammate-cd-slots.md)
