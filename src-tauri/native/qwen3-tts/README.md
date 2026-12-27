# Qwen3-TTS sidecar

Resonance Logs runs Qwen3-TTS 12Hz Base ([0.6B](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base) or [1.7B](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)) locally in a C++17 process. The executable uses the vendored GGML backend and reads two GGUF files. Python and PyTorch are only needed to export reference data for numerical tests.

The Tauri host selects CPU or Vulkan and reads JSON Lines from stdout. With session support, it reuses one process for successive batches on the same model and backend. The host releases the process after 60 seconds of inactivity. A batch shares one speaker embedding. A local preset supplies a bundled reference clip. A cloned voice supplies a user recording. Either can reuse a cached Q3SP profile.

## Build and check the executable

Run these PowerShell commands from the **repository root**. See [Windows build and packaging](docs/WINDOWS_BUILD.md) for the toolchain and deployment requirements.

```powershell
npm run voice:build
.\src-tauri\target\native\q3-cpu-release\qwen3-tts-sidecar.exe --probe
```

Use `npm run voice:build:vulkan` for the Vulkan variant. Both builds run model-free tests and verify the protocol version. Check the probe's device list before requesting Vulkan inference.

CMake builds [the pinned GGML sources](UPSTREAM.md) in the same build tree. Windows builds use the system ICU libraries. On other platforms, CMake needs ICU development headers and the `uc` and `i18n` libraries. The Windows packaging script targets x86-64 MSVC.

## Models and jobs

For local development, place the models in `src-tauri/native/qwen3-tts/models` or pass another directory to the test and benchmark commands.

| File | Contents |
| --- | --- |
| `qwen3-tts-0.6b-q8_0.gguf` | 0.6B Base, 1,024-wide Talker and speaker embedding |
| `qwen3-tts-1.7b-q8_0.gguf` | 1.7B Base, 2,048-wide Talker and speaker embedding, 2,048 to 1,024 predictor projection |
| `qwen3-tts-tokenizer-f16.gguf` | Speech codec decoder |

Choose one transformer and the shared tokenizer. The standalone directory loader prefers 0.6B if both sizes exist and checks Q8_0 before F16 within each size. The real-model tests require the pinned Q8_0 files. The sidecar receives explicit paths in a [protocol v4 job](docs/SIDECAR_PROTOCOL.md).

Run a single batch with `--job` or start a session with `--session`. In a session the host sends one JSON line per request on stdin and waits for the corresponding `batch` event before submitting another job.

```powershell
.\src-tauri\target\native\q3-cpu-release\qwen3-tts-sidecar.exe --job .\job.json --backend cpu
.\src-tauri\target\native\q3-cpu-release\qwen3-tts-sidecar.exe --session --backend cpu
```

Use `profile_new` to extract a speaker embedding from a reference WAV and save a Q3SP profile. Use `profile_existing` to load that profile for a later batch. The embedding width and transformer SHA-256 must match. Regenerate the profile from its source recording when changing models. The sidecar writes each successful item to its own 24 kHz mono WAV.

## Inference path

| Stage | Implementation |
| --- | --- |
| Text | [TextTokenizer](src/text_tokenizer.cpp) applies NFC normalization, the Qwen2 Unicode splitting pattern and byte-level BPE. It resolves merge pairs to token IDs when loading the GGUF vocabulary. |
| Voice | [Speaker encoder](src/audio_tokenizer_encoder.cpp) extracts the embedding. [Q3SP](src/voice_profile.cpp) stores it for reuse. |
| Generation | [Transformer](src/tts_transformer.cpp) combines the role, language, speaker and text embeddings. For each audio frame the Talker produces the first code and the 1,024-wide predictor generates the remaining 15. In 1.7B, a learned affine projection maps each predictor input to 1,024 dimensions. The next Talker step still sums the original 2,048-wide code embeddings. |
| Waveform | [Decoder](src/audio_tokenizer_decoder.cpp) converts the 16 codes per frame to 1,920 samples at 24 kHz. |
| Batch | [Sidecar](src/sidecar_main.cpp) orchestrates the [C++ pipeline](src/qwen3_tts.h), validates output and reports item and batch results. |

The application ships CPU and Vulkan sidecar executables. The standalone CLI and shared C API are separate CMake targets for direct use of the pipeline.

## Regression tests with real models

[Export each reference set](../../../scripts/voice/README.md) from its matching official Base checkpoint. Keep the two outputs in separate directories. Run each backend independently. The default model is 0.6B.

```powershell
$native = "src-tauri/native/qwen3-tts"
$models = "$native/models"
npm run voice:regression -- --model-size 0.6B --model-dir $models --ref-dir "$native/.cache/reference" --backend cpu
npm run voice:regression -- --model-size 1.7B --model-dir $models --ref-dir "$native/.cache/reference-1.7b" --backend vulkan
```

The runner verifies model and fixture hashes, checks token IDs and intermediate tensors, and tests decoder lengths across chunk boundaries. The 1.7B test also compares predictor projection outputs against the official implementation for prefill and single-token steps. Real sidecar jobs create and reuse a speaker profile. A two-batch session verifies that a partial failure leaves the same process ready for a second request without reloading the model. Missing inputs or a failed stage return a nonzero exit status.

To use an existing build, append `--bin-dir src-tauri/target/native/q3-cpu-release` or the corresponding Vulkan directory. It must contain the sidecar and all four component tests. Use `-Regression` when building those executables manually.

## Performance measurements

```powershell
.\scripts\bench-voice-sidecar.ps1 -ModelDir src-tauri/native/qwen3-tts/models -Variant Cpu -Runs 3
```

The [benchmark](../../../scripts/bench-voice-sidecar.ps1) compares profile creation and reuse. Compare wall time per second of audio, generation time per frame, peak memory and failure counts on the same device, input and seed. Use `-Variant Vulkan` or `-Variant Both` to include GPU runs. Select the larger model with `-ModelSize 1.7B`. The benchmark starts a fresh process per job. See `Session batches` in the regression output for first and subsequent requests in one process.

See [upstream revisions](UPSTREAM.md), [license](LICENSE) and [third-party notices](NOTICE.md).
