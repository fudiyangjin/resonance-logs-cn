# 把方案分享给队友

对应页面：[监控方案](../loadouts.md)

**场景**：你花了一晚上配好了愈合的技能 CD、因子区和 Boss 播报，队里另一位愈合也想用；另一位队友只想要你的 Boss 播报。

## 你这边：分享

1. 打开 **{{ui:routes.tools.loadouts}}**，在要分享的方案右侧点分享图标（**{{ui:share.entry.share}}**）。
2. 勾选要分享的内容（默认全选；只想分享 Boss 播报时，只留 Boss DBM 相关的条目）。用到的组合 Buff、分组和计数器会自动带上，不用自己找。
3. 填写标题和简介，选择**{{ui:share.market.language.label}}**（标题、简介和自定义语音文字用的语言，默认当前界面语言），下一步。
4. 确认页列出会自动处理的内容。如果播报用了你自己 [导入的音效](../../voice/voices.md#方式四导入现成音频)，保持 「附带自定义音频」 勾选，音效会一起带上。
5. 点 **{{ui:share.market.publish.button}}**，把得到的 `RL-XXXX-XXXX` 分享码发给队友。不想上传时，也可以点 **{{ui:share.publish.exportFile}}** 得到 `.rlshare.json` 文件，或点 **{{ui:share.publish.copyText}}**。想同时公开到方案市场，勾选 **{{ui:share.market.publish.public}}** 后还能加截图，见 [方案市场](../loadouts.md#方案市场)。

## 队友那边：导入

1. 打开 **{{ui:routes.tools.market}}**，粘贴分享码点 **{{ui:share.market.lookup.button}}**，进入方案详情页，看包含的内容和语音播报，然后点 **{{ui:share.market.detail.import}}**。
2. 在导入向导里选择导入到哪里：只要 Boss 播报的队友选当前配装；要整套方案的队友选 **{{ui:share.import.targetNew}}**。勾选条目后点 **{{ui:share.import.confirm}}**。和自己已有内容相同的条目标为「{{ui:share.state.same}}」，不会重复导入。
3. 收到的是文件时，在 **{{ui:routes.tools.loadouts}}** 点 **{{ui:loadout.page.importButton}}**，选择文件或粘贴文本后点 **{{ui:share.import.read}}**，在向导里选择导入到哪里、勾选条目后点 **{{ui:share.import.confirm}}**。
4. 导入后点 **{{ui:share.done.toVoice}}**，在语音页点 **{{ui:voice.bindings.generateMissing}}**，用自己的音色生成语音。
5. 进游戏实战。导入没有撤销：导入到新配装的，不合适直接删除这个配装；合并到当前配装的，在对应页面手动改回。

## 之后更新

你调整了配置后，在 **{{ui:routes.tools.market}}** 的 **{{ui:share.market.mine.title}}** 中点 **{{ui:share.market.mine.newVersion}}**，选择要更新的内容并写一句更新说明。分享码不变，队友再输入同一个分享码就会拿到新版本；导入过的队友在 **{{ui:share.market.tabs.imported}}** 中会看到有新版本，点 **{{ui:share.market.imported.viewUpdate}}** 打开详情页，再点 **{{ui:share.market.detail.importUpdate}}**，向导只预选你改过的内容。

> [!NOTE]
> 导入整套方案到新配装时，如果你还没有配装关联同一专精，关联专精会一起导入；开启 **{{ui:loadout.autoSwitch.toggle}}** 后，切到对应专精就会自动使用这套方案。
