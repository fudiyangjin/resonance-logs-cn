# Qwen3-TTS 本地推理回归

[查看 CPU 与 Vulkan 的回归结果、性能数据及复测条件](VALIDATION.md)

在仓库根目录运行。常规 sidecar 构建和发布只执行无模型 CTest。独立回归命令会构建原生测试、比对中间结果，并实际合成语音。它不会覆盖 Tauri 发布目录中的可执行文件。已有参考数据时只需 Node、原生构建环境和 GGUF。

## 选择模型和后端

每次命令只测试一种模型和一个后端。`--model-size` 默认为 `0.6B`，与下文的 Python 导出器一致。两个模型可以共用同一个 GGUF 目录，官方参考数据必须分开存放。

| 模型                                                   | 主模型文件                 | 说话人向量维度 | 官方参考目录            |
| ------------------------------------------------------ | -------------------------- | -------------- | ----------------------- |
| [0.6B 清单](../../docs/voice-model-manifest.json)      | `qwen3-tts-0.6b-q8_0.gguf` | 1024           | `.cache/reference`      |
| [1.7B 清单](../../docs/voice-model-1.7b-manifest.json) | `qwen3-tts-1.7b-q8_0.gguf` | 2048           | `.cache/reference-1.7b` |

每个 GGUF 目录都需要同一份 `qwen3-tts-tokenizer-f16.gguf`。清单中 `url` 是权重来源，`name` 是本地文件名。手动准备 1.7B 时，按表中名称保存上游的 `Qwen3-TTS-12Hz-1.7B-Base-Q8_0.gguf`。下面假设两个模型都放在 `models`，也可以分别指定 `--model-dir`。

```powershell
$native = "src-tauri/native/qwen3-tts"
npm run voice:regression -- --model-size 0.6B --model-dir "$native/models" --ref-dir "$native/.cache/reference" --backend cpu
npm run voice:regression -- --model-size 0.6B --model-dir "$native/models" --ref-dir "$native/.cache/reference" --backend vulkan
npm run voice:regression -- --model-size 1.7B --model-dir "$native/models" --ref-dir "$native/.cache/reference-1.7b" --backend cpu
npm run voice:regression -- --model-size 1.7B --model-dir "$native/models" --ref-dir "$native/.cache/reference-1.7b" --backend vulkan
```

- [回归程序](regression.mjs) 校验两个 GGUF 的 SHA-256、官方模型名称、快照版本、权重摘要和参考文件。缺文件、数据不匹配、后端不可用或数值超差都会使进程以非零状态退出。
- Vulkan 构建需要 Vulkan SDK，运行时需要可用的 Vulkan 设备。
- 加 `--vulkan-paths` 可额外依次检查全关、仅整帧 Predictor、仅 Talker 工作区、两者全开。四个组合都要实际运行，缺少所需能力时该专项测试会失败。常规回归接受按能力选择的路径。采样测试、Transformer 和两次单批 Sidecar 的物理设备标识与矩阵路径必须一致。缺少可靠标识的设备可以生成语音，但无法通过这项跨进程核对。
- Vulkan 回归额外运行 `test_vk_tts_sample`。它在设备上验证并列、极端分数、非有限值和固定随机网格。两款模型还会在官方前缀上逐头比较采样前分数，再用自由生成的前缀在逐头图上重放。查看 `predictor_path` 可以确认模型实际运行的路径。
- 复用与当前源码匹配的程序时加 `--bin-dir src-tauri/target/native/q3-cpu-release` 或对应的 Vulkan 目录。可以用 `scripts/build-voice-sidecar.ps1 -Variant Cpu -Regression` 预先构建。两档模型共用同一后端的测试程序。

Predictor 采样默认值由 [sampling_defaults.h](../../src-tauri/native/qwen3-tts/src/sampling_defaults.h) 统一定义。默认温度为 0.9，Top-K 为 50。设备通过验证后，匹配默认参数的自由采样可以使用 Vulkan 整帧路径。自定义参数使用逐头路径，后续默认请求仍可恢复整帧路径。强制前缀重放不推进随机数状态。更改声明后请重建原生程序和测试程序，着色器及验证摘要会同步更新。测试中固定的默认值和基准脚本的显式输入用于独立对照。

## Vulkan 性能复测

在仓库根目录执行。下例复用正式 Release 程序，首批新建音色，后面 10 批从同一进程读取 Q3SP。换用 1.7B 时传入对应的主模型目录，并加 `-ModelSize 1.7B`。

