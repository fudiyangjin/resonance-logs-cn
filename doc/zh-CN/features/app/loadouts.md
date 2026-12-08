# 监控方案

一套 **总方案** 把你为某个职业准备的所有配置打包在一起：技能 CD、Buff、自定义面板、怪物监控、DPS 窗口设置，以及它们的语音绑定。换职业时切换一次总方案，所有浮窗随之切换。

## 总方案由什么组成

| 子方案 | 包含内容 |
| --- | --- |
| **{{ui:loadout.page.skillProfileLabel}}** | [实时监控](../monitor/README.md) 的技能 CD、Buff、自定义面板、属性面板及其语音 |
| **{{ui:loadout.page.monsterProfileLabel}}** | [怪物监控](../monster/README.md) 的 Buff、Boss DBM、实体计时及其语音 |
| **{{ui:loadout.page.liveProfileLabel}}** | [DPS 窗口](../dps/settings.md) 的列、名称显示、刷新频率等 |
| **{{ui:loadout.page.damageProfileLabel}}** | [伤害显示](../skill-damage/README.md)的技能分组、数字样式和显示位置 |

子方案可以在不同总方案之间共用。例如两个输出职业用不同的技能监控，但共用同一套怪物监控：在两个总方案中选择同一个 **{{ui:loadout.page.monsterProfileLabel}}** 即可，修改一处，两边同时生效。

[应用设置](./README.md) 中的外观、快捷键、抓包等不属于方案，不会随方案切换。

## 管理方案

打开 **{{ui:routes.tools.loadouts}}**，或点击左侧栏 **{{ui:loadout.sidebar.label}}** 旁的 **{{ui:loadout.sidebar.manage}}**：

- **{{ui:loadout.page.new}}**：新建一套空白方案。
- **{{ui:loadout.page.activate}}**：切换到这一套。也可以直接在左侧栏的 **{{ui:loadout.sidebar.label}}** 中切换。
- 点 **{{ui:loadout.page.duplicate}}** 会创建总方案和四个子方案的独立副本，当前启用的方案保持不变。点击提示里的 **{{ui:loadout.names.renameCopy}}** 即可整理新名称。
- 任意方案卡片上的 **{{ui:loadout.page.rename}}** 都可以一起编辑总方案和四个子方案的名称。输入总方案名称后，点 **{{ui:loadout.names.fill}}** 可一次填入子方案名，再点 **{{ui:common.save}}**。批量填写会跳过共用项和本次手动编辑过的项。手动修改共用项时，该行会列出受影响的方案。
- 四个下拉框决定总方案引用哪些子方案。使用 **{{ui:loadout.page.delete}}** 时至少保留一套总方案。

## 预置方案

**{{ui:loadout.page.presetsTitle}}** 提供了部分专精配好的方案（如光盾、防盾、格挡、岩盾、惩击、愈合、重装、协奏）。点击后会创建一套新的总方案，你可以在此基础上修改，不会影响其他方案。首次启动时弹出的 **{{ui:loadout.firstRun.title}}** 就是这里的预置方案。

## 按专精自动切换

1. 为每套方案设置 **{{ui:loadout.page.linkedSpecLabel}}**，例如把「愈合」方案关联到愈合专精。
2. 打开 **{{ui:loadout.autoSwitch.toggle}}**。

之后在游戏中切换专精时，应用会自动切到关联的方案。**{{ui:loadout.autoSwitch.detected}}** 显示应用识别到的当前专精；显示为 **{{ui:loadout.autoSwitch.unknown}}** 时，切一次场景即可。完整步骤见 [例：切专精时自动换方案](./examples/spec-loadout.md)。

## 导入与导出

可以分享一整套方案，也可以只分享其中几项，比如一个副本的 Boss 时间轴和语音。

