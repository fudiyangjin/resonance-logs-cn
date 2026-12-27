#pragma once

#include "ggml.h"
#include "ggml-backend.h"

#ifdef  __cplusplus
extern "C" {
#endif

#define GGML_VK_NAME "Vulkan"
#define GGML_VK_MAX_DEVICES 16

// backend API
GGML_BACKEND_API ggml_backend_t ggml_backend_vk_init(size_t dev_num);

GGML_BACKEND_API bool ggml_backend_is_vk(ggml_backend_t backend);
// Call once before opening a backend in a TTS inference process. Enumeration
// and other GGML clients keep the upstream device selection defaults.
GGML_BACKEND_API void ggml_backend_vk_tts_enable(void);
struct ggml_vk_tts_caps {
    uint64_t identity; // Zero when no stable device identity is available.
    bool sampling;
    bool talker;
    bool precompile;
    const char * matrix; // "khr", "nv2" or "plain" for this device lifetime.
};
GGML_BACKEND_API bool ggml_backend_vk_tts_caps(ggml_backend_t backend, struct ggml_vk_tts_caps * caps);
// Optional startup work for the vendored TTS backend. Does not execute a graph.
#define GGML_VK_TTS_PREPARE_GROUPS 4
GGML_BACKEND_API bool ggml_backend_vk_prepare_tts(ggml_backend_t backend, unsigned group);
GGML_BACKEND_API void ggml_backend_vk_flush_pipeline_cache(ggml_backend_t backend);
// Qwen3-TTS Predictor only. Contiguous F32[2048] logits, F32[15] draws in
// [0,1), step 0..14. Returns I32[2] = { token, 0 } or { 0, 1 } on bad data.
// The index remains safe for a dependent get_rows before the frame is checked.
// Invalid tensor shapes or step return NULL.
GGML_BACKEND_API struct ggml_tensor * ggml_backend_vk_tts_sample(
        struct ggml_context * ctx, struct ggml_tensor * logits, struct ggml_tensor * uniforms, int step);
GGML_BACKEND_API int  ggml_backend_vk_get_device_count(void);
GGML_BACKEND_API void ggml_backend_vk_get_device_description(int device, char * description, size_t description_size);
GGML_BACKEND_API void ggml_backend_vk_get_device_memory(int device, size_t * free, size_t * total);

GGML_BACKEND_API ggml_backend_buffer_type_t ggml_backend_vk_buffer_type(size_t dev_num);
// pinned host buffer for use with the CPU backend for faster copies between CPU and GPU
GGML_BACKEND_API ggml_backend_buffer_type_t ggml_backend_vk_host_buffer_type(void);

GGML_BACKEND_API ggml_backend_reg_t ggml_backend_vk_reg(void);

#ifdef  __cplusplus
}
#endif