```powershell
$native = "src-tauri/native/qwen3-tts"
$bench = @{ ModelDir = "$native/models"; Variant = "Vulkan"; Session = $true; BuildDir = "src-tauri/target/native" }
npm run voice:build:vulkan
./scripts/bench-voice-sidecar.ps1 @bench -Runs 11 -Texts "准备集合。"
./scripts/bench-voice-sidecar.ps1 @bench -Runs 2 -Texts (@("准备集合。", "注意躲避！") * 10)
```

### 固定同一份 Q3SP

比较不同构建时，先用单批命令保存一份音色，再给各个构建传入相同的 `-ExistingQ3sp`。已有匹配的 Q3SP 可直接指定路径。这个参数与 `-ReferenceWav` 互斥，所有批次均以只读方式使用指定音色，不会重新提取或覆盖文件。不同主模型的权重摘要和音色向量可能不同，0.6B 与 1.7B 需要分别准备音色。

```powershell
$native = "src-tauri/native/qwen3-tts"
$args06 = @{ ModelDir = "$native/models"; Variant = "Vulkan"; BuildDir = "src-tauri/target/native" }
$out = Join-Path "$native/.cache/bench" ([guid]::NewGuid().ToString("N"))
./scripts/bench-voice-sidecar.ps1 @args06 -OutputDir $out
$q3sp = (Get-ChildItem -Path "$out/*/vulkan_1_profile_new.q3sp").FullName
./scripts/bench-voice-sidecar.ps1 @args06 -Session -ExistingQ3sp $q3sp -Runs 11 -Temperature 0.9 -Seed 42
```

### 读取会话结果

默认输出目录为原生工程下的 `.cache/bench/<时间戳>`。`session-vulkan.json.results.json` 数组中每个对象对应一批，`session-vulkan.json.stderr.log` 保存原始计时日志。以 `BENCH_ATTEMPT id=批次号-条目序号` 对照各次尝试。批次号从 1 开始，条目序号从 0 开始。首批单列，确认后续批次的 `pid` 和 `device` 一致，再对其中 `eligibleForComparison` 为真的批次取中位数。含失败、重试或缺少计时的批次单独报告。

| 字段                                  | 统计范围                                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `firstWavMs`、`wallMs`                | 首批从启动进程起计，包含握手。后续从发送作业起计。分别截至第一条成功 WAV 的事件和整批结果。全部失败时 `firstWavMs` 为 `null` |
| `completed`、`failed`、`retries`      | 成功条目数、失败条目数、首次尝试之外的次数。某条尝试三次仍超限，计一次失败和两次重试                                         |
| `frames`、`successfulFrames`          | 前者累计所有尝试生成的帧，后者只计成功 WAV 的帧数，按每秒 12.5 帧换算                                                        |
| `inferenceMsPerFrame`                 | 全部尝试的 `generateMs` 加 `vocoderMs`，除以 `successfulFrames`。没有成功帧或缺少计时、帧数时为 `null`                       |
| `eligibleForComparison`               | 有成功帧、无失败、无重试，且计时完整、尝试总帧数与成功帧数相同，才可用于主对比                                               |
| `audioSec`、`inferenceRtf`、`wallRtf` | 仅累计成功音频的时长。两种实时率分别用推理耗时和整批耗时除以成功音频时长，统一时间单位，无成功音频时为 `null`                |

例如首次尝试生成 4 帧后超限，跳过解码，重试成功输出 3 帧。若两次生成加一次解码共耗时 210 毫秒，则 `frames` 为 7，`successfulFrames` 为 3，每个成功帧耗时 70 毫秒。这一批单独报告。

测试程序在启动前准备预期的权重摘要，Sidecar 首批仍会自行做完整校验。应用的点击、命令调度、目录提交与刷新另计。计时构建优先使用 `Total generate` 的小数毫秒。旧版 Release 只有解码成功后才提供完整摘要。存在失败条目时，脚本保存结果后以非零状态退出。

日志解析可单独测试，无需模型、GPU 或原生构建。

```powershell
node --test scripts/voice/test-session-timing.mjs scripts/voice/test-assess-vulkan.mjs
```

去掉 `-Session` 和 `-BuildDir` 可重建计时版本，每批新开进程。`GenerateMsPerFrame` 用语音码生成耗时除以所有尝试的 `Frames`，`InferenceMsPerFrame` 用生成和解码总耗时除以 `SuccessfulFrames`。`InferenceRtf` 与会话模式口径相同。多轮汇总中，`CompleteRuns` 统计无失败的批次，`ComparisonRuns` 只计 `EligibleForComparison` 为真的批次，各项中位数仅使用后者。加 `-PipelineTiming` 可查看诊断信息，会话模式下输出到标准错误。

### 单独对照与回退

