# 方案分享与方案市场 · 落地设计

> 状态：设计稿，未实现（2026-11-24）
> 范围：resonance-logs-cn（桌面客户端）+ bptimer-main（bptimer.cn 服务端与网站）
> 已定：语音只分享绑定关系（文字），由导入者用自己的音色生成；为此可以重构现有导入导出。

---

## 0. 一页总结

**玩家能做什么**

- 分享任意粒度的内容：一个 Boss 技能的提醒和语音、一组 buff、一个自定义面板，或者整套配装。
- 拿到分享码或在市场里看到方案后，先看清单，再用演示数据在自己的 HUD 上直接看动起来的效果（不用进游戏或对应副本），然后勾选想要的部分导入到自己的配装。
- 导入只改勾选的条目，冲突逐条可控；导入没有撤销（D20），想试用就导入为新配装。

**架构一句话**

客户端新增"条目注册表"，把现有设置投影成可独立提取、应用的条目。文件、分享码、市场三种渠道共用同一个分享包格式和同一个导入向导。服务器只存不可变的分享包和元数据，不理解条目内容。

**分期**

| 阶段 | 内容 | 需要服务器 |
|---|---|---|
| P0 | 条目化导入导出（文件/粘贴）；当时的试用预览与撤销已在 v2 删除（D15、D20） | 否 |
| P1 | 分享码（不公开列出） | 是 |
| P2 | 公开市场（搜索筛选、先审后发、版本更新提示） | 是 |
| v2 | 方案详情页（截图、内容、语音文字、作者音频试听，导入走向导）、彻底删除、只留最新版文件、删除网站分享页 | 是 |
| P3 | HTTP 音色模板、全局类条目（小地图机制语音等） | 是 |

---

## 1. 目标与非目标

**目标**

1. 任意粒度分享，从单个条目到整套配装。
2. 导入前能看到效果：作者的截图、条目清单、每条语音会说什么；想看实战效果就导入为新配装试用。
3. 部分导入不破坏已有配置：只动勾选项，冲突逐条决定。
4. 文件、分享码、市场三种渠道同一套体验。
5. 语音零额外成本：只带绑定文字，导入者本地生成。

**非目标（本设计不做）**

- 网站上实时渲染 HUD。
- 托管微调 GGUF 模型、克隆声纹（见 §8.3）。
- 评论区、私信、关注作者。
- 个人配置云备份 / 多设备同步。

**设计原则**

1. 一个格式、一个向导。渠道只决定"字节从哪来"。
2. 只动勾选的东西；导入前在向导里看清会新增、替换哪些条目（没有撤销，D20）。
3. 先看后导：截图和清单在详情页直接看；看不到的（真实触发时机）导入为新配装进游戏实战看，不合适删掉这个配装。
4. 默认值站在导入者一边：合并到已有配装时不动布局、不覆盖导入者自己的别名。
5. 服务器是哑存储：新增条目类型不需要部署服务器。
6. 分享包里的条目数据是稳定的 DTO，不是存储片段，以后存储重构不影响已发布的方案。

---

## 2. 现状问题与对应处理

| # | 现状 | 位置 | 本方案 |
|---|---|---|---|
| 1 | 导出单位只有整套配装（`resonance-logs-loadout` v2） | `src/lib/loadouts.svelte.ts:500` | 条目化，整套 = 全选 |
| 2 | 一个监控项的配置散在多个字段，例如一个 buff 在 `monitoredBuffIds`/`buffGroups`/`buffAlerts`/`buffVoiceConfigs`/`buffPriorityIds`/`inlineBuffEntries`/`buffCoverageEntries` | `src/lib/settings-store.ts:1618` | 条目类型负责聚合与拆分（§5.2） |
| 3 | 组合 buff、buff 别名是全局数据，不随导出；导入时 `pruneUnknownCompositeRefs` 把组合 buff 引用直接剪掉 | `src/lib/settings-store.ts:2424`、`src/lib/loadouts.svelte.ts:414` | 作为依赖随包携带，导入时 ID 重映射 |
| 4 | `source: "phrase"` 的语音绑定存本机短语库 id，到别的机器上悬空、静默不响 | `src/lib/voice/compile.ts:267` | 导出时转为文字绑定（§5.8） |
| 5 | 伤害数字字体以 data URL 内嵌，单个最大 32MB | `src/lib/skill-damage-settings.ts:161` | 不随包，只记字体名 |
| 6 | 面板位置是绝对像素，和分辨率相关 | — | 布局单独成类，合并时默认不导入，导入时拉回屏幕 |
| 7 | valibot `v.object` 丢弃未知字段，老版本导入新方案会静默缺功能 | `src/lib/loadout-import.ts` | 条目级版本号 + `minApp` |
| 8 | 导入只能新建配装 | `src/routes/main/loadouts/+page.svelte:208` | 导入目标可选当前/其他/新建 |
| 9 | 服务器无账号、MariaDB 只写不读、API 请求体上限 64KB | `bptimer-main/apps/server/src/http/mod.rs:31` | 新增 `market` 模块，SQLite + 内容寻址文件 |

---

## 3. 术语

| 术语 | 含义 |
|---|---|
| 条目 Item | 可独立导入的最小单位，例如"一个 buff 的监控"（含所在分组、提醒、优先级、语音）。由 `(kind, key)` 唯一确定 |
| 条目类型 Kind | 如 `buff.monitor`，定义提取、应用、依赖、比较、展示 |
| 类别 Category | `content` 监控内容 / `appearance` 面板外观与开关 / `layout` 位置尺寸 |
| 容器 Container | 承载条目的面板：buff 分组、技能 CD 区域、自定义面板、伤害数字分组 |
| 依赖 Dep | 条目引用但自身不含的东西：组合 buff、容器、自定义计数器、特殊短句音频 |
| 分享包 Bundle | 条目 + 依赖 + 元数据的 JSON，三种渠道通用 |
| 发布 Listing | 服务器上的一个分享，有多个版本 Revision |
| 分享码 | `RL-XXXX-XXXX`，指向一个发布的最新版本 |

---

## 4. 用户体验与最终效果

### 4.1 入口

| 位置 | 入口 | 行为 |
|---|---|---|
| 主窗口侧边栏 | 新增「方案分享」`/main/market`（「监控方案」已是配装页的名字，故不叫「方案」） | 标签页：发现 / 我的分享 / 已导入；页头常驻分享码输入框。P1 只有分享码输入与我的分享 |
| 配装页每张卡 | [分享] [导出文件] | 打开发布向导，预选该配装全部条目 |
| 配装页页头 | [导入] | 选文件 / 输入分享码 / 粘贴文本 → 导入向导 |
| 技能监控、怪物监控、伤害数字、DPS 设置页页头 | [分享本页内容] | 打开发布向导，预选本页所在区域的全部条目（内容、外观、布局；DPS 页几乎都是外观）。接收者合并时外观和布局默认不勾，所以不会被覆盖 |

### 4.2 场景 A：只分享一个副本的机制提醒

1. 在怪物监控页点 [分享本页内容]。
2. 勾选 6 个 Boss 时间轴条目和 3 个实体持续条目，其他不选。
3. 填标题、副本标签，选"仅分享码"。
4. 确认页列出自动处理项（依赖打包、语音只带文字、移除字体文件）→ [生成分享码]。
5. 把 `RL-7K2M-9QXD` 发到群里。

**发布向导 · ① 选择内容**

```
┌ 分享方案 ──────────────────────── ① 选择内容  ② 填写信息  ③ 确认 ┐
│ 来源配装 [月刃-日常 ▾]                                  已选 9 项  │
│                                                                    │
│ ▸ 技能监控                                                         │
│ ▾ 怪物监控                                                         │
│   ▾ Boss 时间轴 (14)                                [全选] [清空]  │
│      [✓] 天体碰撞   [✓] 罪罚降临   [✓] 侵蚀   [ ] 黑暗降临  …      │
│   ▾ 实体持续 (5)                                                   │
│      [✓] 光之塑形 · 自己   [✓] 追踪球   [✓] 分摊圈   [ ] …         │
│   ▸ 怪物技能 (3)   ▸ 战斗名单技能 (2)   ▸ 队友 Buff (4)            │
│ ▸ 伤害数字   ▸ DPS 统计                                            │
│ ▸ 面板外观 (9)          ▸ 布局位置 (3)                             │
│                                                        [下一步]    │
└────────────────────────────────────────────────────────────────────┘
```

**② 填写信息**

```
│ 标题  [S4 老二 机制提醒                ]   (≤40 字)                │
│ 简介  [罪罚分层与天体碰撞的时间轴和语音…]  (≤500 字)               │
│ 标签  [机制] [语音] [+]                     (≤8 个)                 │
│ 专精  [不限 ▾]        副本  [深渊·S4 ▾]                              │
│ 分享方式  (●) 仅分享码     ( ) 公开到市场（需审核）                  │
```

**③ 确认**

```
│ 将打包 9 项内容，并自动处理：                                       │
│   ✓ 依赖一起打包：组合 buff 1 个                                    │
│   ✓ 语音只带文字绑定 9 条，对方用自己的音色生成                     │
│   ✓ 特殊短句音频 1 段（「叮」0.4 秒）                               │
│   ✓ 已移除：伤害数字字体文件（保留字体名「站酷快乐体」）            │
│   ✓ 不包含：HTTP 语音服务密钥、本机路径                             │
│                                   [导出为文件]  [生成分享码]        │
```

**生成成功**

```
┌ 已生成分享码 ─────────────────────────────┐
│          RL-7K2M-9QXD        [复制]        │
│  拿到分享码的人都能查看和导入。            │
│  在「方案 › 我的分享」里发布新版本或删除。 │
└────────────────────────────────────────────┘
```

### 4.3 场景 B：拿到分享码，只要其中一部分

1. 在「方案分享」页头粘贴分享码，或在「发现」点卡片 → 打开详情页（v2）。
2. 看截图、包含内容和每条语音会说什么；作者附带的音频可以点 [▶] 直接试听。
3. 点 [导入…] 打开导入向导，选目标配装、勾选条目后导入。
4. 有语音时，完成页提供 [去生成语音]。

**详情页**

