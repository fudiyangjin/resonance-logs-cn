#pragma once

#include "vulkan_self_test.h"
#include <string>

namespace qwen3_tts {

// Keep the decision independently testable without a loader or physical GPU.
struct VulkanDecision {
    VulkanCheck result;
    bool cached;
};

using VulkanTest = VulkanCheck (*)(ggml_backend_t);
VulkanDecision validate_feature(ggml_backend_t backend, uint64_t key, const char * feature, VulkanTest test);
void disable_vk_frame(uint64_t key, const char * graph);
VulkanCheck recheck_vk_sampling(ggml_backend_t backend, uint64_t key);
bool set_vk_preference(const std::string & key, const std::string & feature, const std::string & action);

} // namespace qwen3_tts
