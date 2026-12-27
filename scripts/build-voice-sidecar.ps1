<#
.SYNOPSIS
    Builds and verifies the vendored qwen3-tts sidecar.

.DESCRIPTION
    Configures one CMake graph containing the pinned Qwen and GGML sources,
    runs model-free native tests, verifies the sidecar probe, and copies the
    release artifact to Tauri's target-triple externalBin path.
#>
param(
    [ValidateSet("Debug", "Release")]
    [string]$Configuration = "Release",
    [ValidateSet("Cpu", "Vulkan")]
    [string]$Variant = "Cpu",
    [switch]$SkipTests,
    [switch]$Regression,
    # Enables QWEN3_TTS_TIMING, which makes the sidecar print a detailed
    # per-frame timing breakdown (prefill/talker/code-predictor/embedding)
    # to stderr for every synthesized item. Off by default: it adds a
    # small amount of instrumentation overhead and log noise that
    # production/dev builds don't need. Turn it on for
    # scripts/bench-voice-sidecar.ps1 runs.
    [switch]$Timing
)

$ErrorActionPreference = "Stop"

function ConvertTo-CMakePath([string]$Path) {
    # VsDevCmd can leave a doubled separator in WindowsSdkDir (10.0.26100.0\\x64).
    # CMake parses backslashes in compiler paths as escapes, so "\P" in
    # "\Program Files" aborts configure. Forward slashes are safe.
    return ($Path -replace '\\+', '/')
}

function Test-MsvcEnvironmentReady {
    $cl = Get-Command cl.exe -ErrorAction SilentlyContinue
    $rc = Get-Command rc.exe -ErrorAction SilentlyContinue
    $mt = Get-Command mt.exe -ErrorAction SilentlyContinue
    return [bool]($cl -and $rc -and $mt -and $env:INCLUDE -and $env:LIB)
}