```
┌ ← 返回 ────────────────────────────────────────────────────────────┐
│ S4 老二 机制提醒                                  v2 · 青柠 · 5 天前 │
│ 罪罚分层与天体碰撞的时间轴和语音，作者分辨率 2560×1440。            │
│ [深渊·S4] [机制] [语音]                                            │
│ ┌──────────────── 截图（点击看原图）────────────────┐              │
│ │                                                    │ [缩][缩][缩] │
│ └────────────────────────────────────────────────────┘              │
│ 本版更新：修正侵蚀提前量                                            │
│ ┌──────────────────────────────────────────────────────────────┐   │
│ │                         [导入…]（打开导入向导）              │   │
│ └──────────────────────────────────────────────────────────────┘   │
│ 语音播报（9）                                                      │
│   天体碰撞 · 施放时      两秒后撞球                                │
│   光之塑形 · 结束前 3 秒  光球快消失                               │
│ 作者音频（1）  叮                                  12 KB    [▶]    │
│ 包含内容（只读，带新增/不同/相同标记）                              │
│ ▾ Boss 时间轴 (6)   ▾ 实体持续 (3)   ▸ 面板外观 (2)   ▸ 布局 (1)    │
│ ♥ 88   [举报]                                                       │
└────────────────────────────────────────────────────────────────────┘
```

条目名称和图标在客户端里用本地游戏表、按导入者的界面语言解析，不依赖作者的语言。

**导入向导**

```
┌ 导入「月刃 全套循环提醒 v3」 ───────────────────────────────────────┐
│ 导入到  (●) 当前配装「月刃-日常」  ( ) 新建配装  ( ) 其他配装 [▾]   │
│                                                                    │
│ [✓] 技能 CD (8)                         新增 5 · 不同 2 · 相同 1    │
│     [✓] 月刃斩        新增                                         │
│     [✓] 弦月          与你的不同：语音、所在区域     [替换 ▾]      │
│     [ ] 疾风步        相同，无需导入                               │
│ [✓] Buff 监控 (12)                                                 │
│     [✓] 刃舞（组合）  新增   ↳ 一起导入组合 buff「刃舞」           │
│ [ ] 面板外观 (4)        合并到已有配装时默认不导入                  │
│ [ ] 布局位置 (1)        作者 2560×1440，你的屏幕 1920×1080          │
│ ⚠ 2 项需要更新客户端（≥1.9.0），已跳过                              │
│ ⚠ 3 项是「青岚骑士」的技能，与目标配装职业不符                      │
│                                                                    │
│ 将修改：新增 9 项、替换 2 项；语音 14 条（预计新生成 9 条）         │
│                                    [取消]   [导入]                  │
└────────────────────────────────────────────────────────────────────┘
```

条目状态：

| 状态 | 判定 | 默认勾选 |
|---|---|---|
| 新增 | 目标里没有这个 `(kind, key)` | 是 |
| 不同 | 有，规范化后不相等；展开显示哪些子项不同（提醒/语音/分组…） | 是，动作默认"替换"，可改"保留我的" |
| 相同 | 规范化后相等 | 否，灰显 |
| 需要更新 | 条目类型或版本高于本机支持 | 否，不可选 |
| 职业不符 | 技能类条目不属于目标配装职业 | 是，仅提示 |
| 放不下 | 勾选后目标的列表已满（技能监控 10 个、CD 区域、组合 Buff、覆盖率条目），由向导对当前勾选空跑一次应用得出（`unappliedRows`） | 勾选不变，标「放不下」，不计入新增，导入时整项跳过（技能的语音也不写，不覆盖玩家原有播报） |

"导入到"规则：选"新建配装"时，外观和布局默认勾选，和新配装默认值「相同」的条目也勾上（写入不改变内容，但导入记录从此跟踪它们，作者以后改了更新会预选）。换导入目标（新建、当前、其他里的哪个配装）时，勾选回到这个目标的默认值（导入过的配装按更新预选），不沿用上一个目标的勾选。合并到的配装和其他配装共用某份方案时，按勾选条目涉及的部分（技能、怪物、DPS、伤害数字）在目标下方提示"以下配装共用这些方案，会一起改变：X、Y"（`loadoutsSharingProfiles`，`src/lib/loadout-lifecycle.ts`）。提交时只写这次导入改了的方案（`changedParts`），没动到的方案不重写。

### 4.4 场景 C：在市场找方案

```
┌ 方案 ──────────────────────────────────────────────────────────────┐
│ [发现] [我的分享] [已导入]              分享码 [RL-____-____] [打开] │
│                                                                    │
│ 🔍 [搜索标题、简介、标签、条目名或作者]                            │
│ 专精 [不限 ▾] 语言 [全部 ▾] 内容 [全部 ▾] 排序 [最热 ▾]            │
│ ┌──────────────────────────────┐ ┌──────────────────────────────┐  │
│ │ [封面截图]                   │ │ [封面截图]                   │  │
│ │ 月刃 全套循环提醒       v3   │ │ S4 老二 机制提醒        v2   │  │
│ │ 玩家#3F2A · 2 天前更新        │ │ 青柠 · 5 天前                 │  │
│ │ ⬇ 1.2k  ♥ 210                │ │ ⬇ 431  ♥ 88                   │  │
│ └──────────────────────────────┘ └──────────────────────────────┘  │
│                         [ 显示更多 ]                                │
└────────────────────────────────────────────────────────────────────┘
```

- 专精筛选默认**不限**（v2 用户定），可改成「当前专精」（检测到的专精，没检测到时用当前配装关联的专精）或任一专精；选了专精时结果包含该专精和"通用"的方案。发布时只有含技能监控内容的方案才带专精，Boss 时间轴、DPS 外观等默认通用。
- 语言筛选默认**全部语言**（2026-12-04 用户定），可选简体中文 / English / 日本語，只返回该语言的方案。语言指作者自己写的文字（标题、简介、自定义语音文字）；游戏里的名称和自动语音按导入者的界面语言生成，与它无关。见 D23。
- 卡片显示第一张截图作为封面（16:9 缩略图，懒加载；没有截图时同样大小的占位），以及标题、作者、版本、简介、标签、导入数和点赞；**不列各类条目的数量**（v2 用户定：概览只帮玩家挑方案，内容在详情页看）。点卡片进详情页（§4.5）。
- "内容"按区域筛选：技能监控 / 怪物监控 / DPS 统计 / 伤害数字（发布时由客户端按条目的区域写入）。
- **不做副本下拉**（用户定）：客户端没有"技能→副本"对照表，改为作者公开时加最多 8 个自定义标签（每个 ≤12 字，如「S4」「老二」），点击卡片上的标签即按标签搜索；搜索覆盖标题、简介、标签、条目名和作者昵称。
- 排序：最热 / 最新 / 导入最多 / 点赞最多。结果分页"显示更多"（每次 20 个），不截断；两次加载之间排序可能变化（新发布、点赞），追加时按 id 去重，重复的卡片留在原位置并更新数字。
- 卡片上的 ♥ 点赞；客户端版本低于方案要求时显示"需要更新客户端"。

### 4.5 详情页、截图与试用（v2）

v2 起**删掉了编辑态 + 演示数据的试用预览**（D15，用户定）：要切到游戏画面、面板带编辑框不像实战、DPS 统计等看不到，客户端还要为每类条目维护演示数据。改为：

- **作者截图**：只有公开方案能带（D14），最多 4 张，作者在发布或编辑时选文件、拖入或 Ctrl+V 粘贴；审核通过后改图直接生效（和改标题一样，靠举报兜底）。客户端在内存里用 canvas 转成 WebP（原图最长边 1920、≤1 MiB；缩略图 480、≤64 KiB），顺带去掉原文件的元数据。
- **包含内容**：打开详情页时只下载方案包、不下载音频（§5.9），按当前配装出计划，只读列出每个条目和它的新增/不同/相同状态。
- **语音**：列出方案里每条启用的播报（触发条件 + 文字），只给文字（D21）：别人本机没有生成过这些语音，TTS 试听只会建一条空短语、什么也不响。作者附带的音频单独列出，[▶] 直接播放服务器上的文件。
- **导入**（D16）：只有一个 [导入…]，打开导入向导（§4.3）选条目、目标配装、是否用作者音频；从「已导入」进来时是 [导入新版本…]，向导只预选作者改过的条目，本地改过的标警告。详情页不显示「导入过到哪个配装」（用户定：导入记录只服务于更新，不核对配装现状，显示出来反而误导）。

**本地不留垃圾**：截图用服务器地址直接显示，由 WebView2 自带的 HTTP 缓存管理（服务端给 `immutable`，缓存有上限、自动淘汰），应用不写图片文件；方案包和作者音频试听只在内存里；详情页不碰语音库（导入的音频仍由用户自己清理，规则不变）。

### 4.6 导入完成

```
┌ 导入完成 ──────────────────────────────────┐
│ 已导入到「月刃-日常」：新增 9 项，替换 2 项 │
│ 语音：14 条绑定，9 条需要生成               │
│        [立即生成]   [稍后在语音页生成]      │
└─────────────────────────────────────────────┘
```

- [立即生成] 走现有语音同步生成队列。语音未启用或模型未安装时，改为提示"去语音页设置"。
- 导入先把作者音频写进短语库（可能要下载），之后对**当时的**目标配置重新出计划、应用、提交，这一段同步完成，所以等待期间别处改的设置（浮窗里拖面板、按专精切换配装等）不会被改回去。新增、替换按实际写入的条目统计；放不下的条目单列一行。
- 没有撤销（D20，用户定）：快照只能活到关掉弹窗或离开页面，而试用要进游戏、必然离开，撤销形同虚设。想试用就导入为新配装，不合适删掉；导入前提交的是目标配装四份方案的整份替换，向导里列清了会新增和替换的条目。

### 4.7 我的分享（P1）/ 已导入（P2）

```
│ 标题                   分享码         状态               导入  操作          │
│ S4 老二 机制提醒  v2   RL-7K2M-9QXD   公开 · 已通过      431   [发布新版本][⋯] │
│ 月刃循环          v1   RL-Q8WD-2MNC   仅分享码            12   [发布新版本][⋯] │
│ 测试              v1   RL-H3TA-W6PZ   审核未通过：标题含敏感词      [修改]   │
```

`[⋯]`：复制分享码 / 改为公开或仅分享码 / 删除。

P2 状态标签：仅分享码 / 公开 · 审核中 / 公开 · 已通过 / 公开申请未通过：原因 / 已下架：备注。操作增加「公开到市场」「改回仅分享码」，编辑可改标签和适用专精；区块顶部设置作者昵称（≤16 字，过关键词表）。v2：公开方案的编辑表单里可以增删、排序截图，列表行显示截图缩略图。