下面各环境变量只需为本次测试设置。关闭后重新启动 Sidecar，切勿清除用户的系统驱动缓存。

| 变量                           | 作用                                                       |
| ------------------------------ | ---------------------------------------------------------- |
| `GGML_VK_PIPELINE_CACHE_DIR`   | 隔离应用缓存，需指定绝对路径                               |
| `GGML_VK_PIPELINE_CACHE=0`     | 禁用应用管线缓存。驱动自身仍可能命中                       |
| `GGML_VK_PIPELINE_TIMING=1`    | 打印实际矩阵路径、创建耗时与有效缓存反馈                   |
| `GGML_VK_PREFER_KHR=0`         | 允许原来的 NV CoopMat2 选择逻辑                            |
| `QWEN3_TTS_PRECOMPILE=0`       | 完全按需编译，关闭加载时并行准备                           |
| `QWEN3_TTS_F32_DECONV=0`       | 让解码器沿用原始 F16 转置卷积权重                          |
| `QWEN3_TTS_MMAP_TEXT=0`        | 让主模型沿用完整加载文本词表的方式                         |
| `QWEN3_TTS_VK_FAST=0`          | 同时关闭整帧 Predictor 和 Talker 工作区复用                |
| `QWEN3_TTS_VK_FAST=1`          | 在 Vulkan 设备上显式试验快速路径。回归时要求实际运行整帧图 |
| `QWEN3_TTS_GPU_SAMPLING=0`     | 单独关闭 GPU 采样，保留 Talker 优化                        |
| `QWEN3_TTS_TALKER_WORKSPACE=0` | 单独关闭 Talker 工作区复用，保留 Predictor 优化            |
| `QWEN3_TTS_VALIDATION_CACHE=0` | 不读写自测和性能记录，每次初始化重新验证                   |
| `QWEN3_TTS_BENCH_TIMING=1`     | 按尝试输出轻量计时，基准脚本会自动设置                     |
| `QWEN3_TTS_TRACE_SUBMITS=1`    | 记录 GGML 图内计算提交批次，未计入图外传输                 |
| `QWEN3_TTS_TRACE_CODES=1`      | 配合轻量计时向标准错误输出每帧的 16 个码，仅用于定位差异   |

### 自动选择与自测

`--probe` 只枚举设备。首次生成时，Sidecar 先采用 GGML 对设备和驱动的兼容性判断。在 Windows 上两种协作矩阵都可用，且 KHR 的同一形状支持 F16、F32 两种累加精度时，优先选择 KHR。管线准备按实际布局并行执行，至多占用四个工作线程。矩阵路径在进程内保持不变。权重校验完成后，用当前设备上的小图检查矩阵、采样和对齐查表。通过的项目立即用于本次请求。自测不生成额外语句，也不消耗请求的随机数。

采样算子需要 128 线程、10,832 字节共享内存、三个存储缓冲区和八字节推送常量。完整图还要满足查表等算子的 512 线程限制和逐节点检查。整帧采样要求温度 0.9、top-k 50。其他采样参数沿用逐头实现。Talker 独立判断。新设备可用哪些优化以实际测试为准。

验证记录位于应用管线缓存目录内的独立 `check-*.bin` 文件中，按设备、驱动、后端构建、着色器和自测实现隔离。图验证另含模型指纹、布局和采样条件。损坏或缺失则重测，写失败不阻止生成。强制指定快速路径、采样、工作区或矩阵偏好会绕开自动记录并重新检查能力和数值。恢复默认时移除相应环境变量并重启 Sidecar。

- 数值错误须重复出现才会写入失败记录。采样失败退回逐头实现，工作区失败退回调度器。已固定的矩阵布局验证失败会终止本次请求，下个进程避开已确认失败的布局。
- 不支持的整图按模型记录。临时分配失败仅影响本进程。已同步的异常采样会在随机状态提交前退回逐头重算一次。提交失败会终止会话，避免重放作业。
- 会话报告中的 `vulkan`（单批为 `Vulkan`）包含设备、图标识、布局、自测及跳过原因。`sampling` 和 `talker` 是许可，实际使用情况看 `predictorPath`、`talkerPath` 与回退字段。首批的 `validationUs` 包含自测触发的按需编译。逐帧跟踪会产生可还原语音的信息，性能验收时请关闭，也不要公开跟踪日志。

### 复核单项性能

先用 `-Session -ExistingQ3sp` 生成本机基准任务，再将该任务文件传给采集程序。仅使用自己生成的任务，采集程序会运行文件中指定的 Sidecar。两份模型需要同时驻留，显存不足时不要并行采集。采集期间移除上表的强制开关。

