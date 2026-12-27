<#
.SYNOPSIS
    Benchmark protocol v4 profile creation and reuse on real CPU/Vulkan devices.

.DESCRIPTION
    Measures a fresh process for each batch. Both modes synthesize the same
    phrases. Reuse runs share the first extracted profile across backends.
    Detailed timing requires a QWEN3_TTS_TIMING build. Frames and cost include
    retries. InferenceMsPerFrame divides all attempts' generation and decode
    time by SuccessfulFrames. Wall RTF includes process startup, model load
    and profile handling.
    With -Session the first batch starts the sidecar, subsequent batches
    reuse the model and speaker. Works with ordinary Release executables.
    -ExistingQ3sp only reads the specified profile, including on the first
    batch. Reuse the same file across builds to hold the voice constant.
    Vulkan policy, self-checks and observed graph paths are recorded when
    available. Validation time belongs only to the first batch of a session.

.EXAMPLE
    ./scripts/bench-voice-sidecar.ps1 -ModelDir ./src-tauri/native/qwen3-tts/models -Runs 3

.EXAMPLE
    ./scripts/bench-voice-sidecar.ps1 -ModelDir ./models -BuildDir ./src-tauri/target/native -Variant Cpu -Temperature 0
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$ModelDir,
    [ValidateSet("0.6B", "1.7B")]
    [string]$ModelSize = "0.6B",
    [switch]$PipelineTiming,
    [switch]$Session,
    [ValidateSet("Cpu", "Vulkan", "Both")]
    [string]$Variant = "Both",
    [ValidateSet("Debug", "Release")]
    [string]$Configuration = "Release",
    [switch]$SkipBuild,
    # A direct build directory or the parent of q3-{cpu,vulkan}-release.
    [Alias("PrebuiltDir")]
    [string]$BuildDir,
    [Alias("Iterations")]
    [ValidateRange(1, 1000)]
    [int]$Runs = 1,
    [ValidateRange(0, 10)]
    [double]$Temperature = 0.9,
    [ValidateRange(0, 2147483647)]
    [int]$Seed = 42,
    [ValidateRange(1, 4096)]
    [int]$MaxAudioTokens = 100,
    [ValidateSet(2050, 2055, 2058)]
    [int]$LanguageId = 2055,
    [ValidateNotNullOrEmpty()]
    [string[]]$Texts = @("准备集合。", "注意躲避！"),
    [string]$ReferenceWav,
    [Alias("Q3spPath", "ProfilePath")]
    [string]$ExistingQ3sp,
    [string]$OutputDir
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding($false)
if ($ExistingQ3sp) {
    if ($ReferenceWav) { throw "Specify either -ExistingQ3sp or -ReferenceWav." }
    if (-not (Test-Path -LiteralPath $ExistingQ3sp -PathType Leaf)) { throw "Missing profile: $ExistingQ3sp" }
    $ExistingQ3sp = (Get-Item -LiteralPath $ExistingQ3sp).FullName
} else {
    if (-not $ReferenceWav) { $ReferenceWav = Join-Path $repoRoot "src-tauri\voice-presets\zh-CN.wav" }
    $ReferenceWav = (Get-Item -LiteralPath $ReferenceWav).FullName
}
if (-not $OutputDir) { $OutputDir = Join-Path $repoRoot "src-tauri\native\qwen3-tts\.cache\bench" }
$OutputDir = Join-Path $OutputDir (Get-Date -Format "yyyyMMdd-HHmmss-fff")
$OutputDir = (New-Item -ItemType Directory -Path $OutputDir -Force).FullName
$backends = if ($Variant -eq "Both") { @("cpu", "vulkan") } else { $Variant.ToLowerInvariant() }
Write-Host "Benchmark directory: $OutputDir"

function Resolve-BenchFile {
    param([string]$Directory, [string[]]$Names)
    foreach ($name in $Names) {
        $path = Join-Path $Directory $name
        if (Test-Path -LiteralPath $path -PathType Leaf) {
            return (Get-Item -LiteralPath $path).FullName
        }
    }
    throw "Could not find $($Names -join ' or ') under $Directory"
}