发布新版本：上一版是整套配装时，默认勾选来源配装现在的全部条目（作者后来加的也在内），新版仍是整套；上一版是局部方案时，只按上一版清单里的条目预选，一项都对不上就不勾（不退回全选），由作者自己挑。清单超过 30 KiB 会截断（局部方案约 200 项以上），这时多出的条目要作者自己在勾选树里补上，不为此另读旧包。市场的区域筛选：局部方案按作者勾选的全部条目算区域，整套配装只按监控内容算（每套配装都带各区域的外观，按外观算会让整套配装出现在所有筛选里）。截图还在上传时，「下一步」和「保存」不可点。

P1 实际交付（侧栏「方案分享」页）：顶部输入分享码打开导入向导；「我的分享」每行显示标题、分享码、版本、更新日期、条目数、导入次数，被下架时显示管理员备注；操作为复制分享码、发布新版本、修改标题简介、删除（原有的复制链接、打开网页已按 D13 去掉）。P1 没有公开/审核状态。

"已导入"标签页列出从市场导入过的方案、导入到哪个配装、是否有新版本。点"有更新" → 打开详情页（v2）→ [导入新版本…]，向导只预选变化的条目；本地改过的条目标"你改过，更新会覆盖"。

P2 实现：导入记录放在独立的 `shareImports` 存储（不随配装和导出走），每条记录按"发布 + 配装"保存导入的版本、每个导入条目的作者原样哈希与导入后本地哈希，以及该版本提供过的全部条目。更新时只预选"导入过且作者改了"和"这一版新增"的条目，玩家上次没导入的不预选；被预选且本地改过的条目加警告；导入过、但本机已经删掉的条目也算本地改过（更新会把它加回来）。作者只换了某条短语的录音（条目不变、音频 sha 变了）也算改过：条目哈希包含它播放的作者音频的 sha。条目按记录放回上次写入的位置：组合 Buff 和自定义计数器沿用上次分到的 id，不再因为和本地同 id 冲突另分新 id、多出一份。同一方案再导入同一配装时（不论从「已导入」还是发现页打开向导）都按更新处理，记录按"发布 + 配装"查。新版本里没有要导入的条目时（只改了玩家上次跳过的），确认按钮变成 [跳过 vN]：只把记录推进到这一版（这一版提供的条目记为看过），不改配置、不计导入次数，「有更新」随之消失。更新时作者互换了两个技能的格子也能照做：写入时一并传入本次导入的条目集合，被其中某个技能占着的格子视为空。打开页面时用 `POST /v1/market/latest` 一次查所有记录的最新版本。

### 4.8 网站 bptimer.cn

v2 起网站**没有分享页**（D19，用户定：网页介绍没人看）：`/s/{code}` 页面与它的文案、接口封装都已删除，客户端也不再生成或识别链接（D13）。网站只有管理页 `admin/market`（§6.7）。`/market` 列表与详情从未做（P2 用户定只做客户端）。

---

## 5. 客户端架构

### 5.1 模块

```
                ┌──────────────────────── src/lib/share/ ─────────────────────────┐
 SETTINGS       │ registry.ts   条目类型注册表 + 字段归属表                        │
 (各 RuneStore) │ kinds/*.ts    每个条目类型：schema / extract / apply / diff /     │
     ▲  │       │               deps / describe                                    │
     │  ▼       │ bundle.ts     分享包信封：解析、迁移、构建                       │
 drafts ◄──────►│ legacy.ts     LoadoutExport v2 → 分享包                          │
 (4 份方案      │ plan.ts       分享包 × 目标配装 → ImportPlan                     │
  + 全局依赖)   │ apply.ts      ImportPlan + 选择 → drafts → 一次提交              │
                │ voice.ts      语音绑定导出/导入规则                              │
                │ voice-lines.ts 方案里的语音播报 → 详情页的文字清单（纯函数）     │
                │ images.ts     截图尺寸与 WebP 编码（内存中）                     │
                │ manifest.ts   分享包 → 清单快照（管理页显示 / 服务器索引）       │
                └──────────────────────────────┬───────────────────────────────────┘
                                               │ 字节
                ┌──────────────┬───────────────┴──────────┐
                │ 文件 / 粘贴  │ 分享码 / 市场             │
                │ (Tauri 对话框)│ src-tauri/src/market/     │──► bptimer.cn /v1/market
                └──────────────┘ (reqwest，token 只在 Rust)│
                                 └─────────────────────────┘
 UI: src/routes/main/market/、src/lib/components/share/
     (ShareDetail、ImageEditor、ItemTree、ImportDialog、PublishDialog)
```

### 5.2 条目类型清单

所有类型实现同一个接口：

```ts
type Category = "content" | "appearance" | "layout";
type Scope = "loadout" | "global";

interface ItemKind<D> {
  id: KindId;                 // "buff.monitor"
  version: number;            // 条目 DTO 版本，升级时写迁移
  category: Category;
  scope: Scope;               // global = 写入全局 store（组合 buff、P3 的小地图语音等）
  singleton: boolean;         // 外观/布局块没有 key
  schema: v.GenericSchema<D>; // DTO 校验
  list(src: ProfileSet): string[];                         // 枚举 key
  extract(src: ProfileSet, key: string): D;                // 纯函数
  deps(data: D): ItemRef[];                                // 依赖的其他条目
  diff(dst: ProfileSet, key: string, data: D): DiffResult; // absent | same | differs(子项)
  apply(dst: Drafts, key: string, data: D, ctx: ApplyCtx): void; // 在 draft 上改
  describe(key: string, data: D, lookup: GameLookup): ItemLabel; // 名称、图标、副标题
  migrate?: Record<number, (old: unknown) => unknown>;
}
```

**内容类（keyed）**

| Kind | key | 聚合的现有字段 | 依赖 |
|---|---|---|---|
| `skill.cd` | 技能 id | `monitoredSkillIds` 成员；所在 `skillCdRegions` 区域；`skillVoiceConfigs[id]` | `skill.cdRegion` |
| `buff.monitor` | buff id（负数为组合） | `monitoredBuffIds` 成员；`buffPriorityIds` 位次；`buffAlerts[id]`；`buffVoiceConfigs[id]`；所在 `buffGroups`；全局 `skillMonitor.buffAliases[id]` | `buff.composite`、`buff.group` |
| `buff.coverage` | 条目 id | `buffCoverageEntries` 项 | `buff.composite` |
| `panel.attr` | attrId | `monitoredPanelAttrs` 项；`panelAreaRowOrder` 位次 | — |
| `counter.user` | ruleId | `userCounterRules` 项（含 `voice`） | — |
| `counter.presetVoice` | ruleId | `presetCounterVoiceConfigs[ruleId]` | — |
| `panel.custom` | 面板 id | `customPanelGroups` 项（entries 引用 buff/计数器） | `buff.composite`、`counter.user` |
| `monster.buff` | Buff ID | 成员来源、优先级、告警、语音及全局别名 | — |
| `monster.buffPanel` | 面板 ID | 名称、成员顺序及默认面板的「监控所有自身施加」 | 成员 Buff、该面板的样式与布局 |
| `monster.buffPanelStyle` / `layout.monsterBuffPanel` | 面板 ID | 独立外观 / 位置与缩放，可分别应用到已有面板 | — |
| `monster.selfBuff` | buff id | `selfAppliedBuffIds` | — |
| `teammate.buff` | buff id | `teammateBuffIds` | — |
| `teammate.cd` | 职业键 | `teammateCdSkills[key]` | — |
| `dbm.skill` | DBM 技能 id | `dbmAliases[id]`、`dbmVoiceConfigs[id]` | — |
| `fantasy.monster` | 幻想技能 id（v9 前的分享包是召唤物 monsterId，导入时换算） | `fantasyWhitelistSkillIds`、`fantasyAliases[id]` | — |
| `entity.duration` | `monsterId:scope` | `entityDurationEntries` 项、`entityVoiceConfigs[key]` | — |
| `monster.skill` | 技能 id | `monsterSkillEntries` 项、`monsterSkillVoiceConfigs[id]` | — |
| `roster.skill` | 技能 id | `rosterSkillEntries` 项、`rosterSkillVoiceConfigs[id]` | — |
| `challenge.group` | 分组 id | `liveProfile.challengeWatch.groups` 项 | — |
| `damage.group` | 分组 id | `SkillDamageGroup`，带字体 id 和字体名；字体文件放在包的 `fonts` 里 | — |

**依赖 / 容器类**

| Kind | key | 内容 |
|---|---|---|
| `buff.composite`（global） | 组合 id | `skillMonitor.buffComposites` 项 |
| `buff.group` | 分组 id | `BuffGroup` 中除成员列表外的字段（尺寸、行列、显示开关、位置） |
| `skill.cdRegion` | 区域 id | `SkillCdRegion`（名称、行列、位置、缩放、间距） |
| `voice.clip` | 资产 id | 特殊短句音频（§5.8） |

**外观类（singleton）**

每个面板一块，例如 `style.textBuffPanel`、`style.shieldDetail`、`style.resourceText`、`style.overlayText`、`style.buffCoverage`、`style.hatePanel`、`style.bossDbmPanel`、`style.entityDurationPanel`、`style.rosterPanel`、`style.teammatePanel`、`style.teammateCdPanel`、`dps.columns`、`dps.header`、`dps.table`、`dps.appearance`、`dps.history`、`damage.options`，以及开关块 `skill.options`（`enabled`、`autoHideInDailyScenes`、`buffDisplayMode`、`textBuffMaxVisible`、`monitoredBuffCategories`…）、`monster.options`（各 `*MonitorAll`、`roster`、`hateListMaxDisplay`…）。完整清单由 §5.3 的字段归属表生成，不手工维护。

**布局类（singleton）**

`layout.skill`、`layout.monster`、`layout.damage`：直接复用 `src/routes/hud-overlay/hud-edit-session.ts` 里已有的 `pickSkillProfileLayout`/`pickMonsterLayout`/`pickDamageProfileLayout` 与对应的 restore（移到 `$lib/hud-layout.ts` 共享）。

### 5.3 字段归属表与穷尽检查

导出最容易出的 bug 是"新加字段忘了导出"。用编译期检查杜绝：

