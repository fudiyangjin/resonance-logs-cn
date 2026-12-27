#pragma once

#include "ggml-vulkan-pipeline-cache.hpp"

namespace ggml_vk_tts {

// tts_sample.comp uses 32-bit shared integers, floats and one workgroup.
// In particular, this shader needs neither cooperative matrices nor a
// specific subgroup width. Keep this in sync with its shared declarations.
constexpr uint32_t sample_shared_bytes = (128 * 17 + 256 + 16 + 4 + 256) * 4;

inline bool supports_sample(const VkPhysicalDeviceLimits & limits) {
    return limits.maxComputeWorkGroupSize[0] >= 128 &&
           limits.maxComputeWorkGroupInvocations >= 128 &&
           limits.maxComputeSharedMemorySize >= sample_shared_bytes &&
           limits.maxPerStageDescriptorStorageBuffers >= 3 &&
           limits.maxDescriptorSetStorageBuffers >= 3 &&
           limits.maxStorageBufferRange >= 2048 * sizeof(float) &&
           limits.maxPushConstantsSize >= 2 * sizeof(uint32_t);
}

// Both graphs use get_rows, and the Predictor also uses concat. These
// shaders have a fixed local size independent of the sampling kernel.
inline bool supports_graph(const VkPhysicalDeviceLimits & limits) {
    return limits.maxComputeWorkGroupSize[0] >= 512 &&
           limits.maxComputeWorkGroupInvocations >= 512;
}

// The cache may veto an available layout. It can never make an unsupported
// layout available. Only override NV2 when both KHR accumulators match.
struct matrix_options {
    bool khr;
    bool nv2;
};

inline matrix_options select_matrix(matrix_options supported, bool matching_accumulators,
                                    bool prefer_khr, int khr_result, int nv2_result) {
    if (khr_result < 0) supported.khr = false;
    if (nv2_result < 0) supported.nv2 = false;
    if (prefer_khr && supported.khr && matching_accumulators) supported.nv2 = false;
    return supported;
}

// Keep policy entries distinct across physical adapters, drivers, shader
// builds and capability changes. The chosen layout is deliberately excluded
// so a failed layout can be avoided when the next process selects one.
inline uint64_t identity(const VkPhysicalDeviceProperties & props,
                         const VkPhysicalDeviceVulkan11Properties & vk11,
                         const std::string & build, uint64_t capabilities) {
    constexpr uint8_t empty[VK_UUID_SIZE] = {};
    if (std::memcmp(vk11.deviceUUID, empty, VK_UUID_SIZE) == 0) return 0;
    using ggml_vk_cache::checksum;
    const uint64_t fields[] = {
        1, // Identity schema.
        checksum(vk11.deviceUUID, VK_UUID_SIZE),
        checksum(vk11.driverUUID, VK_UUID_SIZE),
        checksum(props.pipelineCacheUUID, VK_UUID_SIZE),
        props.vendorID, props.deviceID, props.apiVersion, props.driverVersion,
        props.limits.maxComputeWorkGroupSize[0], props.limits.maxComputeWorkGroupInvocations,
        props.limits.maxComputeSharedMemorySize, props.limits.minStorageBufferOffsetAlignment,
        props.limits.maxStorageBufferRange, vk11.subgroupSize,
        checksum(build.data(), build.size()), capabilities,
    };
    return checksum(fields, sizeof(fields));
}

} // namespace ggml_vk_tts
