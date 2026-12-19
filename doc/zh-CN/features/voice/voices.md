# 音色与短句

配置好播报文案后，先生成音频，再进行播放。新安装的应用默认使用 **{{ui:voice.cloud.calm}}**，升级后保留原来的音色设置。你可以随时在 **{{ui:routes.tools.voice}} → {{ui:voice.tabs.voices}}** 中切换默认音色。本页介绍六种音频来源和 **{{ui:voice.tabs.phrases}}** 的管理方法。

| 方式 | 准备工作 | 效果 | 适合 |
| --- | --- | --- | --- |
| [本地预置音色](#方式一预置音色) | 下载本地模型 | 标准、稳定 | 希望在本机生成语音 |
| [克隆音色](#方式二克隆音色) | 一段 5～10 秒的干声 | 接近参考音频 | 想要某个角色的声音 |
| [微调音色](#方式三微调音色进阶) | 10～30 分钟语音 + 显卡训练 | 还原度最高 | 有经验的进阶用户 |
| [导入音频](#方式四导入现成音频) | 现成的音频文件 | 就是原音频 | 音效、录音、不想用 TTS |
| [HTTP 语音服务](#方式五http-语音服务) | 一个能通过 HTTP 调用的 TTS | 取决于所用的服务 | 已有喜欢的 TTS，或不想在本机跑模型 |
| [云端语音](#云端语音) | 联网即可 | API 女声、分语言预置或个人音色 | 无需下载模型 |

前三种方式需要本地语音模型。打开**{{ui:voice.tabs.advanced}} → {{ui:voice.model.title}}**，选择下载源并点击**{{ui:voice.model.install}}**。模型尚未安装时，**{{ui:voice.tabs.voices}}**页的音色列表下方也有下载入口。使用云端语音、HTTP 语音服务或导入音频时可以跳过这一步。

## 云端语音

使用云端音色无需下载模型或填写密钥。生成时会将文本上传到云端，每句最长 7 秒。想听效果，先用该音色生成一条播报，再点 **{{ui:voice.bindings.tryPlay}}**。重复试听只播放本机保存的音频。

### {{ui:voice.cloud.calm}}

支持中、日、英三语。文本会发送给第三方 AI 语音服务，**无法手动更换音色**。主服务不可用时可能切换到备用女声。选择云端预置或上传录音不会改变 API 的音色。

### {{ui:voice.cloud.preset}}

应用会按每条播报的语言请求中文、日文或英文预置音色。自动文案中的名称、秒数和层数会按所选语言生成。自定义文本保留原文，输入日文后请把 **{{ui:voice.binding.generationLanguage}}** 选为 **{{ui:voice.language.jaJP}}**。

### {{ui:voice.cloud.personal}}

每个作者凭证限一个音色。只上传你本人的录音，或已获说话人同意用于声音克隆的录音，选 5～12 秒清晰单人说话，避免音乐和其他人声。云端会从录音中提取声纹，并将其与作者凭证关联保存。你可以将这个音色设为默认，也可以只用于单条播报。替换或删除音色后，请重新补齐原个人音色的播报。凭证失效或切换身份时，应用会停用原身份的个人播报并保留文件。切回原身份后，刷新音色即可恢复仍与原音色版本匹配的播报。导入的录音仍可用。导出的作者凭证允许在其他设备迁移、使用、替换及删除个人音色，请妥善保管。

### 批量生成

点击单行生成可优先处理。**{{ui:voice.tabs.overview}}** 中的 **{{ui:voice.bindings.generateMissing}}** 会逐条生成缺失音频，切换页面不影响进度。暂停批量时会完成当前句，仍可点单条生成。取消保留成功项。断网或服务连续繁忙时先暂停，恢复后点击继续。重启后需再次点补齐，应用不会自动提交上次的待办。

## 换了音色之后

每条音频都会标明生成它的音色，例如「克隆 · 蒂娜」：**{{ui:voice.tabs.overview}}** 页的 **{{ui:voice.bindings.column.voice}}** 列、短句库的每一行，以及功能页里每条播报的生成按钮旁都能看到。

切换默认音色后，已有的音频不会自动重新生成，照常播放。和现在应使用的音色不同的播报会标为 **{{ui:voice.overview.filter.mismatched}}**，到 **{{ui:voice.tabs.overview}}** 页点 **用当前音色重新生成** 即可一次更新。

## 方式一：预置音色

如需在本机生成，在 **{{ui:voice.tabs.voices}}** 中选中 **{{ui:voice.voices.preset.title}}**，然后到 **{{ui:voice.tabs.overview}}** 点 **{{ui:voice.bindings.generateMissing}}**，或在 **{{ui:voice.tabs.phrases}}** 勾选短句后点 **用 … 生成**。

- 把本地预置设为默认音色后，每条播报按自己的语言选择声线。一次批量生成可以同时包含中文、日文和英文。短句库中的短句按各自保存的语言生成。
- 在 **{{ui:voice.tabs.overview}}** 设置 **{{ui:voice.overview.defaultLanguage}}**。单条指定了语言后，切换界面语言不会影响这一条。
- 用 **{{ui:voice.binding.generationSource}}** 单独固定本地预置声线后，该声线优先。要让声线自动匹配播报语言，选回「跟随默认」。

## 方式二：克隆音色

只需一段参考音频，无需训练。

1. 在 **{{ui:voice.tabs.voices}}** 中点 **{{ui:voice.voices.addClone}}**，填写 **{{ui:voice.voices.clone.name}}**，点 **{{ui:voice.voices.clone.pickReference}}**。可以勾选 **{{ui:voice.voices.clone.keepReference}}**。
2. 点 **{{ui:voice.voices.clone.add}}**。新音色会成为默认音色，并显示 **{{ui:voice.voices.badge.notGenerated}}**：音色特征在第一次用它生成语音时提取。
3. 到 **{{ui:voice.tabs.overview}}** 点 **{{ui:voice.bindings.generateMissing}}** 或 **用当前音色重新生成**，也可以在短句库勾选短句后生成。生成完成后，这个克隆音色就保存下来了。

> [!TIP]
> 参考音频选 **5～10 秒的角色干声**：只有一个人说话，清晰，没有背景音乐和混响。参考音频越干净，克隆出来越像。

保存的克隆音色会一直留在 **{{ui:voice.voices.title}}** 列表中，随时可以切换回来。还没用它生成过的克隆音色只保留到应用关闭，重启后需要重新添加。删除克隆音色后，用它生成的音频仍能播放，但会显示 **{{ui:voice.phrases.status.stale}}**。

## 方式三：微调音色（进阶）

克隆只依赖几秒参考音频，相似度和稳定性有限。想要更高的还原度，可以用目标角色的语音数据**微调**一个专属模型，导出后在应用中引用。

大致流程：

1. **获取素材**：B 站视频可以用 [bilibilidownloadtool](https://github.com/NANblogink/bilibilidownloadtool) 下载。
2. **提取音频**：用 FFmpeg 转成无损 PCM WAV，保留原始采样率，不要先压成 MP3。
3. **分离人声**：用 [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui) 去掉背景音，导出 `Vocals` 干声，并完整试听检查。
4. **制作数据集**：按静音切分，重采样到 24kHz，用 ASR 转写后人工校对文本。
5. **训练**：生成音频离散码和 speaker embedding，微调 Qwen3-TTS 0.6B CustomVoice。推荐在 Docker 中运行，预构建镜像为 `ghcr.io/mozi1924/qwen3-tts-easyfinetuning`。
6. **导出**：导出 GGUF 部署目录，在 **{{ui:voice.tabs.voices}}** 中点 **{{ui:voice.voices.addFineTuned}}**。之后在 **{{ui:voice.voices.title}}** 列表中选中它。

数据与环境要求：

- 只使用你自己拥有或已获授权的声音数据，一个数据集只包含一个说话人。
- 建议准备 **10～30 分钟**干净的有效语音。数据少也能训练，但相似度和稳定性会差一些。
- 训练建议使用显存 ≥ 16GB 的 NVIDIA 显卡；Windows 下推荐 WSL2 + Docker Desktop。

微调效果示例（日语音色）：

- 蒂娜 CD 结束提醒：<audio controls src="../../../shared/audio/voice/ja_01_tina_cd.wav"></audio>
- N20 治疗提醒：<audio controls src="../../../shared/audio/voice/ja_02_n20_healbot.wav"></audio>

部署目录移动或文件变化后，微调音色会显示 **{{ui:voice.model.finetuned.missing}}** 或 **{{ui:voice.model.finetuned.modified}}**。用 **{{ui:voice.model.finetuned.relink}}** 指向新位置，并用 **{{ui:voice.model.finetuned.verify}}** 确认完整。**{{ui:voice.model.finetuned.remove}}** 只移除引用，不会删除外部文件。

## 方式四：导入现成音频

不想用 TTS，或者想用一段音效时，可以直接导入音频文件：

1. 在 **{{ui:voice.tabs.phrases}}** 中填写 **{{ui:voice.phrases.namePlaceholder}}**，点击 **{{ui:voice.phrases.import.newButton}}**。
2. 选择 wav / mp3 / flac / ogg / m4a 文件，大小不超过 50 MiB，时长 0.2～30 秒。
3. 已有的短句也可以点这一行的 **{{ui:voice.phrases.import.rowButton}}**，用文件替换当前语音。

导入的音频会统一转为单声道 24kHz，状态显示为 **{{ui:voice.phrases.status.imported}}**，不参与语音生成。在功能页中选择 **{{ui:voice.binding.source.phrase}}** 就能使用它。

> [!NOTE]
> 导入短句的 ID 由音频内容决定。同一段音频在另一台电脑上导入后 ID 相同，所以分享方案时，对方导入同一个文件就能自动对上。

## 方式五：HTTP 语音服务

已经有喜欢的 TTS（本地部署的 TTS 服务、OpenAI 兼容接口、Google Cloud TTS 等），或者不想在本机跑模型时，可以通过 HTTP 调用它来生成音频。音频在生成时请求一次并保存到本地，**播报时不联网**，也不需要安装语音模型。

![HTTP 语音服务设置示例](../../../shared/img/voice/v0.4/http.zh-CN.png)

1. 在 **{{ui:voice.tabs.voices}}** 中点 **{{ui:voice.voices.addHttp}}**，选择一个预设，点击 **{{ui:voice.http.add}}**：
   - **{{ui:voice.http.preset.openaiCompatible}}**：POST `/v1/audio/speech`，很多本地 TTS 服务也兼容这个接口；
   - **{{ui:voice.http.preset.googleCloud}}**：填入 API Key，从返回 JSON 的 `audioContent` 中取音频；
   - **{{ui:voice.http.preset.customGet}}**：给自己写的本地转发服务用，一个 GET 请求直接返回音频文件。任何只有命令行或 SDK 的 TTS，都可以包一层这样的转发服务接入。
2. 按服务的文档修改 URL、请求头和请求体。可以使用这些占位符：

   | 占位符 | 替换为 |
   | --- | --- |
   | `{text}` | 短句文本 |
   | `{lang}` / `{voice}` | 按短句语言（中文 / 英文 / 日文）分别填写的语言代码和音色 |
   | `{secret}` | 密钥 |

   占位符会按所在位置自动转义（URL 编码、JSON 字符串、XML 实体），模板里直接写 `"input": "{text}"` 即可。
3. 点击 **{{ui:voice.http.form.testButton}}** 试听一句，确认没问题后点 **{{ui:voice.http.form.save}}**。
4. 保存后，服务会出现在 **{{ui:voice.voices.title}}** 列表中，选中它就成为默认音色。之后的生成方式与其他来源相同，**{{ui:voice.bindings.generateMissing}}** 也会使用它。可以添加多个服务，随时切换。

   **{{ui:voice.binding.source.auto}}** 和 **{{ui:voice.binding.source.custom}}** 都能单独选择 **{{ui:voice.binding.generationSource}}** 和 **{{ui:voice.binding.generationLanguage}}**。应用会按这条播报的语言取出 `{lang}` 和 `{voice}`，只替换请求中实际使用的占位符。

> [!NOTE]
> - 服务返回的音频需要是 wav / mp3 / flac / ogg（vorbis）/ m4a。**不支持 Opus 和没有文件头的原始 PCM**，请在服务端选择 wav 或 mp3。
> - 远端地址必须使用 https；明文 http 只允许本机（`127.0.0.1`、`localhost`）和局域网 IP。
> - 使用远端服务时，短句文本会发送给该服务。
> - 密钥以明文保存在本机的语音目录中，不会随方案分享出去。更换密钥不会让已生成的音频过期；修改了 URL、请求体或音色后，用这个服务生成的音频会显示 **{{ui:voice.phrases.status.stale}}**。
> - 鉴权失败（如 401）或服务连不上时，批量生成会立即停止；已经生成成功的音频会保留。

## 管理短句库

**{{ui:voice.tabs.phrases}}** 中每条短句都有一个状态：

| 状态 | 含义 |
| --- | --- |
| **{{ui:voice.phrases.status.ready}}** | 可以直接播放 |
| **{{ui:voice.phrases.status.stale}}** | 文本改过，或生成它的音色本身变了（克隆音色被删除、微调音色被替换、HTTP 服务配置改过），旧音频已过期 |
| **{{ui:voice.phrases.status.pending}}** | 还没有音频 |
| **{{ui:voice.phrases.status.imported}}** | 来自导入的文件 |

列表默认显示全部短句；取消勾选 **显示播报自动生成的短句** 可以只看你手动新增的短句和导入的音频，也可以按文本或名称搜索。每行都会显示语言和生成它的音色；**{{ui:voice.phrases.generateOne}}**、**{{ui:voice.phrases.regenerateOne}}** 都使用默认音色，导入音频、编辑、删除在行末的「⋯」菜单里。

你也可以手动 **{{ui:voice.phrases.add}}**，写好常用的句子，在多个功能页中通过短语库引用复用。

自动生成的短语按**文案内容**区分：同一条播报在不同方案里写了不同文案，会各自保留一份音频；文案相同则共用一份。修改文案后，在新文案的音频生成之前，这条播报会继续播放之前的音频。

删除播报、取消监控对象或修改文案后，旧文案的自动短语会变成未引用短语。它们不会被自动删除：清理之前重新配置同样文案的播报，会直接复用已生成的音频。点击 **清理未引用短语** 可以一键删除它们，确认框会列出将要删除的短语。清理会检查所有监控方案（不只是当前方案），以下短语不会被清理：

- 任一方案中仍在使用的，包括暂时关闭的事件；
- 在功能页中通过 **{{ui:voice.binding.source.phrase}}** 选用的；
- 新文案还没有音频时，正在代替它播放的旧短语；
- 带有导入音频的，需要在列表中逐条手动删除；
- 你手动创建的短句，以及应用自带的提示音。

## 例

- [用自己的音效提醒 Boss 大招](./examples/custom-sfx.md)
- [下载模型、克隆音色与导入音频短句](./examples/clone-import.md)
- [用 Fish Audio 在线音色生成播报](./examples/http-fish-audio.md)