```ts
const SKILL_FIELD_OWNER = {
  name: "meta",
  monitoredSkillIds: "skill.cd",
  skillCdRegions: "skill.cdRegion",
  skillCdLayout: "legacy",            // 已弃用，规范化时转成区域 1
  monitoredBuffIds: "buff.monitor",
  buffAlerts: "buff.monitor",
  buffVoiceConfigs: "buff.monitor",
  textBuffPanelStyle: "style.textBuffPanel",
  overlayPositions: "layout.skill",
  // …每个字段都必须出现
} as const satisfies Record<keyof Omit<SkillMonitorProfile, "id">, KindId | "meta" | "legacy">;
```

怪物、DPS、伤害数字三份方案各一张，写法与现有 `MONSTER_PROFILE_FIELD_KEYS` 的穷尽检查一致（`settings-store.ts:2436`）。再加一条往返测试兜底：对每个预置和测试夹具，`extractAll → apply(空方案)` 规范化后必须等于原方案（§10）。

### 5.4 分享包格式 v1

```jsonc
{
  "kind": "resonance-logs-share",
  "format": 1,
  "createdBy": { "app": "1.9.0", "locale": "zh-CN" },
  "requires": { "minApp": "1.9.0" },      // 由所含条目类型的最高版本推导
  "meta": {
    "title": "S4 老二 机制提醒",
    "whole": false,                       // true = 整套配装（导入默认"新建配装"）
    "loadoutName": null,
    "classKey": null,
    "specCfgId": null,
    "frame": { "width": 2560, "height": 1440,  // 作者布局对着的游戏窗口（§5.7）
               "game": { "left": 480, "top": 270, "width": 1600, "height": 900 },
               "panels": [                       // 对齐时显示的面板：存的位置 + 实测外框
                 { "at": { "x": 1180, "y": 1240 },
                   "box": { "left": 1180, "top": 1180, "width": 360, "height": 60 } } ] }
  },
  "items": [
    { "kind": "dbm.skill", "v": 1, "key": "3310021",
      "data": { "alias": "撞球",
                "voice": { "cast": { "enabled": true,
                                     "phrase": { "source": "custom", "text": "两秒后撞球", "language": "zhCn" } } } } },
    { "kind": "buff.composite", "v": 1, "key": "-1838",
      "data": { "name": "刃舞", "memberIds": [2110054, 2110055], "mode": "mostUrgent" } },
    { "kind": "layout.monster", "v": 1, "key": "", "data": { } }
  ],
  "assets": [
    { "id": "clip1", "type": "audio/wav", "sha256": "…", "bytes": 19234, "durationMs": 400,
      "fileName": "叮.wav", "name": "叮", "text": "", "language": "zhCn",
      "data": "base64…" }                 // 仅文件渠道内嵌；分享码/市场渠道为空，按 sha256 下载
  ],
  "fonts": [                              // 伤害数字字体（文件渠道；整套导出一直带字体）
    { "id": "font_…", "name": "站酷快乐体", "dataUrl": "data:font/ttf;base64,…" }
  ]
}
```

约定：

- 依赖和容器也是 `items` 里的普通条目，不另设字段。服务器只看信封，不理解 `data`。
- `(kind, key)` 在包内唯一。key 一律是字符串。
- 整套配装就是 `whole: true` 加上全部条目。
- 文件扩展名 `.rlshare.json`。导入时同时接受旧的 `resonance-logs-loadout` v2 文件。

### 5.5 导入管线

```
字节(文件 | 粘贴 | 分享码 | 市场)
  → parseEnvelope        信封校验（kind/format/大小）
  → migrateItems         按条目 v 逐级迁移到本机版本；高于本机的标"需要更新"
  → validateItems        各 kind 的 valibot schema；失败的条目单独标红，不拖垮整包
  → resolveDeps          建依赖图
  → plan(target)         与目标配装比较 → ImportPlan（行：kind/key/名称/状态/依赖/默认动作）
  → 用户选择（向导）
  → applyPlan(drafts)    在四份方案 + 全局依赖的深拷贝上修改，处理 ID 重映射
  → normalize            复用现有 normalizeSkillProfile 等
  → commit               每个 store 只赋值一次；活动方案走现有镜像切换
  → 来源记录（P2）、语音同步
```

依赖自动勾选：勾选一个条目时，目标里缺失或不同的依赖跟着勾上，显示为"↳ 随「X」一起导入"。用户取消依赖时提示回落行为，例如"刃舞将不显示"或"放入默认分组"。

### 5.6 冲突与 ID 重映射

| 对象 | 规则 |
|---|---|
| keyed 内容条目 | 按 `(kind, key)` 比较。"替换" = 用包内 DTO 覆盖该条目聚合的全部字段；"保留我的" = 跳过 |
| 组合 buff（负 id，全局） | 目标有同 id 且定义相同 → 复用；同 id 不同定义 → 用 `allocateBuffCompositeId` 分配新 id；没有 → 沿用原 id。重写包内所有引用（buff 条目、分组成员、覆盖率、自定义面板 entries） |
| 自定义计数器 ruleId（按方案自增，容易撞） | 同 id 同定义 → 复用；否则分配新 id（把 `src/routes/main/skill-monitor/+page.svelte:975` 的 `getNextUserCounterRuleId` 移到 `$lib` 共用），重写自定义面板 entries 的 `sourceType: "counter"` 引用 |
| 容器（分组/区域/面板，UUID） | 同 id 视为同一容器（同源更新的场景）；否则新建。容器未被勾选时，条目放入目标的默认容器（第一个区域/分组） |
| 区域数量上限 | 技能 CD 区域并集仍 ≤10（`MAX_SKILL_CD_REGIONS`），超出的放入最后一个区域并提示 |
| 全局别名 | 导入者已有该 id 的别名时不覆盖，向导里显示"保留你的别名「X」" |
| 外观块 | 整块替换 |
| 职业绑定 `linkedTalentStageCfgId` | 只作为元数据和筛选标签，不自动绑定（目标可能已有绑定，且每个专精只能绑一个配装） |

### 5.7 布局规则

- 布局条目按容器 id 记位置，计划和写入直接用包里校验过的数据（`rowData`），不从临时还原的作者配置里读：单独分享布局时包里没有这些容器，接收者同 id 的容器照样按作者的位置移动。
- 位置（屏幕坐标、大小）归布局条目管；条目在列表里的顺序也算位置。内容条目只在**新建**容器时带上作者的位置和顺序（条目类型的 `placement` 字段，`share/kind.ts`）。
- 合并到已有配装：布局默认不勾。目标已有的容器（同 id 的伤害数字分组、自定义面板、Buff 分组、技能 CD 区域）保留玩家的位置、大小和顺序，只更新内容；新加的容器放在作者的位置。勾选布局时，已有容器也换成作者的位置。
- 比较版本（「不同」、更新预选、「你改过」）不看位置和顺序：玩家拖动面板不算改过，作者挪了位置也不算改了内容。
- 新建配装的计划以空配置为目标；方案没带伤害数字分组时，新配装才补一个默认分组（和应用里新建配装一致），不会在作者的分组之外多出一个空组。
- 旧版 `.json` 配装文件（v2）是本机自己的备份：转换时语音绑定原样保留；导入时短语绑定指向本机短语库里有的短语就保留，没有（换了电脑）改为按名称朗读。
- 位置按布局参照换算（2026-11-28 改定，替代原先的「原样写入、不缩放」）。`meta.frame` 是作者布局对着的游戏窗口：HUD 显示器画布和其上的游戏客户区，逻辑 px，`game: null` 表示整个屏幕就是游戏；`panels` 是那时显示的面板（存的位置 `at` + 编辑模式实测的外框 `box`）。它在作者完成编辑布局、跟随或忽略游戏窗口变化时记下（机器级 store `hudLayoutFrame`），不在导出时取，因为作者的游戏窗口之后可能改过大小。打开包时（`unpackBundle`）把作者的位置和大小从 `meta.frame` 换算到本机参照，一次完成，下游的计划、写入、「已有容器保留本地位置」都不用改：
  - 面板外框比可见内容大，玩家靠外框交叉来紧密排布，所以换算按组进行：外框间距 ≤ 20px（两个编辑框各向外 10px，刚好相碰）的面板传递合并为一组，整组刚性移动，组内相对位置 × k。
  - 每组（没测到外框的点当作大小为 0 的组）按盒子中心落在游戏窗口哪个三等分区，保持起边、中线或终边的距离 × k；窗口外的组并入两侧分支，保持到最近窗口边的距离 × k。k = 本机游戏窗口高度 / 作者游戏窗口高度，因为游戏 UI 随窗口高度等比缩放。比例相同时三支等价，即整体相似变换。
  - 最后按组的真实大小（× k）夹回本机屏幕，整组一起移，不拆开。
  - `t.point(p)` 按 `at` 坐标查组：walker 和条目传进来的正是存的位置，接口不变。作者导出的配装不是对齐时那套（位置对不上）就退化为逐点换算。
  - 面板的 scale、图标 px、队友 CD 贴队伍栏的槽位几何一起 × k，并夹到编辑器的上下限。
  - 每个带屏幕几何的条目类型实现 `relayout`，和本机整体跟随用的 `hud-layout/walk.ts` 共用同一组 helper；`share/relayout.test.ts` 保证两边一致。
  - 参照相同（误差 2px 以内）、或任一方没有参照时不换算：同一台电脑导出再导入原样不变，旧文件原样导入。更新检测的作者哈希用原始 `bundle.items`，不受换算影响。
  - 编辑模式的「游戏窗口变了」提示也用同一套换算，同时处理移动和大小变化。

### 5.8 语音规则

分享包里只有绑定关系和文字。导入者用自己的音色生成，托管短语按 `来源:规则键~hash(语言,文本)` 命名（`src/lib/voice/phrase-key.ts`），相同文字自动复用已有音频。

| 本机绑定 | 分享包内 | 导入后 |
|---|---|---|
| `auto` | 原样 | 按导入者界面语言，从主体名生成 |
| `custom`（文字 + 语言） | 原样 | 同左 |
| `custom` 固定了 `generationSource: preset` | 保留语言固定 | 同左 |
| `custom` 固定了 `generationSource: http`（本机 providerId） | 去掉固定 | 用导入者的默认音源 |
| `phrase` → 短语库条目，音频是 TTS 生成的 | 转成 `custom`（短语文字 + 语言） | 导入者生成 |
| `phrase` → 短语库条目，音频是导入的音频（`VoiceAssetSource::Imported`）= **自定义音频** | 作者选"附带自定义音频"：`{ source: "phrase", phraseId: "clip:<id>" }` + `assets` 里的音频；不附带：转成 `custom` 文字 | 导入者选"使用作者的音频"：音频写入短语库（Imported，同一段音频只存一份），绑定指向新的本地短语 id；选"用我的音色生成"：转成文字绑定 |
| 内置提示音（`voice:alert:*`、`voice:countdown:*`） | 属于全局语音设置，不在配装里 | 每个安装都自带，无需传输 |