```powershell
# 在包含 session-vulkan.json 的目录中选择任务文件，将路径赋给 $job
$job = "src-tauri/native/qwen3-tts/.cache/bench/本次时间戳/session-vulkan.json"
node scripts/voice/assess-vulkan.mjs sample --collect $job
node scripts/voice/assess-vulkan.mjs talker --collect $job
# 将采集程序打印的 Benchmark output 目录赋给 $rounds，即可离线核对
$rounds = "本次采样对照输出目录"
node scripts/voice/assess-vulkan.mjs sample --round "$rounds/round-1.json" --round "$rounds/round-2.json" --round "$rounds/round-3.json"
```

每轮分别预热后交替测量启用和关闭该项的表现。只比较相同硬件、图、音色、输入、帧数和实际路径组合下的完整无重试批次。三轮各有至少十对且每轮启用后中位数都慢超过 5%，工具才会输出 `off` 和 `reset` 命令。执行输出的命令可在下次启动时应用或清除单项性能偏好。实时采集命令末尾可加 `--apply`，满足上述条件时自动写入该项停用记录。离线报告只读，性能记录不会改写正确性结论。普通生成不会为测速重复合成。

排查单头开销时运行 `./scripts/build-voice-sidecar.ps1 -Variant Vulkan -Regression -Timing`，再用上面的 `-BuildDir` 指向同一构建根目录。分别测量关闭快速路径和启用快速路径的双句。诊断构建把首头预填充与后续 14 步分开统计，整帧图只在帧边界计时。需要恢复常规 Release 时运行 `npm run voice:build:vulkan`。

要测试旧式单批入口，直接使用 `--job`，或使用未声明会话能力的兼容协议 v4 程序。已向常驻进程发送的作业即使失联也不自动重发。

## 验证应用内响度与提交

在仓库根目录运行 `cargo test --manifest-path src-tauri/Cargo.toml --lib voice::`，覆盖本地暂存、远端响应夹具、短提示、峰值保护和失败处理。真实样本测试单独执行。在 `src-tauri/native/qwen3-tts/.cache/samples` 中准备 12 条 Sidecar 原始 WAV，或用 `QWEN3_TTS_SAMPLE_DIR` 指定绝对目录。文件名按模型（`0.6`、`1.7`）、语种编号（`zh-CN-1`、`en-US-2`、`ja-JP-3`）和种子（`42`、`123`）组合，如 `0.6-zh-CN-1-42.wav`。测试仅改写临时副本。

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --lib voice::loudness::tests::real_generated_samples -- --ignored --nocapture
```

混音回归使用 `QWEN3_TTS_MIX_SAMPLE_DIR` 指定的 20 条原始 WAV，按模型、句子编号和种子命名，如 `0.6-4-123.wav`。模型和种子同上。编号 1 到 5 依次为普通中文、英文、日文、倒计时「三，二，一，跳！」和长句。测试先对比入库时的响度和滑杆 100% 时的单轨输出，再将第 1 条相对第 4 条错开多个时间间隔。每个重叠样本都要验证数字轨优先、普通轨无额外放大且混音未越界。

滑杆 70% 对应单位增益，90% 和 100% 的增益上限分别为 1.5 和 1.75。设备重采样后先检测原始数字轨活动，再施加增益。每轨与最终混音均检查采样点之间的峰值。文件的 −18 LUFS 目标和 −1.5 dBTP 上限仍在生成阶段验证。

混音验收使用固定的 20 份原始录音。测试按模型、种子、句号顺序对文件名和内容计算 SHA-256，匹配 [mix_regression.rs](../../src-tauri/src/voice/mix_regression.rs) 中的语料摘要。换语料时应在旧版上重新测量单播响度，独立核对摘要和基线。每档设备采样率（24、44.1、48 kHz）检查 20 次独播与 151 组重叠的完整浮点输出，包含滤波器尾部。真峰值超限和混音时额外压低数字轨的次数都必须为零，20 段单播相对旧版满音量的平均响度损失不得超过 0.2 LU。游戏内置短数字另由常规 Rust 测试覆盖。

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --lib voice::loudness::tests::real_announcement_overlap -- --ignored --nocapture
```

原生回归和基准脚本读取 Sidecar 原始 WAV。应用在 Rust 层对每条新录音做一次响度校正。应用调试日志中的 `first_wav_ms` 和 `batch_ms` 分别表示首个原始 WAV 和 Sidecar 整批结束的时间。单列的 `loudness_ms` 包含读取、校正、暂存与校验。自本地生成开始到目录提交完成的总耗时见 `committed_ms`。

