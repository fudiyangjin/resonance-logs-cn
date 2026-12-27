#pragma once

#include "ggml-vulkan-pipeline-cache.hpp"

// Tiny, independent validation records. Do not use a pipeline cache hit as
// evidence that a shader returned the right answer.
namespace ggml_vk_tts {

inline bool validation_enabled() noexcept {
    // Diagnostic overrides must neither import a prior success nor turn a
    // deliberately restricted run into a persistent device failure.
    return ggml_vk_cache::enabled("QWEN3_TTS_VALIDATION_CACHE", true) &&
           !std::getenv("QWEN3_TTS_VK_FAST") && !std::getenv("QWEN3_TTS_GPU_SAMPLING") &&
           !std::getenv("QWEN3_TTS_TALKER_WORKSPACE") && !std::getenv("GGML_VK_PREFER_KHR");
}

inline uint64_t scoped_key(uint64_t identity, const std::string & scope) {
    if (!identity) return 0;
    const std::string name = "q3-check-v1/"
#ifdef Q3_VALIDATION_BUILD
        Q3_VALIDATION_BUILD "/"
#endif
        + std::to_string(identity) + "/" + scope;
    return ggml_vk_cache::checksum(name.data(), name.size());
}

inline ggml_vk_cache::store record(uint64_t identity, const char * feature) {
    ggml_vk_cache::store entry;
    if (!identity || !validation_enabled()) return entry;
    const auto root = ggml_vk_cache::directory();
    if (!root.is_absolute()) return entry;
    entry.key = scoped_key(identity, feature);
    entry.path = root / ("check-" + std::to_string(entry.key) + ".bin");
    std::error_code ec;
    entry.revision = std::filesystem::last_write_time(entry.path, ec);
    return entry;
}

inline int read_result(uint64_t identity, const char * feature) noexcept {
    try {
        const auto entry = record(identity, feature);
        if (entry.path.empty() || !std::filesystem::is_regular_file(std::filesystem::symlink_status(entry.path))) return 0;
        std::ifstream input(entry.path, std::ios::binary);
        ggml_vk_cache::file_header h{};
        uint8_t byte = 0;
        if (input.read(reinterpret_cast<char *>(&h), sizeof(h)) &&
            h.version == ggml_vk_cache::schema && h.key == entry.key && h.size == 1 &&
            input.read(reinterpret_cast<char *>(&byte), 1) && input.peek() == std::char_traits<char>::eof() &&
            h.checksum == ggml_vk_cache::checksum(&byte, 1)) {
            return byte == 1 ? 1 : byte == 2 ? -1 : 0;
        }
    } catch (...) {
        // A read-only, absent or corrupt cache just costs another self-test.
    }
    return 0;
}

inline void save_result(uint64_t identity, const char * feature, int status) noexcept {
    if (status != 1 && status != -1) return;
    try {
        auto entry = record(identity, feature);
        if (!entry.path.empty()) {
            // Reuse the pipeline store's nonblocking lock and atomic snapshot.
            const char * outcome = entry.write({static_cast<uint8_t>(status > 0 ? 1 : 2)});
            if (std::getenv("QWEN3_TTS_BENCH_TIMING"))
                std::fprintf(stderr, "BENCH_VALIDATION feature=%s save=%s\n", feature, outcome);
        }
    } catch (...) {
        // A cache write must never fail a synthesis job.
    }
}

} // namespace ggml_vk_tts