$ModelSize = $ModelSize.ToUpperInvariant()
$size = $ModelSize.ToLowerInvariant()
$transformer = Resolve-BenchFile $ModelDir @("qwen3-tts-$size-q8_0.gguf", "qwen3-tts-$size-f16.gguf")
$tokenizer = Resolve-BenchFile $ModelDir @("qwen3-tts-tokenizer-f16.gguf")

function Invoke-BenchProcess {
    param([string]$Executable, [string]$Arguments, [string]$Prefix)
    $process = New-Object System.Diagnostics.Process
    $info = $process.StartInfo
    $info.FileName = $Executable
    $info.Arguments = $Arguments
    $info.CreateNoWindow = $true
    $info.UseShellExecute = $false
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.StandardOutputEncoding = $utf8
    $info.StandardErrorEncoding = $utf8
    $info.EnvironmentVariables["QWEN3_TTS_BENCH_TIMING"] = "1"
    if ($PipelineTiming) { $info.EnvironmentVariables["GGML_VK_PIPELINE_TIMING"] = "1" }
    $peakBytes = 0L
    try {
        $startedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        $timer = [System.Diagnostics.Stopwatch]::StartNew()
        [void]$process.Start()
        # Drain both pipes concurrently, even on a long batch with verbose timing.
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        while (-not $process.WaitForExit(50)) {
            $process.Refresh()
            $peakBytes = [Math]::Max($peakBytes, [long]$process.PeakWorkingSet64)
        }
        $timer.Stop()
        $endedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        [System.IO.File]::WriteAllText("$Prefix.stdout.jsonl", $stdout.Result, $utf8)
        [System.IO.File]::WriteAllText("$Prefix.stderr.log", $stderr.Result, $utf8)
        if ($process.ExitCode -notin @(0, 2)) {
            throw "Sidecar exited with $($process.ExitCode). Check $Prefix.stdout.jsonl and $Prefix.stderr.log"
        }
        return @{
            ExitCode = $process.ExitCode
            Stdout = $stdout.Result
            Stderr = $stderr.Result
            StartedAtMs = $startedAt
            EndedAtMs = $endedAt
            WallMs = $timer.ElapsedMilliseconds
            PeakWorkingSetMiB = [Math]::Round($peakBytes / 1MB, 2)
        }
    } finally {
        $process.Dispose()
    }
}

function Get-BenchDevices {
    param([string]$Executable, [string]$Backend)
    $run = Invoke-BenchProcess $Executable "--probe" (Join-Path $OutputDir "probe_$Backend")
    $probe = ConvertFrom-Json -InputObject $run.Stdout
    $types = if ($Backend -eq "cpu") { @("cpu") } else { @("integratedGpu", "discreteGpu") }
    $devices = @($probe.devices | Where-Object {
        $_.backend -eq $Backend -and $_.type -in $types -and $_.name
    } | ForEach-Object { $_.name })
    if ($run.ExitCode -ne 0 -or $probe.protocolVersion -ne 4 -or $probe.engine -ne "qwen3-tts-sidecar" -or
        $probe.stub -ne $false -or $probe.variant -ne $Backend -or $Backend -notin $probe.compiledBackends -or
        $devices.Count -eq 0) {
        throw "$Executable must be a protocol v4 $Backend sidecar with an initialized $Backend device."
    }
    return $devices
}

function Get-TimingValue {
    param([string]$Block, [string]$Pattern)
    $match = [regex]::Match($Block, $Pattern)
    if ($match.Success) {
        return [double]::Parse($match.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture)
    }
}

function Get-BenchRatio {
    param($Numerator, $Denominator, [double]$Scale = 1)
    if ($null -ne $Numerator -and $Denominator -gt 0) { return [Math]::Round($Scale * $Numerator / $Denominator, 4) }
}

function Get-BenchSum {
    param($Records, [string]$Property)
    # Measure-Object alone silently counts a missing time as zero.
    foreach ($record in $Records) {
        if ($null -eq $record.$Property) { return }
    }
    return ($Records | Measure-Object -Property $Property -Sum).Sum
}

function Get-BenchMedian {
    param($Batches, [string]$Property)
    $values = @($Batches | ForEach-Object { $_.$Property } | Where-Object { $null -ne $_ } | Sort-Object)
    if ($values.Count -eq 0) { return }
    $middle = [int][Math]::Floor($values.Count / 2)
    if ($values.Count % 2) { return $values[$middle] }
    return ($values[$middle - 1] + $values[$middle]) / 2
}

