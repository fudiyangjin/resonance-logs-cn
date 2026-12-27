#include "vulkan_validation.h"
#include "ggml-vulkan.h"
#include "tts_transformer.h"
#include "../ggml/src/ggml-vulkan/ggml-vulkan-tts-cache.hpp"
#include <charconv>

namespace qwen3_tts {

static const char * name(VulkanCheck result) {
    switch (result) {
        case VulkanCheck::Pass:         return "pass";
        case VulkanCheck::Mismatch:     return "mismatch";
        case VulkanCheck::Unavailable:  return "unavailable";
        case VulkanCheck::BackendError: return "backend_error";
    }
    return "unknown";
}

VulkanDecision validate_feature(ggml_backend_t backend, uint64_t key, const char * feature, VulkanTest test) {
    const auto start = ggml_vk_cache::now_us();
    const int cached = ggml_vk_tts::read_result(key, feature);
    VulkanCheck result = cached > 0 ? VulkanCheck::Pass : VulkanCheck::Mismatch;
    if (!cached) {
        result = test(backend);
        // Retry only a completed, synchronized numerical failure. Never retry
        // a failed submission. An unstable result is unsafe for this session.
        if (result == VulkanCheck::Mismatch) {
            const auto confirmation = test(backend);
            result = confirmation == VulkanCheck::Pass ? VulkanCheck::Unavailable : confirmation;
        }
        if (result == VulkanCheck::Pass || result == VulkanCheck::Mismatch)
            ggml_vk_tts::save_result(key, feature, result == VulkanCheck::Pass ? 1 : -1);
    }
    if (std::getenv("QWEN3_TTS_BENCH_TIMING") || result != VulkanCheck::Pass) {
        std::fprintf(stderr, "BENCH_VK_CHECK feature=%s status=%s cached=%d elapsed_us=%lld\n",
                     feature, name(result), cached != 0, (long long)(ggml_vk_cache::now_us() - start));
    }
    return {result, cached != 0};
}

void disable_vk_frame(uint64_t key, const char * graph) {
    ggml_vk_tts::save_result(key, graph, -1);
}

VulkanCheck recheck_vk_sampling(ggml_backend_t backend, uint64_t key) {
    const auto first = check_vk_sampling(backend);
    if (first != VulkanCheck::Mismatch) return first;
    const auto second = check_vk_sampling(backend);
    if (second == VulkanCheck::Mismatch) ggml_vk_tts::save_result(key, "sample", -1);
    return second;
}

// The offline paired benchmark can veto an optimization for the next
// process. Never overwrite a correctness decision with a speed preference.
bool set_vk_preference(const std::string & key, const std::string & feature, const std::string & action) {
    if (key.size() != 16 || (feature != "sample" && feature != "talker") ||
        (action != "off" && action != "reset")) return false;
    uint64_t id = 0;
    const auto end = key.data() + key.size();
    const auto parsed = std::from_chars(key.data(), end, id, 16);
    if (!id || parsed.ec != std::errc{} || parsed.ptr != end) return false;
    const auto tag = "perf-" + feature;
    const int value = action == "off" ? -1 : 1;
    ggml_vk_tts::save_result(id, tag.c_str(), value);
    return ggml_vk_tts::read_result(id, tag.c_str()) == value;
}

// An opt-in can request an experiment, but never override hardware support.
static bool requested(const char * feature) {
    const char * value = std::getenv(feature);
    return !value || std::strcmp(value, "1") == 0;
}

bool TTSTransformer::validate_vulkan(const std::string & model_id) {
    if (!state_.backend || !ggml_backend_is_vk(state_.backend)) return true;
    const auto start = ggml_vk_cache::now_us();
    ggml_vk_tts_caps caps{};
    if (!ggml_backend_vk_tts_caps(state_.backend, &caps)) {
        error_msg_ = "Cannot read Vulkan device capabilities";
        return false;
    }
    ggml_backend_synchronize(state_.backend);
    // The matrix layout is already fixed for the lifetime of the device.
    // A confirmed mismatch vetoes this layout on the next initialization.
    if (std::strcmp(caps.matrix, "plain") != 0) {
        const auto check = validate_feature(state_.backend, caps.identity, caps.matrix, check_vk_matrix);
        if (check.result != VulkanCheck::Pass) {
            error_msg_ = std::string("Vulkan matrix validation failed: ") + caps.matrix + " " + name(check.result);
            return false;
        }
    }

    const bool use_fast = requested("QWEN3_TTS_VK_FAST");
    // The verified GGUF digest covers quantization and model shape. Never
    // transfer a graph decision between 0.6B and 1.7B or different layouts.
    // The shader and validation build digests both include sampling_defaults.h.
    vk_graph_key_ = model_id.empty() ? 0 :
        ggml_vk_tts::scoped_key(caps.identity, model_id + "/" + caps.matrix);
    const auto permit = [&](bool candidate, const char * feature, const char * graph,
                            const char * enabled_alias, VulkanTest test, bool & enabled) {
        enabled = false;
        const char * reason = nullptr;
        if (!use_fast) reason = "disabled";
        else if (!candidate) reason = "unsupported";
        else if (!requested(enabled_alias)) reason = "disabled";
        else if (ggml_vk_tts::read_result(vk_graph_key_, graph) < 0) reason = "unsupported_graph";
        else if (ggml_vk_tts::read_result(vk_graph_key_, (std::string("perf-") + feature).c_str()) < 0)
            reason = "performance";
        if (reason) {
            if (std::getenv("QWEN3_TTS_BENCH_TIMING"))
                std::fprintf(stderr, "BENCH_VK_SKIP feature=%s reason=%s\n", feature, reason);
            return true;
        }
        const auto check = validate_feature(state_.backend, vk_graph_key_, feature, test);
        if (check.result == VulkanCheck::BackendError) {
            error_msg_ = std::string("Vulkan submission failed during ") + feature + " validation";
            return false;
        }
        enabled = check.result == VulkanCheck::Pass;
        return true;
    };
    if (!permit(caps.sampling, "sample", "frame", "QWEN3_TTS_GPU_SAMPLING", check_vk_sampling, device_sampling_) ||
        !permit(caps.talker, "talker", "step", "QWEN3_TTS_TALKER_WORKSPACE", check_vk_talker, direct_talker_))
        return false;
    if (std::getenv("QWEN3_TTS_BENCH_TIMING")) {
        std::fprintf(stderr,
            "BENCH_VK_POLICY device=%s identity=%016llx matrix=%s sampling=%d talker=%d sample_cap=%d talker_cap=%d validation_us=%lld graph_key=%016llx\n",
            ggml_backend_name(state_.backend), (unsigned long long)caps.identity, caps.matrix,
            device_sampling_, direct_talker_, caps.sampling, caps.talker,
            (long long)(ggml_vk_cache::now_us() - start), (unsigned long long)vk_graph_key_);
    }
    return true;
}

} // namespace qwen3_tts