事件参数（`enabled`、`priority`、`secondsBefore`、`finishBefore`、`countdown`、`castDelaySeconds`、`castCountdown`）原样携带。

**自定义音频全有或全无**（用户定，覆盖早先"每包 ≤8 段"的设想）：

- 作者在确认页一个开关「附带自定义音频（N 段，共 X 秒）」，默认开：开则全部带上，不设段数上限；关则全部转为文字绑定。
- 导入者一个开关「使用作者的音频 / 用我的音色生成」，默认用作者的，同样全有或全无。
- 单段沿用短语库导入规则（`voice/import.rs::decode_bytes`：0.2–30 秒）；短语库里的音频本来就过了这道检查。
- 上限各管一处：分享码每版本的自定义音频（按不同 sha 计）≤ 30 MiB，由桌面 Rust 发布前和服务端检查（`audio_quota_exceeded`）；文件和复制文本整体 ≤ 48 Mi 字符（`MAX_SHARE_BUNDLE_CHARS`），导出时对最终文本检查一次（`bundleText`，音频、字体、条目一并算），读取用同一个上限，所以应用导出的文件都能读回。
- 作者音频写入短语库时带上包里的原文和语言（`text`/`language`，没有原文用名称），接收者再分享、下一个人选「用我的音色生成」时读的是原文，不是文件名。
- 分享码导入不把音频拼进 JSON：窗口拿到的方案包里音频只有 sha 和大小，导入时每段用 `market_import_clip(sha)` 由桌面端下载、校验 sha、直接写入短语库，只把短语 id 交回窗口。
- 不另外校验文件里音频的完整性：短语库写入时本来就要解码（格式、0.2–30 秒），写不进去的段落改为朗读文字并在完成页提示；分享码的音频由桌面端按 sha 下载校验。

### 5.9 详情页的数据（v2；原试用预览会话与演示数据已删除）

- **打开**：`market_lookup` → `market_open(bundleSha)`。后者只下载方案包，按服务器存的样子交给窗口：`assets[]` 有 sha256 和大小，`data` 为空。`openBundle(text, "market")` 不碰音频字节（导入时由桌面端按 sha 下载校验）；方案包里找不到的音频按文字朗读。遇到 `404`（作者刚发了新版本，旧版文件已不再提供）重新查一次分享码再打开。
- **内容**：计划只用来给只读清单标「新增/不同/相同」，目标为当前配装（更新时为导入过的配装）。
- **语音列表**：`shareVoiceLines(unpacked.source, buildVoiceBindingView())`：用方案内容替换视图里的技能/怪物部分，`collectBindings` 列出全部启用的绑定，只显示文字。小地图和游戏提示的语音是全局设置，不在方案里。
- **作者音频**：列出 `assets[]`，[▶] 用 `MarketInfo.blobBase + sha256` 的地址在 WebView 里播放，不导入语音库。
- **导入**：[导入…] 把详情页已打开的方案交给导入向导（`ImportDialog share={ listing, opened }`），不再下载一次；向导出计划、导入（作者音频逐段 `market_import_clip`）、记录到「已导入」并计导入次数。
- **截图**：`MarketInfo.blobBase`（Rust 用 `Endpoints` 拼好）加 sha 直接作 `<img src>`；上传走 `market_upload_image(full_base64, thumb_base64)`，返回 `{full, thumb}` 交给发布或编辑请求。

### 5.10 重构清单

| # | 改动 | 说明 |
|---|---|---|
| R1 | 新增 `src/lib/share/` | 结构见 §5.1 |
| R2 | 拆分 `src/lib/loadout-import.ts`（1328 行） | valibot schema 按条目类型移入 `kinds/*`；`parseLoadoutExport` 只作为 `legacy.ts` 的入口保留 |
| R3 | 导出导入统一走分享包 | `exportLoadout` = 全选构建分享包；配装页 [导入] = 导入向导（"全部导入 + 新建配装"仍是一键路径） |
| R4 | 预置不动 | 8 个预置 JSON 保留 v2 格式，经 `legacy.ts` 读取，预置同步流程不变 |
| R5 | 全局依赖随包 | 修复组合 buff 被剪掉的问题；`pruneUnknownCompositeRefs` 只用于真正缺失的引用 |
| R6 | 一次提交 | apply 在 draft 上完成，每个 store 只赋值一次（现在每次赋值都会整份 IPC + 写整个文件） |
| R7 | ~~`Loadout.transient?: "preview"`~~ | 已删除：试用预览从未发布，临时配装字段、列表过滤、自动切换判断和启动清理一并移除 |
| R8 | 布局函数上移 | `hud-edit-session.ts` 的 pick/restore 移到 `$lib/hud-layout.ts`，HUD 编辑和分享共用 |
| R9 | 路由 | `TOOL_ROUTES` 增加 `/main/market` |
| R10 | Rust | `bptimer::Endpoints` 增加 market URL；新 `market` 模块（§5.11） |
| R11 | 来源记录（P2） | 新 store `shareProvenance`：`{ loadoutId, listingId, rev, items: [{kind, key, hash}] }` |
| R12 | HUD 数据源可切换 | `HudOverlayPullSession` 增加 `setDemoSource`；新增 `HUD_PREVIEW_EVENT`（主窗口 → HUD 窗口：开关、focus、演示选项） |
| R13 | ~~演示生成器~~ | v2 已删除（D15）：`src/lib/share/demo/`、各 kind 的 `demo`、HUD 预览横幅、浮窗演示数据源与临时预览配装都已移除 |

**不做的重构**：不把配置存储本身改成条目化结构。那需要迁移所有设置页、镜像机制和 `monitoring.json`，风险远大于收益。投影层 + 字段归属表 + 往返测试，可以在不动存储的前提下得到同样的用户体验。

### 5.11 Rust `market` 模块

P1 实际实现（协议细节见 [`MARKET_PROTOCOL.md`](MARKET_PROTOCOL.md)）：

```
src-tauri/src/market/
  bundle.rs    剥离音频与字体 + gzip；下载后解压（限 2MiB）并把音频按 sha 填回，纯函数
  client.rs    MarketService：复用 bptimer::Credentials / Endpoints / user_agent；连接 10s、请求 90s；幂等请求退避重试 2 次；401 时作废本地 token
  commands.rs  specta 命令
  error.rs     MarketError { code, status, message }，code 为服务端错误码或本地码
```

| 命令 | 作用 |
|---|---|
| `market_publish(request)` | 收整包 JSON（与文件导出相同）+ manifest；校验每段音频 sha → PUT 音频 → PUT 分享包 → POST 发布；`listingId` 有值时发布新版本；幂等键由窗口每次发布生成，重试复用 |
| `market_lookup(code)` | 分享码详情 |
| `market_open(bundleSha)` | 下载并校验分享包，按服务器存的样子返回 JSON 文本（音频只有 sha 和大小），交给 `openBundle(text, "market")`（v2 起取代 `market_download`） |
| `market_import_clip(sha, name, fileName)` | 下载并校验一段音频，写入短语库，返回短语；音频不经过窗口 |
| `market_mine()` | 我的分享；本机没有 token 时返回空，不注册 |
| `market_edit` / `market_delete` / `market_report` / `market_record_import` | 改标题简介、删除、举报、导入计数 |
| `bptimer_export_credential(path)` / `bptimer_import_credential(path)` | 作者凭证文件读写，只在 Rust 层；导入前用 `GET /me/listings` 验证 |

P1 不做本地 blob 缓存（每次查找重新下载）；下面的列表、点赞、昵称命令属于 P2。

原设计：

```
src-tauri/src/market/
  mod.rs       MarketClient（复用 bptimer::Credentials / Endpoints / user_agent）
  api.rs       请求、响应类型，错误码映射
  cache.rs     app_local_data_dir/market/blobs/<sha>，按 sha 校验，LRU 50MB
  commands.rs  specta 命令
```

| 命令 | 作用 |
|---|---|
| `market_search(query)` | 列表 |
| `market_listing(id)` / `market_resolve_code(code)` | 详情 |
| `market_fetch_bundle(id, rev)` | 下载分享包与音频（缓存、校验 sha），返回 JSON 文本 |
| `market_publish(bundleJson, meta)` | gzip → sha → PUT blob（含音频）→ POST listing（带幂等键） |
| `market_publish_revision(id, bundleJson, changelog)` | 发布新版本 |
| `market_update(id, patch)` / `market_delete(id)` | 改信息、可见性，删除 |
| `market_mine()` | 我的分享 |
| `market_like(id, on)` / `market_report(id, reason, detail)` / `market_imported(id, rev)` | 互动；导入成功后计数 |
| `market_set_nickname(name)` | 作者昵称 |

token 不进入前端。网络错误按服务端 `code` 映射为三语文案。离线时市场页显示离线状态，文件导入不受影响。

---

## 6. 服务端设计（bptimer-main）

### 6.1 模块与存储

```
apps/server/src/market/
  mod.rs        MarketHub（SqlitePool、blob 目录、配置）；挂到 App
  db.rs         sqlx sqlite 查询
  blobs.rs      内容寻址存储：DATA_DIR/market/blobs/ab/<sha>，临时文件 + rename 原子写入
  validate.rs   信封校验、解压炸弹防护、文本抽取
  codes.rs      分享码生成
  http.rs       公共与作者接口
  admin.rs      审核接口（只挂在现有的回环 admin 监听上）
  moderation.rs 关键词表（热加载）
apps/server/migrations_market/0001_init.sql
```

**单向镜像到 MariaDB**（用户定）：设置了 `DATABASE_URL` 时，每次本地写入后把变化的行（整行镜像）放进现有的写后队列，和上报、clients 一样批量单向写入 `market_*` 表，便于在一个数据库里查询所有数据；服务器从不读镜像，远端慢或断开不影响分享码。已删除的方案、历史版本和被回收的 blob 在镜像里保留（`state = 'deleted'`、`collected_at`），热度和搜索文本不镜像。镜像开启前已有的行在启动时补齐一次（按数据库指纹记录），`POST /v1/admin/market/resync` 可手动重新补齐。