function Import-MsvcEnvironment {
    # cl.exe can sit on PATH by itself while the Windows SDK tools do not.
    # CMake's Ninja/MSVC link step still needs rc.exe and mt.exe. Skipping
    # VsDevCmd in that case caches CMAKE_MT=CMAKE_MT-NOTFOUND and the
    # compiler test fails with "rc ... no such file or directory".
    if (Test-MsvcEnvironmentReady) {
        return
    }

    $vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
    if (-not (Test-Path -LiteralPath $vswhere)) {
        throw "Visual Studio Build Tools were not found (missing vswhere.exe)"
    }
    $installationPath = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath | Select-Object -First 1)
    if (-not $installationPath) {
        throw "Visual Studio C++ x64 build tools are not installed"
    }
    $vsDevCmd = Join-Path $installationPath "Common7\Tools\VsDevCmd.bat"
    $environment = & $env:ComSpec /s /c "`"$vsDevCmd`" -arch=x64 -host_arch=x64 >nul && set"
    if ($LASTEXITCODE -ne 0) {
        throw "failed to initialize the MSVC build environment"
    }
    foreach ($line in $environment) {
        $separator = $line.IndexOf('=')
        if ($separator -gt 0) {
            $name = $line.Substring(0, $separator)
            $value = $line.Substring($separator + 1)
            Set-Item -Path "Env:$name" -Value $value
        }
    }
    if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
        throw "MSVC environment initialized but cl.exe is still unavailable"
    }
    if (-not ((Get-Command rc.exe -ErrorAction SilentlyContinue) -and (Get-Command mt.exe -ErrorAction SilentlyContinue))) {
        throw "MSVC environment is missing Windows SDK tools (rc.exe and mt.exe). Install the Windows 10/11 SDK with the Desktop development with C++ workload."
    }
}

Import-MsvcEnvironment
# Keep Ninja's /showIncludes prefix consistent across Windows locales.
$env:VSLANG = "1033"

$variantName = $Variant.ToLowerInvariant()
if ($Variant -eq "Vulkan" -and -not (Get-Command glslc.exe -ErrorAction SilentlyContinue)) {
    throw "Vulkan variant requires the Vulkan SDK and glslc.exe"
}
$repoRoot = Split-Path $PSScriptRoot -Parent
$sourceDir = Join-Path $repoRoot "src-tauri\native\qwen3-tts"
$targetTriple = (rustc -vV | Select-String "^host:").ToString().Split(":")[1].Trim()
if ($targetTriple -ne "x86_64-pc-windows-msvc") {
    throw "voice sidecar only supports x86_64-pc-windows-msvc (host: $targetTriple)"
}
# GGML's Vulkan shader generator creates deeply nested sub-builds
# (vulkan-shaders-gen's own CMake TryCompile scratch dirs nest ~6 levels
# below this one). Building under the repo path already leaves little
# headroom below Windows' ~260 char MAX_PATH, and appending "-timing"
# pushes Vulkan+Timing configs over the edge (cl.exe fails with a cryptic
# C1083 "cannot open compiler generated file" instead of a path-length
# error). Timing builds are dev-only (scripts/bench-voice-sidecar.ps1), so
# give them a short, repo-independent root instead of trying to shave
# characters off a suffix.
$buildDir = if ($Timing -and -not $Regression) {
    "C:\qtts-bench-build\q3-$variantName-$($Configuration.ToLowerInvariant())"
} else {
    Join-Path $repoRoot "src-tauri\target\native\q3-$variantName-$($Configuration.ToLowerInvariant())"
}
$destinationDir = Join-Path $repoRoot "src-tauri\binaries"
$destinationExe = Join-Path $destinationDir "qwen3-tts-sidecar-$variantName-$targetTriple.exe"

if (-not (Test-Path -LiteralPath (Join-Path $sourceDir "CMakeLists.txt"))) {
    throw "vendored qwen3-tts source is missing: $sourceDir"
}

$cmakeCache = Join-Path $buildDir "CMakeCache.txt"
if (Test-Path -LiteralPath $cmakeCache) {
    $staleManifestTool = Select-String -LiteralPath $cmakeCache -Pattern '^CMAKE_MT:FILEPATH=CMAKE_MT-NOTFOUND$' -Quiet
    $staleRcCompiler = Select-String -LiteralPath $cmakeCache -Pattern '^CMAKE_RC_COMPILER:.*\\' -Quiet
    if ($staleManifestTool -or $staleRcCompiler) {
        Write-Host "Removing CMake cache configured without Windows SDK manifest tools: $buildDir"
        Remove-Item -LiteralPath $buildDir -Recurse -Force
    }
}

New-Item -ItemType Directory -Force -Path $buildDir, $destinationDir | Out-Null

$rcCompiler = ConvertTo-CMakePath (Get-Command rc.exe).Source
$manifestTool = ConvertTo-CMakePath (Get-Command mt.exe).Source
$cmakeArgs = @(
    "-S", $sourceDir,
    "-B", $buildDir,
    "-G", "Ninja",
    "-DCMAKE_BUILD_TYPE=$Configuration",
    "-DCMAKE_RC_COMPILER=$rcCompiler",
    "-DCMAKE_MT=$manifestTool",
    "-DQWEN3_TTS_STATIC_CRT=ON",
    "-DQWEN3_TTS_VARIANT=$variantName",
    "-DQWEN3_TTS_TIMING=$(if ($Timing) { 'ON' } else { 'OFF' })",
    "-DGGML_NATIVE=OFF",
    "-DGGML_OPENMP=OFF",
    "-DBUILD_SHARED_LIBS=OFF"
)
& cmake @cmakeArgs
if ($LASTEXITCODE -ne 0) {
    throw "CMake configure failed with exit code $LASTEXITCODE"
}

$targets = @("qwen3-tts-sidecar", "test_voice_profile", "test_audio_validate",
    "test_generation_budget", "test_json_lite", "test_regression_checks", "test_inference_math")
if ($Variant -eq "Vulkan") {
    $targets += @("test_vk_pipeline_cache", "test_vk_validation")
}
if ($Regression) {
    $targets += @("test_transformer", "test_encoder", "test_decoder", "test_tokenizer")
    if ($Variant -eq "Vulkan") { $targets += "test_vk_tts_sample" }
}
& cmake --build $buildDir --config $Configuration --target @targets -j 6
if ($LASTEXITCODE -ne 0) {
    throw "native build failed with exit code $LASTEXITCODE"
}

if (-not $SkipTests) {
    & ctest --test-dir $buildDir -C $Configuration --output-on-failure --no-tests=error
    if ($LASTEXITCODE -ne 0) {
        throw "native tests failed with exit code $LASTEXITCODE"
    }
}

$builtExe = Join-Path $buildDir "qwen3-tts-sidecar.exe"
if (-not (Test-Path -LiteralPath $builtExe)) {
    throw "expected sidecar output is missing: $builtExe"
}

$probeText = (& $env:ComSpec /d /s /c "`"$builtExe`" --probe 2>nul" | Out-String).Trim()
if ($LASTEXITCODE -ne 0) {
    throw "sidecar probe failed with exit code $LASTEXITCODE"
}
$probe = $probeText | ConvertFrom-Json
if ($probe.engine -ne "qwen3-tts-sidecar" -or
    $probe.protocolVersion -ne 4 -or
    $probe.stub -ne $false -or
    $probe.buildType -ne $Configuration -or
    $probe.variant -ne $variantName -or
    -not ($probe.compiledBackends -contains "cpu") -or
    ($Variant -eq "Vulkan" -and -not ($probe.compiledBackends -contains "vulkan"))) {
    throw "sidecar probe rejected: $probeText"
}

if ($Timing -or $Regression) {
    # Keep benchmark and regression builds separate from Tauri's externalBin.
    Write-Host "sidecar (test build, not copied to externalBin): $builtExe"
    Write-Host "probe:   $probeText"
} else {
    Copy-Item -LiteralPath $builtExe -Destination $destinationExe -Force
    # Windows PowerShell launched from npm may inherit pwsh's module path.
    # Use the framework directly even when Get-FileHash cannot be autoloaded.
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($destinationExe)
    try {
        $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace("-", "").ToLowerInvariant()
    } finally {
        $stream.Dispose()
        $sha.Dispose()
    }
    Write-Host "sidecar: $destinationExe"
    Write-Host "sha256:  $hash"
    Write-Host "probe:   $probeText"

    $dumpbin = Get-Command dumpbin -ErrorAction SilentlyContinue
    if ($dumpbin) {
        $dependencies = & $dumpbin.Source /dependents $destinationExe 2>$null | Select-String "\.dll" | ForEach-Object { $_.Line.Trim() }
        $forbidden = $dependencies | Where-Object { $_ -match "^(vcomp|vcruntime|msvcp).*\.dll$" }
        if ($forbidden) {
            throw "sidecar has forbidden redistributable dependencies: $($forbidden -join ', ')"
        }
        Write-Host "runtime dependencies: $($dependencies -join ', ')"
    }
}
