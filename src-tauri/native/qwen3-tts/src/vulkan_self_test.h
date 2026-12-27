#pragma once

#include "ggml-backend.h"

namespace qwen3_tts {

// Run on the owning thread of the selected device before accepting user inputs.
// Only Mismatch denotes a completed computation with a known incorrect result.
enum class VulkanCheck { Pass, Mismatch, Unavailable, BackendError };

VulkanCheck check_vk_sampling(ggml_backend_t backend);
VulkanCheck check_vk_talker(ggml_backend_t backend);
VulkanCheck check_vk_matrix(ggml_backend_t backend);

} // namespace qwen3_tts