## 首次导出官方参考

仅导出时需要 Python。用 Python 3.11 至 3.13 创建独立环境并安装[官方 Python 包](https://pypi.org/project/qwen-tts/0.1.1/)。只需下载待测模型的官方快照。已有快照可跳过对应的下载命令。

```powershell
$cache = "src-tauri/native/qwen3-tts/.cache"
python -m venv "$cache/venv"
$python = "$cache/venv/Scripts/python.exe"
$hf = "$cache/venv/Scripts/hf.exe"
$wav = "src-tauri/voice-presets/zh-CN.wav"
& $python -m pip install torch==2.10.0 torchaudio==2.10.0 qwen-tts==0.1.1 transformers==4.57.3
```

[0.6B Base 官方快照](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base/tree/5d83992436eae1d760afd27aff78a71d676296fc)

```powershell
& $hf download Qwen/Qwen3-TTS-12Hz-0.6B-Base --revision 5d83992436eae1d760afd27aff78a71d676296fc --local-dir "$cache/official"
& $python scripts/voice/export_reference.py --model-size 0.6B --model "$cache/official" --reference $wav --out "$cache/reference"
```

[1.7B Base 官方快照](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base/tree/fd4b254389122332181a7c3db7f27e918eec64e3)

```powershell
& $hf download Qwen/Qwen3-TTS-12Hz-1.7B-Base --revision fd4b254389122332181a7c3db7f27e918eec64e3 --local-dir "$cache/official-1.7b"
& $python scripts/voice/export_reference.py --model-size 1.7B --model "$cache/official-1.7b" --reference $wav --out "$cache/reference-1.7b"
```

[导出器](export_reference.py) 离线读取本地模型，使用 CPU、float32 和 eager attention。预置 WAV 会先统一为 24 kHz 单声道 PCM16，之后两端都读取这份音频。输出目录必须为空或尚未创建。`manifest.json` 记录官方权重摘要、依赖版本、文本、每个文件的维度、类型、SHA-256 和分阶段容差。参考数据包含原声与说话人向量，请保留在本地缓存。

## 怎样判断结果

1. 比较中文、英文、日文、混排和 Unicode 规范化输入的完整 token 序列，包括对话前后缀。
2. 单独比较 speaker embedding。其余模型测试使用官方向量，避免该阶段的误差向后传播。
3. [官方实现](https://github.com/QwenLM/Qwen3-TTS/blob/main/qwen_tts/core/models/modeling_qwen3_tts.py) 使用 x-vector-only 和流式文本提示。导出时挂钩官方 forward，关闭两个采样器，记录 prefill、trailing、pad、末行隐藏状态、两次 Talker 原始 logits、首帧 16 个码及 15 组 Predictor 原始 logits。原生 Predictor 每一步都使用相同的官方前缀，避免一次近似平局影响其余 14 组比较。随后改变隐藏状态和 16 个码，恢复原输入再比对一次，检查帧间缓存隔离。
4. 1.7B 还要单独比较 Talker 到 Predictor 的带偏置投影。用官方输入分别执行两行预填充和 14 次单行预测，检查 16 行输出从 2048 维映射到 1024 维后的误差。0.6B 检查该层不存在。
5. 使用官方语音分词器对预置音频编码并重复至 301 帧，分别解码 1、2、10、72、73、300、301 帧前缀。要求 24 kHz、严格每帧 1920 个样本，比较完整波形与 73、301 帧的最后一帧。
6. 用固定 seed 42 和温度 0.9 运行 v4 sidecar，分别创建和复用 Q3SP，核对握手、模型和参考音频摘要、说话人向量及 WAV 有效性。复用时同批先发一条仅允许 1 帧的请求，预期三次超限、无输出或临时文件、后一条正常完成。此批应以 `partial` 和退出码 2 结束，命令会验证该结果。
7. [会话测试](session.mjs) 在同一进程中提交两批任务，检查 v4 握手里的 `session_protocol = 1`、每条事件的请求编号、输出路径和 WAV 时长。第一批有一条超限任务，第二批必须成功，且无需重新加载权重和计算模型摘要。最后发送 `shutdown` 并检查进程正常退出。

向量和波形需同时满足最小余弦相似度及最大相对均方根误差。相对误差取差向量的 L2 范数除以参考向量的 L2 范数。空值、零信号、非有限值和长度差异均失败。默认阈值按预置中文 WAV、Q8 主模型、F16 解码器的 CPU 和 Vulkan 实测设置。若要校准新设备，请保留原始参考，先检查每一阶段的误差及异常来源，再在副本的 `manifest.json` 中调整对应的 `tolerances`。