分享怪物 Buff 时，单选 Buff 会带上它的来源、别名、告警与语音，新条目进入接收方的默认面板。选择整个面板还会带上成员、样式和位置。合并时，已有面板保留本地外观和位置；当 Buff 已在另一面板，勾选 **{{ui:monsterBuffPanel.adopt}}** 下的对应条目才会移动。只分享样式或布局时，接收方需要已有对应面板。

- **{{ui:share.entry.share}}**：每套方案右侧的分享图标。勾选要分享的内容（默认全选）→ 填写标题、简介和语言 → 确认后 **{{ui:share.market.publish.button}}**、**{{ui:share.publish.exportFile}}** 或 **{{ui:share.publish.copyText}}**。被勾选内容用到的组合 Buff、分组和计数器会自动一起打包。
- **{{ui:loadout.page.importButton}}**：选择文件或粘贴文本（分享码在 **{{ui:routes.tools.market}}** 页打开，见 [方案详情页](#方案详情页)），然后：
  1. 选择导入到当前配装、其他配装或 **{{ui:share.import.targetNew}}**；
  2. 勾选要导入的条目，每项标有「{{ui:share.state.new}} / {{ui:share.state.differs}} / {{ui:share.state.same}}」。合并到已有配装时默认只勾选监控内容，面板外观和位置默认不动：你已有的分组、区域和面板保留自己的位置和大小，只更新内容。目标配装和其他配装共用某个子方案时，向导会列出会一起改变的配装；列表已满（例如技能监控最多 10 个）时，放不下的条目会标出来，不会导入；
  3. 点 **{{ui:share.import.confirm}}**。
- 分享会带上作者摆面板时对着的游戏窗口。导入时，作者的面板位置自动换算到你的游戏窗口：贴着窗口边缘或中间的面板仍贴着同一处，大小和游戏自己的界面一样随窗口等比缩放（游戏界面按 1920×1080 设计，比 16:9 宽的窗口按高度、比 16:9 窄的按宽度缩放）；作者紧挨着摆的一组面板（编辑框相碰或交叉）整组一起换算、保持排布，放在游戏窗口外的面板也会整组留在屏幕内。确认页会显示作者和你的窗口大小，导入后可以点 **{{ui:share.done.viewLayout}}** 在编辑布局里检查。「你的游戏窗口」是上次开着游戏完成编辑布局时记下的窗口；还没记下过时用当前的游戏窗口；游戏没开、也没记下过窗口时不换算，位置按作者的原样导入（作者那边没记下过游戏窗口时也一样）。你已有的面板保留自己的位置；在同一台电脑上导出再导入，位置不变。
- 旧版本导出的整套方案 `.json` 文件照样可以导入。
- 导出时，如果某个条目的数据异常、导入时读不回来，它不会被打包，确认页会列出这些条目（这是程序问题，请反馈）。

> [!NOTE]
> 语音只带绑定和文字，导入后用你自己的音色生成：在 **{{ui:routes.tools.voice}} → {{ui:voice.tabs.overview}}** 中点 **{{ui:voice.bindings.generateMissing}}**。作者在短语库里导入的自定义音频（录音、音效）可以选择全部附带；导入时可以选 **{{ui:share.import.audioAuthor}}** 或 **{{ui:share.import.audioMine}}**。

> [!TIP]
> 在 **{{ui:share.history.title}}** 中可以撤销最近 20 次导入。补充导入只撤销本次接受的内容。已调整位置或大小的新增面板默认保留，确认时也可以一并移除。

### 分享码

- 确认页点 **{{ui:share.market.publish.button}}**：内容上传到 bptimer.cn，得到形如 `RL-XXXX-XXXX` 的分享码。拿到分享码的人都能在客户端查看和导入。
- 左侧栏 **{{ui:routes.tools.market}}** 页：输入别人的分享码，打开 [方案详情页](#方案详情页)；**{{ui:share.market.mine.title}}** 列出你发布过的分享，可以复制分享码、**{{ui:share.market.mine.newVersion}}**（分享码不变，别人再查找时拿到新版本）、修改标题、简介、语言或删除。删除只让分享码失效，已经导入的人不受影响。
- 附带的自定义音频每个版本合计不超过 30 MB。导出文件和复制文本整体不超过 48 MB（自定义音频和伤害数字字体占大头）。伤害数字字体只传字体名：对方有同名字体时使用，没有时用默认字体（导出文件仍然带字体）。
- 分享归属于本机的匿名凭证。重装或换电脑前，在 [应用设置](./README.md#通用) 的 **{{ui:appSettings.authorCredential.title}}** 中导出，之后导入即可继续管理。

### 方案详情页

在 **{{ui:routes.tools.market}}** 页输入分享码、点开 **{{ui:share.market.tabs.discover}}** 里的卡片，或在 **{{ui:share.market.tabs.imported}}** 点 **{{ui:share.market.imported.viewUpdate}}**，都会打开方案详情页：

- **看**：作者的截图（点开看原图）、简介和本版更新说明，以及包含的内容。每项标有「{{ui:share.state.new}} / {{ui:share.state.differs}} / {{ui:share.state.same}}」，是和你当前配装比较的结果。
- **语音**：列出方案里每条语音播报在什么时候说什么，导入后在语音页用你自己的音色生成；作者附带的音频可以点 ▶ 直接试听。
- **导入**：点 **{{ui:share.market.detail.import}}** 打开导入向导，选择导入到哪个配装、要哪些条目。导入过的方案会显示导入到了哪个配装。
- 觉得好用可以点 ♥；发现不当内容点 **{{ui:share.market.report.button}}**。

### 方案市场

方案市场开放后，**{{ui:routes.tools.market}}** 页会多出 **{{ui:share.market.tabs.discover}}** 标签：

- **找方案**：按专精（默认 **{{ui:share.market.discover.specAny}}**，可改成当前专精或任一专精）、语言（默认 **{{ui:share.market.discover.languageAny}}**）、内容、排序和关键词筛选，点卡片上的标签按标签搜索；卡片显示作者的第一张截图。点开卡片进入 [方案详情页](#方案详情页)。
- **公开自己的方案**：生成分享码时勾选 **{{ui:share.market.publish.public}}** 并加上标签，或在 **{{ui:share.market.tabs.mine}}** 中点 **{{ui:share.market.mine.makePublic}}**。第一次公开要经过审核，期间显示「{{ui:share.market.status.pending}}」，分享码照常可用；通过后改标题、标签或发新版本都直接生效。没通过时会显示原因，修改后可以再次申请；不想公开了点 **{{ui:share.market.mine.makeUnlisted}}**。
- **截图**：公开的方案可以在「{{ui:share.market.images.label}}」里加最多 4 张截图（选文件、拖入或 Ctrl+V 粘贴），上传前请遮挡角色名、UID 和聊天内容；之后在 **{{ui:share.market.tabs.mine}}** 编辑时可以换图，立即生效。只用分享码的方案不能带截图。
- **作者昵称**：在 **{{ui:share.market.tabs.mine}}** 顶部设置，公开的方案上显示昵称而不是「玩家#xxxxxx」。
- **更新**：**{{ui:share.market.tabs.imported}}** 按配装汇总分享。点 **{{ui:share.market.imported.viewUpdate}}** 查看作者的新版本。你修改或删除的条目默认不勾选。某个分享在这套配装中的条目全部移除后，会停止更新提醒，仍可从导入历史重新打开。

分享流程见 [例：把方案分享给队友](./examples/share-loadout.md)，找方案见 [例：在方案市场找方案](./examples/find-loadout.md)。

## 例

- [切专精时自动换方案](./examples/spec-loadout.md)
- [把方案分享给队友](./examples/share-loadout.md)
- [在方案市场找方案](./examples/find-loadout.md)
