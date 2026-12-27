# 下载模型、克隆音色与导入音频短句

对应页面：[音色与短句](../voices.md)

新安装的应用默认使用 **{{ui:voice.cloud.calm}}**，联网即可生成，无需下载模型。本例的前两步适用于在本机使用预置或克隆音色生成播报，只有本地生成需要下载模型。若只想导入现成的音效或录音作为固定短句，请直接跳到第 3 步。

## 第 1 步：下载并安装语音模型

打开 **{{ui:routes.tools.voice}} → {{ui:voice.tabs.advanced}} → {{ui:voice.model.title}}**，选择下载源，在默认的 0.6B 旁点 **{{ui:voice.model.install}}**。如需使用 1.7B，安装该规格后点 **{{ui:voice.model.use}}**。也可以点对应规格的 **{{ui:voice.model.import.action}}**，同时选择该规格的主模型 GGUF 和 `qwen3-tts-tokenizer-f16.gguf`。

![在「高级 → 语音模型」选择下载源，点击「下载安装」。](../../../../shared/img/voice/v0.4/model.zh-CN.png)

下载完成后，同一处会显示模型版本号和**{{ui:voice.model.installed}}**。点击**{{ui:voice.model.verifyIntegrity}}**可以检查本地文件。

![安装完成后，「高级」显示模型版本、安装状态和「验证完整性」按钮。](../../../../shared/img/voice/v0.4/model-ready.zh-CN.png)

## 第 2 步：新建或选择音色生成播报（预置或克隆）

在 **{{ui:routes.tools.voice}} → {{ui:voice.tabs.voices}}** 的 **{{ui:voice.voices.title}}** 列表中：
- 要使用本地预置音色，请选中 **{{ui:voice.voices.preset.title}}**。默认情况下，应用按每条播报或短句的语言自动选择对应的音色。
- **新建克隆自己的音色**：点 **{{ui:voice.voices.addClone}}**，填写 **{{ui:voice.voices.clone.name}}**，点击 **{{ui:voice.voices.clone.pickReference}}** 选取一段 5～10 秒干净清晰的角色干声（WAV 格式，可按需勾选 **{{ui:voice.voices.clone.keepReference}}**），再点 **{{ui:voice.voices.clone.add}}**。新音色会成为默认音色；
- 选好音色后，到 **{{ui:voice.tabs.overview}}** 点击 **{{ui:voice.bindings.generateMissing}}**，或在 **{{ui:voice.tabs.phrases}}** 勾选短句后生成。克隆音色在第一次生成时提取并保存。

![打开克隆音色表单，给音色起名并选择参考录音。](../../../../shared/img/voice/v0.4/clone.zh-CN.png)

## 第 3 步：直接导入任意音频作为短句

如果不想使用 TTS 语音合成，或者想直接播放现成的音效、提示音与外部录音：
1. 在 **{{ui:voice.tabs.phrases}}** 填写 **{{ui:voice.phrases.namePlaceholder}}**。导入录音时，播报文本可以留空。
2. 点击 **{{ui:voice.phrases.import.newButton}}**，选择音频文件（支持 wav / mp3 / flac / ogg / m4a，时长 0.2～30 秒）；
3. 导入后状态显示为 **{{ui:voice.phrases.status.imported}}**，导入音频无需模型支持，可直接在各监控功能页中通过 **{{ui:voice.binding.source.phrase}}** 选用。

![为录音起名，文本可以留空](../../../../shared/img/voice/v0.4/name.zh-CN.png)

![如何导入任意音频作为短句](../../../../shared/img/voice/v0.4/imported.zh-CN.png)
