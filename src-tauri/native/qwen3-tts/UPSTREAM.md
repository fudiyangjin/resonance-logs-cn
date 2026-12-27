# Upstream provenance

- qwen3-tts.cpp: `https://github.com/predict-woo/qwen3-tts.cpp`
- pinned commit: `b9763a1af4e6f9de2ffabda0613e398727ab318e`
- GGML: `https://github.com/ggml-org/ggml`
- pinned commit: `3af5f5760e19a96427f5f7a93b79cbdf3d4b265b`

The `src/sidecar_main.cpp`, Q3SP support, Windows portable build settings,
tests, and protocol documentation contain application-specific changes. The
source is vendored so a release can be reproduced without a sibling checkout
or network fetch during CMake configuration.

The vendored Vulkan backend also includes the application's pipeline cache,
pipeline preparation and a private Predictor sampling operation. When updating
GGML, keep the Vulkan header, custom-op dispatch, shader generator and
`vulkan-shaders/tts_sample.comp` in sync. The TTS device limits and matrix
selection live in `ggml-vulkan-tts-policy.hpp`. The cache in
`ggml-vulkan-tts-cache.hpp` is shared by device initialization and the
inference checks in `src/vulkan_validation.cpp` and `src/vulkan_self_test.cpp`.
Review the resource digest in CMake when changing shader declarations.
Check cache invalidation and run the
[native regression suite](../../../scripts/voice/README.md) for both models.

See `LICENSE`, `NOTICE.md`, and `ggml/LICENSE` before distribution.
