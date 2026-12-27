#include "vulkan_validation.h"
#include "../ggml/src/ggml-vulkan/ggml-vulkan-tts-cache.hpp"
#include "test_require.h"

using namespace qwen3_tts;
using namespace ggml_vk_tts;
namespace fs = std::filesystem;

static int calls = 0;
static VulkanCheck response = VulkanCheck::Pass;
static VulkanCheck simulate(ggml_backend_t) {
    ++calls;
    return response;
}
static VulkanCheck unstable(ggml_backend_t) {
    return ++calls == 1 ? VulkanCheck::Mismatch : VulkanCheck::Pass;
}
static void cache_dir(const fs::path & path) {
#ifdef _WIN32
    _wputenv_s(L"GGML_VK_PIPELINE_CACHE_DIR", path.c_str());
#else
    setenv("GGML_VK_PIPELINE_CACHE_DIR", path.c_str(), 1);
#endif
}
static void variable(const char * key, const char * value) {
#ifdef _WIN32
    _putenv_s(key, value);
#else
    if (*value) setenv(key, value, 1);
    else unsetenv(key);
#endif
}
int main() {
    for (auto flag : {"QWEN3_TTS_VK_FAST", "QWEN3_TTS_GPU_SAMPLING", "QWEN3_TTS_TALKER_WORKSPACE",
                      "GGML_VK_PREFER_KHR", "QWEN3_TTS_VALIDATION_CACHE"}) variable(flag, "");
    const auto root = fs::temp_directory_path() / ("q3-selftest-" + std::to_string(ggml_vk_cache::now_us()));
    REQUIRE(fs::create_directory(root));
    cache_dir(root);
    const auto key = scoped_key(1, "0.6/khr");
    REQUIRE(key && !scoped_key(0, "0.6/khr") && key != scoped_key(2, "0.6/khr"));
    REQUIRE(key != scoped_key(1, "0.6/nv2") && key != scoped_key(1, "1.7/khr"));
    REQUIRE(!validate_feature(nullptr, key, "sample", simulate).cached);
    REQUIRE(validate_feature(nullptr, key, "sample", simulate).cached && calls == 1);
    response = VulkanCheck::Mismatch;
    REQUIRE(validate_feature(nullptr, key, "talker", simulate).result == VulkanCheck::Mismatch);
    REQUIRE(validate_feature(nullptr, key, "talker", simulate).cached && calls == 3);
    REQUIRE(read_result(key, "sample") == 1 && read_result(key, "talker") == -1);
    REQUIRE(!read_result(key + 1, "talker"));
    REQUIRE(!set_vk_preference("0000000000000000", "talker", "off"));
    REQUIRE(!set_vk_preference("0000000000000001", "matrix", "off"));
    REQUIRE(!set_vk_preference("0000000000000001", "talker", "on"));
    save_result(1, "talker", -1);
    REQUIRE(set_vk_preference("0000000000000001", "talker", "off"));
    REQUIRE(read_result(1, "perf-talker") == -1 && !read_result(1, "perf-sample"));
    REQUIRE(set_vk_preference("0000000000000001", "talker", "reset"));
    REQUIRE(read_result(1, "perf-talker") == 1 && read_result(1, "talker") == -1);
    calls = 0;
    REQUIRE(validate_feature(nullptr, key, "unstable", unstable).result == VulkanCheck::Unavailable);
    REQUIRE(calls == 2 && !read_result(key, "unstable"));
    for (auto failure : {VulkanCheck::Unavailable, VulkanCheck::BackendError}) {
        response = failure;
        calls = 0;
        REQUIRE(validate_feature(nullptr, key, "transient", simulate).result == failure);
        REQUIRE(calls == 1 && !read_result(key, "transient"));
    }
    variable("QWEN3_TTS_VK_FAST", "1");
    save_result(key, "talker", 1);
    REQUIRE(!read_result(key, "talker"));
    variable("QWEN3_TTS_VK_FAST", "");
    REQUIRE(read_result(key, "talker") == -1);
    const auto file = record(key, "sample").path;
    {
        const ggml_vk_cache::writer_lock lock(fs::path(file).concat(".lock"));
        REQUIRE(lock.acquired());
        save_result(key, "sample", -1);
        REQUIRE(read_result(key, "sample") == 1);
    }
    std::ofstream(file, std::ios::binary | std::ios::app).put('x');
    REQUIRE(!read_result(key, "sample"));
    fs::resize_file(file, 2);
    REQUIRE(!read_result(key, "sample"));
    save_result(key, "sample", 1);
    REQUIRE(read_result(key, "sample") == 1);
    cache_dir(file);
    response = VulkanCheck::Pass;
    REQUIRE(validate_feature(nullptr, key, "sample", simulate).result == VulkanCheck::Pass);
    REQUIRE(!read_result(key, "sample"));
    fs::remove_all(root);
    return 0;
}