**为什么用 SQLite 而不是现有 MariaDB**：现有 MariaDB 是可选的、可能在远端（`store.rs` 头注释：高 RTT），设计为只写不读。市场需要查询、分页、计数，而且是权威数据，应该和 `clients.json` 一样放在 `DATA_DIR` 里一起备份。sqlx 已是依赖，加 `sqlite` feature 即可。

### 6.2 数据表

```sql
CREATE TABLE authors (
  client_id   INTEGER PRIMARY KEY,           -- 来自 clients.json
  public_id   TEXT NOT NULL UNIQUE,          -- HMAC(client_id) 截断，对外显示 "玩家#3F2A"
  nickname    TEXT,                          -- ≤16 字，过审核
  created_at  INTEGER NOT NULL
);

CREATE TABLE listings (
  id          TEXT PRIMARY KEY,              -- 10 位 base32
  code        TEXT NOT NULL UNIQUE,          -- 8 位 Crockford base32
  author_id   INTEGER NOT NULL REFERENCES authors(client_id),
  visibility  TEXT NOT NULL,                 -- unlisted | public
  review      TEXT NOT NULL,                 -- none | pending | approved | rejected
  state       TEXT NOT NULL,                 -- active | hidden | deleted
  reject_note TEXT,
  title       TEXT NOT NULL,
  summary     TEXT NOT NULL DEFAULT '',
  tags        TEXT NOT NULL DEFAULT '[]',    -- JSON
  class_key   TEXT,
  spec_cfg_id INTEGER,
  scene_ids   TEXT NOT NULL DEFAULT '[]',    -- 作废（P2 改为标签 + 搜索）；迁移 0001 已建，不再使用
  kinds       TEXT NOT NULL,                 -- JSON {"dbm.skill":6,...}，服务器从包内推导
  latest_rev  INTEGER NOT NULL,
  min_app     TEXT NOT NULL,
  imports     INTEGER NOT NULL DEFAULT 0,
  likes       INTEGER NOT NULL DEFAULT 0,
  hot         REAL NOT NULL DEFAULT 0,       -- 定时任务计算
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX listings_browse ON listings(visibility, review, state, hot);
CREATE INDEX listings_spec   ON listings(spec_cfg_id, updated_at);
CREATE INDEX listings_author ON listings(author_id, updated_at);

CREATE TABLE revisions (
  listing_id  TEXT NOT NULL REFERENCES listings(id),
  rev         INTEGER NOT NULL,
  bundle_sha  TEXT NOT NULL REFERENCES blobs(sha),
  manifest    TEXT NOT NULL,                 -- 客户端生成的清单快照（≤32KiB）
  changelog   TEXT NOT NULL DEFAULT '',
  app_version TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (listing_id, rev)
);

CREATE TABLE revision_assets (
  listing_id TEXT NOT NULL, rev INTEGER NOT NULL, sha TEXT NOT NULL REFERENCES blobs(sha),
  PRIMARY KEY (listing_id, rev, sha)
);

CREATE TABLE blobs (
  sha        TEXT PRIMARY KEY,
  media      TEXT NOT NULL,                  -- application/vnd.rl-share+gzip | audio/wav
  bytes      INTEGER NOT NULL,
  owner_id   INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE likes     (listing_id TEXT, client_id INTEGER, created_at INTEGER, PRIMARY KEY (listing_id, client_id));
CREATE TABLE imports   (listing_id TEXT, client_id INTEGER, day INTEGER,        PRIMARY KEY (listing_id, client_id, day));
CREATE TABLE reports   (id INTEGER PRIMARY KEY, listing_id TEXT, client_id INTEGER, reason TEXT,
                        detail TEXT, created_at INTEGER, resolved_at INTEGER);
CREATE TABLE idempotency (client_id INTEGER, key TEXT, response TEXT, created_at INTEGER,
                          PRIMARY KEY (client_id, key));
CREATE TABLE moderation_log (id INTEGER PRIMARY KEY, listing_id TEXT, action TEXT, note TEXT, at INTEGER);
```

**发布状态机**

```
            创建(unlisted)                       创建(public)
                 │                                   │
                 ▼                                   ▼
   ┌──────── unlisted/none ◄── 驳回 ──────── public/pending
   │             │      ▲                         │ 通过
   │  申请公开   │      │ 改回仅分享码            ▼
   │             └──────┴──────────────────► public/approved ──► 进入列表与搜索
   │
   └─ 任意状态 ─ 管理员隐藏 → hidden（详情返回 410）  ─ 作者删除 → deleted
```

- 仅分享码：不审核，只过关键词表；被举报后由管理员处理。
- **只审核第一次公开**（P2 用户定）：通过后改标题、简介、标签或发新版本都直接生效，只过关键词表，靠举报和下架兜底。曾通过的方案改回仅分享码后再公开，直接回到已通过。驳回时必须写原因，改回仅分享码并记 `review_note`，作者可修改后重新申请。
- P2 迁移 `0002_public.sql` 新增列：`domains`（区域，JSON）、`review_note`、`reviewed_at`、`search_text`（服务端按关键词表的规范化拼接标题、简介、标签、昵称和 manifest 条目名，LIKE 搜索）、`item_count`、`voice_bindings`、`clip_count`、`whole`（卡片数字）。
- 合规闸门：服务端 `MARKET_PUBLIC` 默认 off，关闭时拒绝公开申请和浏览（`403 public_disabled`），分享码照常；客户端按 `GET /v1/market/info` 决定是否显示「发现」和「公开」开关。

### 6.3 API

所有错误沿用现有格式 `{ "code": "...", "message": "..." }`。

**P2 实际实现以 [`MARKET_PROTOCOL.md`](MARKET_PROTOCOL.md) 为准**，与下表的差异：列表是 `GET /v1/market/browse?q=&spec=&domain=&sort=hot|new|imports|likes&offset=&limit=`（offset 分页；`spec` 含通用方案）；没有 `class`/`kind`/`scene` 参数和 `scene_ids` 字段；不做 `GET /v1/market/listings/{id}` 详情（按分享码查）；新增 `GET /v1/market/info`、`POST /v1/market/latest`、`GET /v1/market/me/profile`；新版本请求体带 `domains`，不改可见性、标签和专精。

**公共读取（匿名；带 token 时额外返回 `liked`）**

| 方法与路径 | 说明 |
|---|---|
| `GET /v1/market/listings?q=&class=&spec=&kind=&scene=&sort=hot\|new\|imports&cursor=&limit=` | 只返回 `public/approved/active`。`{ items: ListingCard[], next_cursor }` |
| `GET /v1/market/listings/{id}` | 详情：信息 + 最新版本 manifest + 版本列表 |
| `GET /v1/market/codes/{code}` | 按分享码取详情（包括 unlisted），大小写不敏感、忽略 `RL-` 和 `-` |
| `GET /v1/market/blobs/{sha}` | 分享包（gzip）或音频；不可变缓存 |

**作者与互动（`Authorization: Bearer <token>`）**

| 方法与路径 | 请求 | 响应 |
|---|---|---|
| `PUT /v1/market/blobs/{sha}` | 原始字节；`Content-Type: application/vnd.rl-share+gzip` 或 `audio/wav` | 201 新建 / 200 已存在：`{ sha, bytes }` |
| `POST /v1/market/listings` + `Idempotency-Key` | `{ title, summary, tags, visibility, class_key, spec_cfg_id, scene_ids, bundle_sha, asset_shas, manifest, changelog }` | 201 `{ id, code, review }` |
| `POST /v1/market/listings/{id}/revisions` + `Idempotency-Key` | `{ bundle_sha, asset_shas, manifest, changelog }` | 201 `{ rev, review }` |
| `POST /v1/market/listings/{id}/edit` | `{ title?, summary?, tags?, visibility?, scene_ids?, spec_cfg_id? }` | 200 详情 |
| `DELETE /v1/market/listings/{id}` | — | 204 |
| `GET /v1/market/me/listings` | — | 我的发布（含状态、驳回原因） |
| `POST /v1/market/me/profile` | `{ nickname }` | 200 |
| `POST /v1/market/listings/{id}/like` / `DELETE …/like` | — | `{ likes, liked }` |
| `POST /v1/market/listings/{id}/imports` | `{ rev }` | 204（同 token 同发布每天计一次） |
| `POST /v1/market/listings/{id}/reports` | `{ reason, detail }` | 204 |

修改用 `POST …/edit`，而不是 PATCH/PUT：现有 CORS 只放行 GET/POST/DELETE/OPTIONS。

**管理（只在 `ADMIN_BIND_ADDR` 回环监听上）**

`GET /v1/admin/market/queue`、`GET /v1/admin/market/reports`、`POST /v1/admin/market/listings/{id}/approve|reject|hide|restore`（带 `note`）。封禁作者复用现有 `POST /v1/admin/clients/{id}/ban`。管理页面放在现有 `/admin` 静态页下，新增 `/admin/market`。

### 6.4 交互约束

| 项 | 约束 |
|---|---|
| 基址 | 与现有 bptimer 客户端相同的 `Endpoints`；开发环境用 `RESONANCE_BPTIMER_ORIGIN` 覆盖 |
| 身份 | 写接口带 Bearer token；token 只在 Rust 层；读接口匿名 |
| 客户端版本 | 现有 `User-Agent: resonance-logs-cn/x.y.z`；低于 `MARKET_MIN_CLIENT` 时返回 `426 upgrade_required` |
| 上传编码 | 分享包 gzip 后上传，sha256 对上传字节计算，服务器复核 |
| 大小 | 分享包 gzip ≤256KiB 且解压后 ≤1MiB；音频单段 ≤2MiB、0.2–30 秒，全有或全无、不限段数，**每版本音频合计 ≤30MiB**（P1 用户定）；manifest ≤32KiB；标题 ≤40 字，简介 ≤500 字，更新说明 ≤200 字，标签 ≤8 个 × 12 字，条目 ≤2000 个 |
| 字体 | **分享码只传字体名**（P1 用户定）：上传前清空 `fonts`，导入方有同名字体就用，没有用默认；文件导出仍带字体 |
| 请求体上限 | market 路由单独设 `RequestBodyLimitLayer(2MiB)`（单段音频上限）；其他路由维持 64KiB |
| 频率（每 token） | blob 上传 300 次/天；新建发布 10 个/天；新版本 30 次/天；举报 20 次/天。不消耗 HP 上报的令牌桶（新增 `Clients::verify`） |
| 频率（每 IP） | 列表/搜索 60 次/分；分享码查询 30 次/分（防枚举） |
| 配额（每作者） | 有效发布 ≤50 个；**blob 总量 ≤100MiB**（P1 用户定） |
| 幂等 | blob PUT 天然幂等；创建发布、发布新版本必须带 `Idempotency-Key`（UUID），服务器保存 24 小时内的响应，重放返回同一结果 |
| 引用一致性 | 发布引用的 blob 必须已上传且属于本人，否则 `409 blob_missing`；未被任何版本引用的 blob 24 小时后回收 |
| 超时与重试 | 客户端连接超时 10s、请求超时 90s（上传 2MiB 音频）；GET、blob PUT 和带幂等键的 POST 指数退避重试 2 次（网络错误与 502–504） |
| 分页 | cursor 分页，`limit` ≤30；客户端"显示更多" |
| 缓存 | blob：`Cache-Control: public, max-age=31536000, immutable`，`ETag: "<sha>"`；列表与详情：`max-age=30` |
| 下线 | 被隐藏或删除的发布，详情与分享码返回 `410 gone`；已经导入的内容不受影响 |
| 隐私 | 库里不存 IP（限流只在内存）；作者对外只显示 `public_id` 或昵称，不暴露 client_id |

