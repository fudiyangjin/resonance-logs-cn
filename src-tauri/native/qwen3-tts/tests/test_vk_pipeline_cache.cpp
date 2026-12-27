#include "../ggml/src/ggml-vulkan/ggml-vulkan-pipeline-cache.hpp"
#include "../ggml/src/ggml-vulkan/ggml-vulkan-tts-policy.hpp"
#include "test_require.h"

using namespace ggml_vk_cache;

static int test_tts_policy() {
    using namespace ggml_vk_tts;
    VkPhysicalDeviceLimits limits{};
    limits.maxComputeWorkGroupSize[0] = limits.maxComputeWorkGroupInvocations = 128;
    limits.maxComputeSharedMemorySize = 10832;
    limits.maxPerStageDescriptorStorageBuffers = limits.maxDescriptorSetStorageBuffers = 3;
    limits.maxStorageBufferRange = 8192;
    limits.maxPushConstantsSize = 8;
    REQUIRE(supports_sample(limits) && !supports_graph(limits));
    limits.maxComputeWorkGroupSize[0] = 127;
    REQUIRE(!supports_sample(limits));
    limits.maxComputeWorkGroupSize[0] = 512;
    REQUIRE(!supports_graph(limits));
    limits.maxComputeWorkGroupInvocations = 512;
    REQUIRE(supports_graph(limits) && supports_sample(limits));
    limits.maxComputeSharedMemorySize--;
    REQUIRE(!supports_sample(limits) && supports_graph(limits));
    limits.maxComputeSharedMemorySize++;
    limits.maxPerStageDescriptorStorageBuffers--;
    REQUIRE(!supports_sample(limits));

    // KHR preference requires both accumulators. A cached success must
    // never resurrect unsupported features, and each veto is independent.
    const matrix_options both{true, true};
    REQUIRE(!select_matrix(both, true, true, 0, 0).nv2);
    REQUIRE(select_matrix(both, false, true, 0, 0).nv2);
    REQUIRE(select_matrix(both, true, false, 0, 0).nv2);
    const auto nv2_only = select_matrix(both, true, true, -1, 0);
    REQUIRE(nv2_only.nv2 && !nv2_only.khr);
    const auto khr_only = select_matrix(both, true, false, 1, -1);
    REQUIRE(!khr_only.nv2 && khr_only.khr);
    const auto neither = select_matrix(both, true, true, -1, -1);
    REQUIRE(!neither.khr && !neither.nv2);
    const auto unsupported = select_matrix({false, false}, true, true, 1, 1);
    REQUIRE(!unsupported.khr && !unsupported.nv2);

    VkPhysicalDeviceProperties device{};
    VkPhysicalDeviceVulkan11Properties vk11{};
    REQUIRE(ggml_vk_tts::identity(device, vk11, "build", 1) == 0);
    vk11.deviceUUID[0] = 1;
    const auto key = ggml_vk_tts::identity(device, vk11, "build", 1);
    REQUIRE(key != 0 && key == ggml_vk_tts::identity(device, vk11, "build", 1));
    REQUIRE(key != ggml_vk_tts::identity(device, vk11, "new", 1));
    REQUIRE(key != ggml_vk_tts::identity(device, vk11, "build", 2));
    vk11.deviceUUID[0]++;
    REQUIRE(key != ggml_vk_tts::identity(device, vk11, "build", 1));
    vk11.deviceUUID[0]--;
    vk11.driverUUID[0]++;
    REQUIRE(key != ggml_vk_tts::identity(device, vk11, "build", 1));
    vk11.driverUUID[0]--;
    device.driverVersion++;
    REQUIRE(key != ggml_vk_tts::identity(device, vk11, "build", 1));
    return 0;
}

int main() {
    REQUIRE(test_tts_policy() == 0);
#ifdef _WIN32
    const auto pid = GetCurrentProcessId();
#else
    const auto pid = getpid();
#endif
    const auto root = fs::temp_directory_path() /
        fs::u8path(u8"q3-缓存-" + std::to_string(pid) + "-" + std::to_string(now_us()));
#ifdef _WIN32
    REQUIRE(_wputenv_s(L"GGML_VK_PIPELINE_CACHE_DIR", root.c_str()) == 0);
#else
    REQUIRE(setenv("GGML_VK_PIPELINE_CACHE_DIR", root.c_str(), 1) == 0);
#endif
    VkPhysicalDeviceProperties props{};
    props.driverVersion = 1;
    props.vendorID = 7;
    props.deviceID = 13;
    props.pipelineCacheUUID[0] = 23;
    VkPipelineCacheHeaderVersionOne h{};
    h.headerSize = sizeof(h);
    h.headerVersion = VK_PIPELINE_CACHE_HEADER_VERSION_ONE;
    h.vendorID = props.vendorID;
    h.deviceID = props.deviceID;
    std::memcpy(h.pipelineCacheUUID, props.pipelineCacheUUID, VK_UUID_SIZE);
    std::vector<uint8_t> blob(sizeof(h) + 8, 42), loaded;
    std::memcpy(blob.data(), &h, sizeof(h));

    store first;
    first.locate(props, "build", 3);
    REQUIRE(first.path.parent_path() == root);
    REQUIRE(!first.read(loaded, props));
    REQUIRE(!fs::exists(root));
    auto stale = first;
    REQUIRE(std::string(first.write(blob)) == "saved");
    REQUIRE(std::string(first.write(blob)) == "unchanged");
    REQUIRE(std::string(stale.write(blob)) == "superseded");
    REQUIRE(first.read(loaded, props) && loaded == blob);
    auto other = props;
    other.pipelineCacheUUID[0]++;
    REQUIRE(!first.read(loaded, other));
    other = props;
    other.deviceID++;
    REQUIRE(!first.read(loaded, other));
    other = props;
    other.driverVersion++;
    store mismatch;
    mismatch.locate(other, "build", 3);
    REQUIRE(mismatch.path != first.path);
    mismatch.locate(props, "different", 3);
    REQUIRE(mismatch.path != first.path);
    mismatch.locate(props, "build", 1);
    REQUIRE(mismatch.path != first.path);

    const auto lockfile = fs::path(first.path).concat(".lock");
    blob.back()++;
    {
        const writer_lock guard(lockfile);
        REQUIRE(guard.acquired());
        REQUIRE(std::string(first.write(blob)) == "busy");
    }
    REQUIRE(std::string(first.write(blob)) == "saved");
    REQUIRE(first.read(loaded, props) && loaded == blob);
    REQUIRE(!fs::exists(fs::path(first.path).concat(".tmp")));
    {
        std::fstream corrupt(first.path, std::ios::binary | std::ios::in | std::ios::out);
        corrupt.seekp(-1, std::ios::end);
        corrupt.put(0);
        REQUIRE(corrupt.good());
    }
    REQUIRE(!first.read(loaded, props));
    fs::resize_file(first.path, sizeof(file_header) - 1);
    REQUIRE(!first.read(loaded, props));
    fs::remove(first.path);
    fs::remove(lockfile);
    REQUIRE(fs::remove(root));
    return 0;
}