function Read-BenchVulkan {
    param([string]$Log, [string]$Device)
    $policy = [regex]::Match($Log, '(?m)^BENCH_VK_POLICY device=(\S+) identity=([\da-f]+) matrix=(\S+) sampling=([01]) talker=([01]) sample_cap=([01]) talker_cap=([01]) validation_us=(\d+)(?: graph_key=([\da-f]+))?')
    $frame = $Log.Contains('Predictor frame: Vulkan')
    $workspace = $Log.Contains('BENCH_VK_PATH talker=workspace')
    $predictorFallback = $Log.Contains('Predictor frame unavailable')
    $talkerFallback = $Log.Contains('Vulkan Talker workspace unavailable')
    if (!$policy.Success -and !$frame -and !$workspace -and !$predictorFallback -and !$talkerFallback) { return }
    $record = [ordered]@{ Device = $Device }
    if ($policy.Success) {
        $fields = $policy.Groups
        if ($fields[1].Value -cne $Device) { throw "Vulkan policy device differs from hello." }
        $record.Identity = $fields[2].Value
        $record.Matrix = $fields[3].Value
        $record.GraphKey = if ($fields[9].Success) { $fields[9].Value }
        $record.Sampling = $fields[4].Value -eq '1'
        $record.Talker = $fields[5].Value -eq '1'
        $record.SampleCap = $fields[6].Value -eq '1'
        $record.TalkerCap = $fields[7].Value -eq '1'
        $record.ValidationUs = [long]$fields[8].Value
    }
    $record.Skips = @(foreach ($skip in [regex]::Matches($Log, '(?m)^BENCH_VK_SKIP feature=(\S+) reason=(\S+)')) {
        [PSCustomObject]@{ Feature = $skip.Groups[1].Value; Reason = $skip.Groups[2].Value }
    })
    $record.Checks = @(foreach ($check in [regex]::Matches($Log, '(?m)^BENCH_VK_CHECK feature=(\S+) status=(\S+) cached=([01]) elapsed_us=(\d+)')) {
        [PSCustomObject]@{
            Feature = $check.Groups[1].Value
            Status = $check.Groups[2].Value
            Cached = $check.Groups[3].Value -eq '1'
            ElapsedUs = [long]$check.Groups[4].Value
        }
    })
    # Permission alone does not prove that either graph ran.
    $record.PredictorPath = if ($predictorFallback) { 'per-head' } elseif ($frame) { 'vulkan-frame' } elseif ($record.Sampling -eq $false) { 'per-head' }
    $record.TalkerPath = if ($talkerFallback) { 'scheduler' } elseif ($workspace) { 'workspace' } elseif ($record.Talker -eq $false) { 'scheduler' }
    $record.PredictorFallback = $predictorFallback
    $record.TalkerFallback = $talkerFallback
    return [PSCustomObject]$record
}