**错误码**

| code | HTTP | 客户端处理 |
|---|---|---|
| `unauthorized` / `client_banned` | 401 / 403 | 401 时作废本地 token，重试会注册新的；403 提示无法发布 |
| `rate_limited` | 429 | 显示等待时间 |
| `upgrade_required` | 426 | 引导更新 |
| `payload_too_large` | 413 | 提示精简内容（通常是音频过多） |
| `audio_quota_exceeded` | 413 | 提示取消勾选「附带自定义音频」或减少内容 |
| `invalid_bundle` / `unsupported_format` | 422 | 提示客户端版本问题并上报日志 |
| `sha_mismatch` / `blob_missing` | 400 / 409 | 自动重传一次 |
| `content_rejected` | 422 | 显示命中的字段（不显示具体词） |
| `quota_exceeded` | 403 | 引导到"我的分享"删除旧的 |
| `not_found` / `gone` | 404 / 410 | 分享码无效 / 已下架 |
| `not_owner` | 403 | — |

### 6.5 服务器校验（只校验信封，不理解条目）

1. 流式解压计数，超过 1MiB 立即 413（防解压炸弹）。
2. JSON 深度 ≤32；任意字符串 ≤4KiB。
3. `kind == "resonance-logs-share"`，`format` 在支持列表内。
4. `items[]`：`kind` 匹配 `^[a-z]+(\.[a-zA-Z]+)+$`，`key` ≤64 字符，`v` 为正整数，`(kind, key)` 唯一。
5. 禁止任何以 `data:` 开头的字符串；禁止键名 `secret`/`token`/`apiKey`/`password`/`packagePath`/`transformerPath`。
6. `assets[].data` 必须为空；每个 `assets[].sha256` 都在 `asset_shas` 中且已上传。音频校验 RIFF/WAVE 头和时长。
7. 文本审核：标题、简介、标签、昵称，加上包内所有 `alias`/`label`/`name`/`text` 字段，过关键词表。
8. `listings.kinds` 由服务器从 `items` 统计，不信任客户端；manifest 中每个 `(kind, key)` 必须在包内存在。

新增条目类型不需要改服务器。

### 6.6 分享码

- 8 位 Crockford Base32（不含 I/L/O/U），40 bit 随机，显示为 `RL-7K2M-9QXD`。
- 输入时忽略大小写、空格、`RL-` 前缀和连字符。生成冲突时重试。
- 分享码指向发布的最新版本。导入记录 `rev`，以便后续提示更新。

### 6.7 网站

- 公开页面：无。P1 做过的 `(timer)/s/[code]` 已在 v2 删除（D19），`(timer)/market` 从未做。
- 管理页 `admin/market`：P1 有最近发布与举报、下架/恢复（备注作者可见）、封禁作者；P2 加「待审核」标签（最早的在前，看条目清单、标签、适用专精，通过或填原因驳回）和可见性/审核状态列与筛选；v2 加截图（经管理端 `GET /v1/admin/market/blobs/{sha}` 加载，待审核的图也能看，点击看原图）和「彻底删除」（必须填原因，确认框写明不可恢复；状态筛选和标签增加「已彻底删除」，墓碑只显示编号、分享码和原因）。界面：「发布」表格可按分享码（带不带横线都行）、标题、作者或 client 搜索，点行在右侧面板看详情和操作，列表的筛选和滚动位置不丢；下架、封禁、彻底删除都在确认弹窗里填写备注或原因（彻底删除放在面板底部的「危险操作」区，原因必填）。写法同 `admin/team`。
- 显示 manifest 里作者写入的名称；条目类型用通用图标。
- 隐私页 `(timer)/privacy` 的「方案分享」段：保存什么（方案、标题、简介、标签、截图、自定义音频）、公开市场显示什么（昵称或编号、点赞、导入次数）、删除时效（作者删除、发新版本、彻底删除）。

### 6.8 运维

- SQLite 使用 WAL，放在 `DATA_DIR/market.sqlite`。每日用 `VACUUM INTO` 生成快照，不直接复制运行中的数据库文件；blob 目录随 `DATA_DIR` 一起备份。
- `/v1/health` 增加 `market: { listings, blob_bytes }`（P1；`pending` 待 P2 审核队列）。
- nginx/Caddy：`/v1/market` 的 `client_max_body_size` ≥512k（nginx 默认 1m，已满足）。
- 容量估算：每个分享包压缩后约 2–10KB；1 万个发布在 100MB 以内。带宽主要来自音频：每版本 ≤30MiB、每作者存储 ≤100MiB。
- 配置项：`MARKET=on|off`、`MARKET_DB`、`MARKET_BLOB_DIR`、`MARKET_MIN_CLIENT`、`MARKET_BLOCKLIST=config/market_blocklist.txt`，以及 §6.4 的各项上限（见 `apps/server/.env.example`）；`MARKET_PUBLIC_REVIEW` 属于 P2。

---

## 7. 版本与兼容

| 层 | 机制 |
|---|---|
| 信封 | `format` 整数。只在信封结构变化时递增；服务器拒绝不认识的 format |
| 条目 | 每个条目带 `v`。客户端按 `migrate[v]` 逐级升级；高于本机的条目标"需要更新"，不可选，其他条目照常导入 |
| 整包 | `requires.minApp` 由发布端按所含条目类型推导，用于市场列表的"需要更新"徽标 |
| 旧文件 | `resonance-logs-loadout` v2 永久可导入：先走现有 v2 解析与迁移，再 `extractAll` 成分享包 |
| 游戏数据 | 本地表里查不到的 id 显示"未知 #id"，仍可导入（表没有不代表 id 错） |

---

## 8. 安全、隐私与合规

### 8.1 包内容

- 不含：HTTP 服务密钥、本机路径、字体文件、角色名、UID、队伍信息。导出时由各条目类型的 `extract` 保证，§6.5 在服务器端兜底。
- 导入的文本只作为文本渲染（Svelte 默认转义），包内不允许任何可执行内容。

### 8.2 用户文本与举报

- 所有公开展示的文本都过关键词表；命中即拒绝，或进入待审。
- 举报原因：违规内容 / 侵权 / 无法使用 / 其他。管理端按发布聚合举报。

### 8.3 音色（P3，可选）

| 类型 | 结论 |
|---|---|
| HTTP 服务模板 | 可以做。导出时去掉 `secret`，并要求密钥只通过 `{secret}` 占位符引用；请求头或请求体里出现疑似写死的密钥时拒绝导出。**只允许已知服务商域名**（`src/lib/voice/http-provider-presets.ts`）：否则恶意模板可以把导入者填的密钥和文本发到作者的服务器 |
| 克隆声纹 `speaker.q3sp` | 默认不做：属于真人声纹，涉及被克隆者同意（深度合成相关规定） |
| 微调 GGUF 包 | 不托管（几百 MB 到几 GB），最多允许填外部链接 |

### 8.4 合规闸门（需要你确认，不是法律意见）

- 分享码阶段（P1）不公开列出，风险较低。
- 公开市场（P2）上线前要确认：信息发布服务的真实身份认证要求、审核与举报处理时限、隐私政策更新。
- 因为语音只分享文字，平台不分发 AI 合成音频，相关标识义务的负担主要在用户本地生成环节；特殊短句音频是用户自有素材，发布时要求权利声明。

---

## 9. 分期与验收

### P0 · 客户端条目化（不需要服务器）

交付：`src/lib/share/` 全部模块；发布向导（导出为文件、复制为文本）；导入向导（文件、粘贴）；试用预览（演示数据源 + 各条目类型的 `demo` + 演示语音开关；**v2 已删除**，验收 4、6、7、8 随之作废）；撤销导入（v2 已删除，D20，验收 5 作废）；配装页导入导出切换到新流程；三语文案。

验收：

1. 导出一个 DBM 条目（含语音）→ 导入到另一个配装 → 只有该条目变化，其余字段逐字节不变。
2. 含组合 buff 的整套配装导出后再导入，组合 buff 完整保留（修复现有丢失）。
3. 8 个预置和历史导出夹具：往返测试全部通过。
4. ~~预览中强制结束进程 → 重启后真实配装未变，临时配装被清理，HUD 回到抓包数据源。~~（v2 删除试用预览，作废；4、6、7、8 同）
5. ~~撤销导入后，四份方案和全局组合 buff/别名恢复到导入前。~~（D20 删除撤销，作废）
6. 不开游戏时打开预览：导入的 Boss 时间轴显示导入的别名并倒数，buff 在提醒阈值按导入颜色闪烁，伤害数字按导入分组样式弹出；目标配装原有条目仍是静态占位。
7. 预览中勾选或取消条目，HUD 在 1 秒内反映变化。
8. 打开"演示时播放语音"后，触发点用当前音色播放，同一时刻最多一条；退出预览且未导入时，新生成的短语能被语音清理回收。

### P1 · 分享码

交付：服务端 market 模块（blob、发布、分享码、仅分享码可见性、作者接口、管理隐藏）；Rust `market` 模块；「方案分享」页的分享码输入、详情、我的分享；发布向导的「生成分享码」与「发布新版本」；导入向导的分享码入口与举报；应用设置的作者凭证导出/导入；网站 `/s/{code}` 落地页与 `admin/market` 管理页。协议：[`MARKET_PROTOCOL.md`](MARKET_PROTOCOL.md)，夹具：[`market-fixtures.json`](market-fixtures.json)。

