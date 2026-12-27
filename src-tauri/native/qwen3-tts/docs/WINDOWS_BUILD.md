# Building the Windows sidecar

The release bundle includes separate CPU and Vulkan executables for `x86_64-pc-windows-msvc`. GGML and the MSVC runtime are linked statically. Each executable supports both Qwen3-TTS Base sizes. The application installs a separate transformer GGUF for each size and uses the same 12 Hz decoder weights.

## Build prerequisites

- Visual Studio 2022 with the Desktop development with C++ workload and a recent Windows 10 or 11 SDK containing `icu.h`, `icuuc.lib` and `icuin.lib`.
- CMake, Ninja, Rust with the x64 MSVC host toolchain, and Node.js with npm. The CMake project declares 3.15 as its minimum. Use a current CMake release for the build script's CTest options.
- The Vulkan SDK and `glslc.exe` on `PATH` for the Vulkan build.

The [build script](../../../../scripts/build-voice-sidecar.ps1) uses `vswhere` and `VsDevCmd.bat` to load the compiler environment if necessary. In a preconfigured shell, check that `cl.exe`, `rc.exe`, `mt.exe`, `INCLUDE` and `LIB` are available.

## Build and package

Run from the repository root in PowerShell.

```powershell
npm run voice:build
npm run voice:build:vulkan
```

Each command configures a Ninja build in `src-tauri/target/native/q3-<variant>-release`, builds the sidecar and model-free tests, runs CTest and checks `--probe`. The script copies the verified executable to the matching path under `src-tauri/binaries` and prints its SHA-256 digest.

| Variant | File consumed by [Tauri's release configuration](../../../tauri.release.conf.json) |
| --- | --- |
| CPU | `qwen3-tts-sidecar-cpu-x86_64-pc-windows-msvc.exe` |
| Vulkan | `qwen3-tts-sidecar-vulkan-x86_64-pc-windows-msvc.exe` |

`QWEN3_TTS_STATIC_CRT=ON` applies a consistent static runtime to GGML and the sidecar. A release build uses `/MT`. If the linker reports LNK2038, check both targets' runtime settings in the build tree. `GGML_NATIVE=OFF` keeps the CPU instruction set independent of the build machine.

To build the extra regression executables without replacing a packaged sidecar, run the following command. Replace `Cpu` with `Vulkan` for the other backend.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-voice-sidecar.ps1 -Variant Cpu -Regression
```

Use the [separate real-model regression command](../README.md#regression-tests-with-real-models) for numerical checks and end-to-end synthesis. The `-Regression` switch builds those tests. It does not supply model weights or run them. Builds with `-Timing` also leave the packaged executable untouched.

The same regression build works for both sizes. After [preparing each model and its official reference data](../../../../scripts/voice/README.md), run the following checks against that CPU build. To test Vulkan, build it with `-Regression`, select the Vulkan binary directory and set `--backend vulkan`.

```powershell
$native = "src-tauri/native/qwen3-tts"
$bin = "src-tauri/target/native/q3-cpu-release"
npm run voice:regression -- --backend cpu --bin-dir $bin --model-size 0.6B --model-dir "$native/models" --ref-dir "$native/.cache/reference"
npm run voice:regression -- --backend cpu --bin-dir $bin --model-size 1.7B --model-dir "$native/models" --ref-dir "$native/.cache/reference-1.7b"
```

The numerical checks cover text tokenization, the speaker encoder, the Talker, the code predictor and the decoder. The runner then checks single jobs and a two-batch session. Only the first session request should load and fingerprint the transformer.

## Deployment checks

The configured x64 CPU baseline includes AVX2, FMA, F16C and BMI2. The Vulkan variant also requires a compatible device and driver. The tokenizer uses the [Windows ICU C API](https://learn.microsoft.com/en-us/windows/win32/intl/international-components-for-unicode--icu-) for NFC and Unicode regular expressions. The separate `icuuc.dll` and `icuin.dll` libraries are available on Windows 10 version 1703 and later, including Windows 11.

In a Visual Studio developer shell, inspect the release binaries.

```powershell
$cpu = ".\src-tauri\binaries\qwen3-tts-sidecar-cpu-x86_64-pc-windows-msvc.exe"
$vulkan = ".\src-tauri\binaries\qwen3-tts-sidecar-vulkan-x86_64-pc-windows-msvc.exe"
dumpbin /dependents $cpu
dumpbin /dependents $vulkan
& $cpu --probe
& $vulkan --probe
```

System libraries such as `KERNEL32.dll`, `ole32.dll`, `icuuc.dll` and `icuin.dll` are expected. When `dumpbin` is available, the build script rejects dependencies on `vcomp*`, `vcruntime*` and `msvcp*` DLLs.

Check the JSON response for `protocolVersion: 4`, `sessionProtocol: 1`, a release build, the expected variant and the required device. A successful probe verifies discovery without loading any model. For a release check, repeat on a clean machine without Visual Studio, Python or the VC++ Redistributable and run a real [batch and session](SIDECAR_PROTOCOL.md).