function Get-BenchWorkloadHash {
    param([string]$Profile)
    # Keep in sync with workloadHash in voice/session.mjs.
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $fields = @(
            (Get-FileHash -LiteralPath $Profile -Algorithm SHA256).Hash.ToLowerInvariant()
            (Get-FileHash -LiteralPath $tokenizer -Algorithm SHA256).Hash.ToLowerInvariant()
            $LanguageId
            $Seed
            [BitConverter]::DoubleToInt64Bits($Temperature).ToString("x16")
            $MaxAudioTokens
            foreach ($text in $Texts) {
                [BitConverter]::ToString($sha.ComputeHash($utf8.GetBytes($text))).Replace('-', '').ToLowerInvariant()
            }
        )
        $bytes = $utf8.GetBytes($fields -join [char]10)
        return [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
}

function Read-BenchAttempts {
    param([string]$Log)
    # Length-limit failures have detailed frame timing but no vocoder summary.
    # Split only on explicit attempt markers, never zip independent timing arrays.
    foreach ($block in [regex]::Split($Log, '(?m)(?=^BENCH_ATTEMPT )')) {
        if ($block -notmatch '^BENCH_ATTEMPT id=(\S+) attempt=(\d+)') { continue }
        $id = $Matches[1]
        $number = [int]$Matches[2]
        $frames = Get-TimingValue $block 'Detailed Generation Timing \((\d+) frames\)'
        $generate = Get-TimingValue $block 'Total generate:\s+([0-9.]+) ms'
        $decode = Get-TimingValue $block 'Vocoder decode:\s+([0-9.]+) ms'
        if ($block -match '(?m)^BENCH_RESULT id=(\S+) attempt=(\d+) frames=(\d+) generate_ms=([0-9.]+) decode_ms=([0-9.]+)') {
            if ($Matches[1] -ne $id -or [int]$Matches[2] -ne $number) { throw "Mismatched attempt for $id." }
            if ($null -eq $frames) { $frames = [int]$Matches[3] }
            if ($null -eq $generate) { $generate = [double]$Matches[4] }
            $decode = [double]$Matches[5]
        }
        # Older Release binaries only print summaries after successful decoding.
        if ($null -eq $frames) {
            $seconds = Get-TimingValue $block 'Audio duration:\s+([0-9.]+) s'
            if ($seconds) { $frames = [Math]::Round(12.5 * $seconds) }
        }
        if ($null -eq $generate) {
            $generate = Get-TimingValue $block 'Code generation:\s+([0-9.]+) ms'
        }
        if ($null -eq $decode -and $block -match '\(attempt \d+/\d+\)') { $decode = 0 }
        $talker = Get-TimingValue $block '(?s)Talker forward_step[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*?\s*Compute:\s+([0-9.]+) ms'
        $predictor = Get-TimingValue $block '(?s)Code predictor \(total / per-frame\):[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*?\s*Compute:\s+([0-9.]+) ms'
        [PSCustomObject]@{
            Id = $id
            Attempt = $number
            Frames = $frames
            GenerateMs = $generate
            GenerateMsPerFrame = Get-BenchRatio $generate $frames
            FramesPerSec = Get-BenchRatio $frames $generate 1000
            PrefillMs = Get-TimingValue $block 'Forward total:\s+([0-9.]+) ms'
            TalkerComputeMs = $talker
            TalkerMsPerFrame = Get-BenchRatio $talker $frames
            PredictorComputeMs = $predictor
            PredictorMsPerFrame = Get-BenchRatio $predictor $frames
            EmbedLookupMs = Get-TimingValue $block 'Embed lookups:\s+([0-9.]+) ms'
            TokenizeMs = Get-TimingValue $block 'Tokenization:\s+([0-9.]+) ms'
            VocoderMs = $decode
            SynthesisMs = Get-TimingValue $block '(?s)\nTiming:\s+.*?Total:\s+([0-9.]+) ms'
            SynthesisRtf = Get-TimingValue $block 'RTF=([0-9.]+)'
            WriteMs = Get-TimingValue $block "BENCH_WRITE id=$id elapsed_ms=(\d+)"
        }
    }
}

function Read-BenchBatch {
    param($Run, $Job, [string]$Backend, [string[]]$Devices, [int]$Trial)
    $events = @($Run.Stdout -split '\r?\n' | Where-Object { $_.Trim() } | ForEach-Object { ConvertFrom-Json -InputObject $_ })
    $hello = $events[0]
    if ($hello.type -ne "hello" -or $hello.protocol_version -ne 4 -or $hello.engine -ne "qwen3-tts-sidecar" -or
        $hello.backend -ne $Backend -or $hello.device -notin $Devices) {
        throw "Batch did not use a verified protocol v4 $Backend device."
    }
    $batch = $events[-1]
    if ($batch.type -ne "batch" -or ($batch.completed + $batch.failed) -ne $Job.items.Count -or
        ($Run.ExitCode -eq 0) -ne ($batch.failed -eq 0)) {
        throw "Missing or inconsistent batch result."
    }
    $stages = @{}
    foreach ($event in $events) {
        if ($event.type -eq "stage" -and $event.status -eq "done") {
            $stages[$event.stage] = $event.elapsed_ms
        }
    }
    foreach ($required in "load_model", "fingerprint", "source") {
        if (-not $stages.ContainsKey($required)) { throw "Missing stage $required." }
    }

    $attempts = @(Read-BenchAttempts $Run.Stderr)
    foreach ($attempt in $attempts) {
        if ($attempt.Id -notin $Job.items.id) { throw "Unexpected benchmark item ID $($attempt.Id)." }
    }
    $items = foreach ($item in $Job.items) {
        $results = @($events | Where-Object { $_.type -eq "item" -and $_.id -eq $item.id -and $_.status -in @("ok", "error") })
        $history = @($attempts | Where-Object { $_.Id -eq $item.id })
        if ($results.Count -ne 1 -or $history.Count -eq 0 -or ($history.Attempt -join ',') -ne (1..$history.Count -join ',')) {
            throw "Incomplete timing or result for $($item.id). Use a current v4 timing build."
        }
        $result = $results[0]
        if ($result.status -eq "ok") {
            if ($result.output_path -ne $item.output_path -or -not (Test-Path -LiteralPath $item.output_path -PathType Leaf)) {
                throw "Missing WAV or unexpected output path for $($item.id)."
            }
        } else {
            Write-Warning "$Backend $($Job.source.mode) $($item.id) failed: $($result.error)"
        }
        $frames = Get-BenchSum $history Frames
        $generate = Get-BenchSum $history GenerateMs
        $decode = Get-BenchSum $history VocoderMs
        if ($null -eq $frames -or $null -eq $generate -or $null -eq $decode) {
            Write-Warning "Incomplete timing for $($item.id). Inference rates unavailable."
        }
        [PSCustomObject]@{
            Id = $item.id
            Status = $result.status
            Error = $result.error
            Retries = $history.Count - 1
            Frames = $frames
            GenerateMs = $generate
            GenerateMsPerFrame = Get-BenchRatio $generate $frames
            FramesPerSec = Get-BenchRatio $frames $generate 1000
            AudioSec = if ($result.status -eq "ok") { $result.duration_sec } else { 0 }
            ItemMs = $result.elapsed_ms
            ItemRtf = Get-BenchRatio $result.elapsed_ms (1000 * $result.duration_sec)
            VocoderMs = $decode
            WriteMs = $history[-1].WriteMs
            Attempts = $history
        }
    }
    if (@($items | Where-Object { $_.Status -eq "ok" }).Count -ne $batch.completed) {
        throw "Inconsistent completed or failed item count."
    }
    $frames = Get-BenchSum $items Frames
    $generate = Get-BenchSum $items GenerateMs
    $decode = Get-BenchSum $items VocoderMs
    $audio = Get-BenchSum $items AudioSec
    $retries = Get-BenchSum $items Retries
    $successfulFrames = if (!$batch.completed) { 0 } elseif ($audio -gt 0) { [Math]::Round(12.5 * $audio) }
    $timed = $successfulFrames -gt 0 -and $frames -ge $successfulFrames -and $null -ne $generate -and $null -ne $decode
    $inference = if ($timed) { $generate + $decode }
    return [PSCustomObject]@{
        Trial = $Trial
        RunId = [guid]::NewGuid().ToString()
        StartedAtMs = $Run.StartedAtMs
        EndedAtMs = $Run.EndedAtMs
        ModelSize = $ModelSize
        WorkloadHash = $null
        Backend = $Backend
        Device = $hello.device
        Vulkan = Read-BenchVulkan $Run.Stderr $hello.device
        Mode = $Job.source.mode
        Completed = $batch.completed
        Failed = $batch.failed
        Retries = $retries
        LoadMs = $stages.load_model
        FingerprintMs = $stages.fingerprint
        SourceMs = $stages.source
        GenerateMs = $generate
        Frames = $frames
        SuccessfulFrames = $successfulFrames
        EligibleForComparison = $timed -and !$batch.failed -and !$retries -and $frames -eq $successfulFrames
        GenerateMsPerFrame = Get-BenchRatio $generate $frames
        FramesPerSec = Get-BenchRatio $frames $generate 1000
        VocoderMs = $decode
        InferenceMsPerFrame = Get-BenchRatio $inference $successfulFrames
        InferenceRtf = Get-BenchRatio $inference (1000 * $audio)
        WriteMs = ($items | Measure-Object WriteMs -Sum).Sum
        WallMs = $Run.WallMs
        AudioSec = $audio
        WallRtf = Get-BenchRatio $Run.WallMs (1000 * $audio)
        PeakWorkingSetMiB = $Run.PeakWorkingSetMiB
        Items = @($items)
    }
}

$executables = @{}
$availableDevices = @{}
foreach ($backend in $backends) {
    if (-not ($BuildDir -or $SkipBuild)) {
        & (Join-Path $PSScriptRoot "build-voice-sidecar.ps1") -Configuration $Configuration -Variant $backend -Timing -SkipTests
        if ($LASTEXITCODE -ne 0) { throw "Failed to build $backend." }
    }
    $root = if ($BuildDir) { $BuildDir } else { "C:\qtts-bench-build" }
    $executables[$backend] = Resolve-BenchFile $root @(
        "q3-$backend-$($Configuration.ToLowerInvariant())\qwen3-tts-sidecar.exe",
        "qwen3-tts-sidecar.exe"
    )
    $availableDevices[$backend] = @(Get-BenchDevices $executables[$backend] $backend)
}

if ($Session) {
    foreach ($backend in $backends) {
        $inputPath = Join-Path $OutputDir "session-$backend.json"
        $job = @{
            executable = $executables[$backend]
            backend = $backend
            transformer = $transformer
            modelSize = $ModelSize
            tokenizer = $tokenizer
            reference = $ReferenceWav
            existingQ3sp = $ExistingQ3sp
            devices = $availableDevices[$backend]
            runs = $Runs
            pipelineTiming = $PipelineTiming.IsPresent
            texts = @($Texts)
            options = @{ language_id = $LanguageId; seed = $Seed; temperature = $Temperature; max_audio_tokens = $MaxAudioTokens }
        }
        [System.IO.File]::WriteAllText($inputPath, (ConvertTo-Json -InputObject $job -Depth 5), $utf8)
        & node (Join-Path $PSScriptRoot "voice/session.mjs") $inputPath
        if ($LASTEXITCODE -ne 0) { throw "Session benchmark failed on $backend" }
    }
    return
}

$sharedProfile = $ExistingQ3sp
$workloadHash = $null
$modes = if ($ExistingQ3sp) { "profile_existing" } else { "profile_new", "profile_existing" }
$reportPath = Join-Path $OutputDir "results.json"
$report = [ordered]@{
    ProtocolVersion = 4
    ModelSize = $ModelSize
    PipelineTiming = $PipelineTiming.IsPresent
    Transformer = $transformer
    Tokenizer = $tokenizer
    ReferenceWav = $ReferenceWav
    ExistingQ3sp = $ExistingQ3sp
    Temperature = $Temperature
    Seed = $Seed
    MaxAudioTokens = $MaxAudioTokens
    LanguageId = $LanguageId
    Texts = $Texts
    Batches = @()
}
for ($trial = 1; $trial -le $Runs; $trial++) {
    foreach ($backend in $backends) {
        foreach ($mode in $modes) {
            $prefix = Join-Path $OutputDir "$($backend)_$($trial)_$mode"
            $jobPath = "$prefix.json"
            $source = if ($mode -eq "profile_new") {
                @{ mode = $mode; reference_wav_path = $ReferenceWav; save_q3sp_path = "$prefix.q3sp" }
            } else {
                @{ mode = $mode; existing_q3sp_path = $sharedProfile }
            }
            $items = for ($i = 0; $i -lt $Texts.Count; $i++) {
                @{
                    id = "item$i"
                    text = $Texts[$i]
                    output_path = "$prefix-item$i.wav"
                    language_id = $LanguageId
                    max_audio_tokens = $MaxAudioTokens
                    temperature = $Temperature
                    seed = $Seed
                }
            }
            $job = @{
                protocol_version = 4
                transformer_path = $transformer
                tokenizer_path = $tokenizer
                source = $source
                items = @($items)
            }
            [System.IO.File]::WriteAllText($jobPath, (ConvertTo-Json -InputObject $job -Depth 6 -Compress), $utf8)
            $arguments = '--job "{0}" --backend {1}' -f $jobPath, $backend
            Write-Host "Trial $trial/$Runs $backend $mode"
            $run = Invoke-BenchProcess $executables[$backend] $arguments $prefix
            $batch = Read-BenchBatch $run $job $backend $availableDevices[$backend] $trial
            if ($mode -eq "profile_new") {
                if (-not (Test-Path -LiteralPath $source.save_q3sp_path -PathType Leaf)) { throw "No profile created." }
                if (-not $sharedProfile) { $sharedProfile = $source.save_q3sp_path }
            } else {
                if (!$workloadHash) { $workloadHash = Get-BenchWorkloadHash $sharedProfile }
                $batch.WorkloadHash = $workloadHash
            }
            $report.Batches += $batch
            [System.IO.File]::WriteAllText($reportPath, (ConvertTo-Json -InputObject $report -Depth 10), $utf8)
            $batch.Items | Format-Table Id, Status, Retries, Frames, GenerateMs, GenerateMsPerFrame, FramesPerSec, VocoderMs, WriteMs, ItemMs, ItemRtf -AutoSize | Out-String -Width 180 | Write-Host
        }
    }
}

$report.Batches | Format-Table Trial, Backend, Device, Mode, LoadMs, FingerprintMs, SourceMs, WallMs, AudioSec, WallRtf, PeakWorkingSetMiB, FramesPerSec, Frames, SuccessfulFrames, InferenceMsPerFrame, Failed, Retries, EligibleForComparison -AutoSize | Out-String -Width 300 | Write-Host
if ($report.Batches.Vulkan) {
    $report.Batches.Vulkan | Format-Table Device, Identity, Matrix, GraphKey, ValidationUs, PredictorPath, TalkerPath, PredictorFallback, TalkerFallback -AutoSize | Out-String -Width 220 | Write-Host
}
if ($Runs -gt 1) {
    $report.Summary = @(foreach ($group in $report.Batches | Group-Object Backend, Device, Mode) {
        $all = $group.Group
        # Keep every attempt in the report, but compare only clean runs.
        $ok = @($all | Where-Object { $_.EligibleForComparison })
        [PSCustomObject]@{
            Backend = $all[0].Backend
            Device = $all[0].Device
            Mode = $all[0].Mode
            CompleteRuns = @($all | Where-Object { $_.Failed -eq 0 }).Count
            ComparisonRuns = $ok.Count
            Failures = ($all | Measure-Object Failed -Sum).Sum
            Retries = ($all | Measure-Object Retries -Sum).Sum
            MedianWallMs = Get-BenchMedian $ok "WallMs"
            MedianWallRtf = Get-BenchMedian $ok "WallRtf"
            MedianLoadMs = Get-BenchMedian $ok "LoadMs"
            MedianFingerprintMs = Get-BenchMedian $ok "FingerprintMs"
            MedianSourceMs = Get-BenchMedian $ok "SourceMs"
            MedianFrames = Get-BenchMedian $ok "Frames"
            MedianGenerateMs = Get-BenchMedian $ok "GenerateMs"
            MedianGenerateMsPerFrame = Get-BenchMedian $ok "GenerateMsPerFrame"
            MedianInferenceMsPerFrame = Get-BenchMedian $ok "InferenceMsPerFrame"
            MedianInferenceRtf = Get-BenchMedian $ok "InferenceRtf"
            MedianFramesPerSec = Get-BenchMedian $ok "FramesPerSec"
            MedianVocoderMs = Get-BenchMedian $ok "VocoderMs"
            MedianWriteMs = Get-BenchMedian $ok "WriteMs"
            MedianAudioSec = Get-BenchMedian $ok "AudioSec"
            PeakWorkingSetMiB = ($all | Measure-Object PeakWorkingSetMiB -Maximum).Maximum
        }
    })
    [System.IO.File]::WriteAllText($reportPath, (ConvertTo-Json -InputObject $report -Depth 10), $utf8)
    $report.Summary | Format-Table Backend, Mode, CompleteRuns, ComparisonRuns, Failures, Retries, MedianWallMs, MedianWallRtf, MedianGenerateMsPerFrame, MedianInferenceMsPerFrame, MedianFramesPerSec, PeakWorkingSetMiB -AutoSize | Out-String -Width 240 | Write-Host
}
Write-Host "All batches and attempts: $reportPath"
$failures = ($report.Batches | Measure-Object Failed -Sum).Sum
if ($failures) { throw "$failures benchmark items failed. Check $reportPath." }