验收：

1. 断网重试不会产生重复发布（幂等键）。
2. 超限包、解压炸弹、含 `data:` 或 `secret` 的包被拒绝，错误码正确。
3. 被隐藏的发布返回 410，已经导入的内容不受影响。
4. 同一 token 同一发布每天只计一次导入。

### P2 · 公开市场

交付（按 P2 计划，用户定只做客户端）：服务端公开状态机（只审核第一次公开）、浏览接口（专精/区域/搜索/四种排序/offset 分页）、热度任务、点赞、作者昵称、`latest` 更新检查、`MARKET_PUBLIC` 闸门；管理页「待审核」；客户端「方案分享」页的「发现」「我的分享」（状态、公开/撤下、标签、专精、昵称）「已导入」（新版本提示、只预选作者改过的条目、本地改过的警告），发布向导的「同时公开到方案市场」。网站公开页（`/market`、`/s/{code}` 的改动）和客户端链接协议不做。

验收：

1. 未审核的公开申请不出现在列表，但分享码可用。
2. 作者发新版本后，导入者在"已导入"看到更新，向导只预选变化的条目。
3. 本地改过的条目标注"你改过，更新会覆盖"。

### v2 · 详情页、截图、彻底删除

交付（2026-11-25 用户定）：

- 服务端：`image/webp` 截图（只读文件头校验）、`listing_images` 及镜像 `market_listing_images`、`images` 字段（只给公开方案，改图直接生效）、只保留最新版的文件、管理端看图和彻底删除（墓碑 + 立即删文件 + 覆盖镜像文字 + 刷 WAL 与备份，`state = 'purged'`）。
- 网站：删除 `/s/{code}` 页面及其文案；管理页显示截图、彻底删除；隐私页改写。
- 客户端：详情页（截图、只读内容、语音文字清单与作者音频试听、[导入…] 走向导、举报点赞）；发现卡片不列条目数量；去掉导入撤销；截图编辑（发布与「我的分享」）；发现页默认不限专精、封面、翻页去重；删除编辑态试用预览与演示数据；`normalizeShareCode` 不再识别链接。

验收：

1. 仅分享码的方案带图被拒；公开方案的截图在发现页封面、详情页大图显示；改图立即生效；改回仅分享码后别人看不到图。
2. 详情页打开不下载音频，不往语音库写东西；作者音频能试听；[导入…] 打开向导。
3. 发新版本后旧方案包不再提供，清理任务随后删掉文件。
4. 彻底删除后分享码 `410`、`latest` 为 `purged`、文件立即消失、MariaDB 里的文字被覆盖。

### P3 · 扩展

HTTP 音色模板（§8.3）；全局类条目：小地图机制语音（`voice/subjects/minimap-cue.ts` 对应的全局配置）、挑战预设库、HUD 配色方案。注册表的 `scope: "global"` 已为此预留。

---

## 10. 测试

**共享夹具**：`docs/share-bundle-fixtures.json`，客户端和服务端测试都解析它，做法同 `team-share-fixtures.json`。内容包括合法包（单条目、整套、含特殊短句），以及非法包（解压炸弹、`data:` 字符串、`secret` 键、超长字符串、重复 `(kind, key)`、未知 format）。

**客户端（Vitest，与源码同目录）**

- 往返：对每个预置和夹具，`extractAll → apply(空)` ≡ `normalize(原)`。
- 部分导入幂等：同一选择应用两次，结果与应用一次相同。
- 隔离：只导入条目 X 时，其他字段深比较不变。
- ID 重映射：组合 buff、计数器撞 id 时引用全部被重写。
- 语音转换：§5.8 表格每一行一个用例。
- legacy：v2 文件 → 分享包 → 导入，与现有 `importLoadout` 结果一致。
- plan 状态：新增 / 不同 / 相同 / 需要更新 / 职业不符。
- 详情页（v2）：`shareVoiceLines` 从方案里列出启用的播报、不带全局小地图/提示语音；`appendCards` 翻页去重；`fitImage` 截图尺寸。

注意：`$derived` 在测试里不响应（SSR 编译），`src/lib/share/` 的核心逻辑要写成纯函数，响应式只放在组件和 `*.svelte.ts` 存储里。

**服务端（cargo test，no-DB 模式外加临时目录 SQLite）**

信封校验各条规则、大小与频率限制、幂等重放、分享码规范化与冲突重试、状态机转换、所有权检查、blob 回收、`410 gone`。

另有 `TEST_DATABASE_URL` 时运行的 MariaDB 镜像测试（`tests/market.rs` 的 `market_mirror_round_trip`，忽略项）：补齐、实时变更、保留历史。

**端到端（不需要 UI 点击）**：`npm run test:e2e:market`（`scripts/e2e/market.mjs`）编译并启动真实的 bptimer 服务端（`../bptimer-main/apps/server`，或 `BPTIMER_SERVER_DIR`；临时 `DATA_DIR`、回环随机端口、`MARKET_PUBLIC=on`），依次跑三段：

1. 窗口导出（`src/lib/share/market.e2e.test.ts`，`MARKET_E2E_PHASE=export`）：作者配装经真实导出管线（条目、依赖、自定义音频 WAV、manifest、市场区域）生成两个版本的分享包；
2. 桌面 Rust 市场客户端（`src-tauri/src/market/e2e.rs`，用内存令牌代替应用凭证）对真实服务端：公开发布并重试同一幂等键、待审时分享码可用但不上架、管理端审核通过、第二个玩家按标签搜索、点赞、查分享码、下载、记导入、作者改昵称、发布第二版、更新检查、作者编辑后不需重审；
3. 窗口导入（`MARKET_E2E_PHASE=import`）：下载结果与导出的包逐字节一致且音频 sha 正确、导入到另一配装（自定义音频改指向本地短语）、记录导入，本地改一条后第二版只预选作者改过和新增的条目并标出本地改过的条目。

`E2E_DATABASE_URL=mysql://…` 时同时开 MariaDB 镜像；`E2E_KEEP=1` 保留临时目录（分享包、下载结果、服务端日志）。没有覆盖的只剩 Svelte 界面本身和 Tauri IPC 胶水层（命令签名由 `bindings.ts` 类型检查保证）。

---

## 11. 待定决策（已按推荐填默认值）

| # | 决策 | 默认 | 影响 |
|---|---|---|---|
| D1 | 先做分享码，公开市场先审后发 | 是 | P1 / P2 的顺序 |
| D2 | 作者身份：匿名 token；P1 在应用设置里「导出/导入作者凭证」（文件只在 Rust 层读写，导入前向服务器验证），昵称留到 P2 | 已定（P1） | 公开市场前需结合 §8.4 复核 |
| D3 | 克隆声纹、微调模型不支持分享 | 是 | §8.3 |
| D4 | 文件渠道带字体（保持整套导出原有行为）；分享码只传字体名，不托管字体文件 | 已定（P1） | §5.4 `fonts`、§6.4 |
| D5 | 合并到已有配装时外观和布局默认不勾，新建配装时默认勾 | 是 | §4.3 |
| D6 | "特殊预置短句" = 短语库中导入的非 TTS 音频，全有或全无；内置提示音按 key 引用 | 已定 | §5.8 |
| D7 | HTTP 音色模板只允许已知服务商域名 | 是 | §8.3 |
| D8 | 公开市场只做客户端；网站只改 `admin/market`，`/market` 列表、`/s/{code}` 改动和客户端链接协议不做 | 已定（P2） | §4.8、§6.7 |
| D9 | 副本筛选改为作者自定义标签（≤8 × 12 字）+ 搜索，不维护副本列表，`scene_ids` 作废 | 已定（P2） | §4.4、§6.2 |
| D10 | 只审核第一次公开，通过后修改和新版本直接生效（关键词表 + 举报兜底） | 已定（P2） | §6.2 |
| D11 | 公开时不要求自定义音频的权利声明 | 已定（P2） | §8.4 |
| D12 | 服务端 `MARKET_PUBLIC` 默认关闭，确认合规后由运营者打开 | 已定（P2） | §8.4 |
| D13 | 客户端不显示、不复制、不打开 `/s/{code}` 网页链接，只用分享码（玩家不会去看网页介绍） | 已定（2026-11-25） | §4.2、§4.7 |
| D14 | 截图只给公开方案（首次公开经过审核），审核通过后改图直接生效；每个方案最多 4 张，WebP，原图 ≤1 MiB、缩略图 ≤64 KiB，计入作者额度 | 已定（v2） | §4.5、§6.3 |
| D15 | 删掉编辑态 + 演示数据的试用预览，用截图、内容清单和语音文字代替 | 已定（v2） | §4.5、§5.9 |
| D16 | 导入统一走导入向导：详情页只有 [导入…]（更新时 [导入新版本…]），不做一键导入 | 已定（v2，改定） | §4.5 |
| D20 | 导入没有撤销：快照活不过离开页面，而试用必然离开；想试用就导入为新配装 | 已定（v2） | §4.6 |
| D21 | 详情页的语音只列文字；只有作者附带的音频能试听（别人本机没生成过 TTS，试听形同虚设）；发现卡片不列各类条目数量 | 已定（v2） | §4.4、§4.5 |
| D22 | 不为几乎不发生的情况加防御机制（用户定）：不做文件删除失败的重试表、文件音频哈希校验与「音频损坏」状态、并发发版本的 `rev_conflict`；这类情况由已有约束（主键、解码失败回退）兜底 | 已定 | §5.8、协议文档 |
| D17 | 管理员「彻底删除」只保留编号、分享码、作者和原因，并及时覆盖 MariaDB 里的文字（违规内容是镜像保留历史的例外） | 已定（v2） | §6.2、§6.8 |
| D18 | 旧版本的文件只保留最新版（版本记录保留为历史） | 已定（v2） | §6.2 |
| D19 | 网站删除 `/s/{code}` 分享页，只保留管理页；导入的音频仍由用户自己清理 | 已定（v2） | §4.8、§6.7 |
| D23 | 方案带语言（`zh-CN`/`en-US`/`ja-JP` 三选一，不设「通用」）：生成分享码时都要选（不公开也选），默认当前界面语言；「我的分享」可改，发新版本不改；发现页默认全部语言。上线前的方案按最新版本清单的 `locale` 回填 | 已定（2026-12-04） | §4.4、协议文档 |
