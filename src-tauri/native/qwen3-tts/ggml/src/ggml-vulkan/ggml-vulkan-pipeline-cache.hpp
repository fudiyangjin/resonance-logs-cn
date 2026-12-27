#pragma once

// The cache belongs to the Vulkan device, not to a graph or a backend
// context. Use the C API for fallible, bounded cache operations.
#include <atomic>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <cstring>
#include <cstdlib>
#include <cstdint>
#include <cstdio>
#include <mutex>
#include <shared_mutex>
#include <string>
#include <vector>
#include <vulkan/vulkan_core.h>

#if defined(_WIN32)
#include <windows.h>
#else
#include <fcntl.h>
#include <sys/file.h>
#include <unistd.h>
#endif

namespace ggml_vk_cache {

namespace fs = std::filesystem;

inline bool enabled(const char * key, bool default_value = false) {
    const char * value = std::getenv(key);
    return value ? *value && std::strcmp(value, "0") != 0 : default_value;
}

inline int64_t now_us() {
    return std::chrono::duration_cast<std::chrono::microseconds>(
            std::chrono::steady_clock::now().time_since_epoch()).count();
}

// Bump the schema for local shader variants not reflected by ggml_commit().
constexpr uint32_t schema = 1;
constexpr size_t limit = 64 * 1024 * 1024;
constexpr size_t header_size = sizeof(VkPipelineCacheHeaderVersionOne);

struct file_header {
    uint32_t version;
    uint32_t size;
    uint64_t key;
    uint64_t checksum;
};

// Detect incomplete or corrupted files before passing opaque data to the driver.
inline uint64_t checksum(const void * data, size_t size) {
    uint64_t value = 14695981039346656037ULL;
    const auto * bytes = static_cast<const unsigned char *>(data);
    for (size_t i = 0; i < size; ++i) {
        value = (value ^ bytes[i]) * 1099511628211ULL;
    }
    return value;
}

inline bool compatible(const std::vector<uint8_t> & blob, const VkPhysicalDeviceProperties & props) {
    if (blob.size() <= header_size || blob.size() > limit) return false;
    VkPipelineCacheHeaderVersionOne h;
    std::memcpy(&h, blob.data(), sizeof(h));
    return h.headerSize == header_size && h.headerVersion == VK_PIPELINE_CACHE_HEADER_VERSION_ONE &&
           h.vendorID == props.vendorID && h.deviceID == props.deviceID &&
           std::memcmp(h.pipelineCacheUUID, props.pipelineCacheUUID, VK_UUID_SIZE) == 0;
}

inline fs::path directory() {
#ifdef _WIN32
    if (const auto * override_path = _wgetenv(L"GGML_VK_PIPELINE_CACHE_DIR")) return override_path;
    if (const auto * root = _wgetenv(L"LOCALAPPDATA")) {
        return fs::path(root) / L"ResonanceLogs" / L"qwen3-tts" / L"vk-cache";
    }
#else
    if (const auto * override_path = std::getenv("GGML_VK_PIPELINE_CACHE_DIR")) return override_path;
    if (const auto * root = std::getenv("XDG_CACHE_HOME")) return fs::path(root) / "resonance-logs/qwen3-tts/vk-cache";
    if (const auto * home = std::getenv("HOME")) return fs::path(home) / ".cache/resonance-logs/qwen3-tts/vk-cache";
#endif
    return {};
}

// Contending processes may still read the atomically published snapshot.
// Never block a synthesis job waiting for a writer.
struct writer_lock {
    writer_lock(const writer_lock &) = delete;
    writer_lock & operator=(const writer_lock &) = delete;
#ifdef _WIN32
    HANDLE file;
    explicit writer_lock(const fs::path & path) :
        file(CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, OPEN_ALWAYS,
                         FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OPEN_REPARSE_POINT, nullptr)) {}
    bool acquired() const { return file != INVALID_HANDLE_VALUE; }
    ~writer_lock() { if (acquired()) CloseHandle(file); }
#else
    int file;
    explicit writer_lock(const fs::path & path) :
        file(open(path.c_str(), O_CREAT | O_RDWR | O_CLOEXEC | O_NOFOLLOW, 0600)) {
        if (file >= 0 && flock(file, LOCK_EX | LOCK_NB) != 0) {
            close(file);
            file = -1;
        }
    }
    bool acquired() const { return file >= 0; }
    ~writer_lock() { if (acquired()) close(file); }
#endif
};

struct store {
    fs::path path;
    uint64_t key = 0;
    uint64_t previous = 0;
    fs::file_time_type revision{};

    void locate(const VkPhysicalDeviceProperties & props, const std::string & build, unsigned int options) {
        const fs::path root = directory();
        if (!root.is_absolute()) return;
        std::string identity = std::to_string(schema) + "-" + build + "-" +
                std::to_string(props.vendorID) + "-" + std::to_string(props.deviceID) + "-" +
                std::to_string(props.driverVersion) + "-" + std::to_string(options);
        identity.append(reinterpret_cast<const char *>(props.pipelineCacheUUID), VK_UUID_SIZE);
        key = checksum(identity.data(), identity.size());
        path = root / ("pipeline-" + std::to_string(key) + ".bin");
        std::error_code ec;
        revision = fs::last_write_time(path, ec);
    }

    bool read(std::vector<uint8_t> & data, const VkPhysicalDeviceProperties & props) {
        if (path.empty() || !fs::is_regular_file(fs::symlink_status(path))) return false;
        std::ifstream input(path, std::ios::binary | std::ios::ate);
        const std::streamoff bytes = input.tellg();
        if (bytes <= std::streamoff(sizeof(file_header) + header_size) ||
            bytes > std::streamoff(sizeof(file_header) + limit)) return false;
        file_header h{};
        input.seekg(0);
        if (!input.read(reinterpret_cast<char *>(&h), sizeof(h)) || h.version != schema ||
                h.key != key || h.size != size_t(bytes) - sizeof(h)) return false;
        std::vector<uint8_t> blob(h.size);
        if (!input.read(reinterpret_cast<char *>(blob.data()), h.size) || !compatible(blob, props) ||
                checksum(blob.data(), blob.size()) != h.checksum) return false;
        previous = h.checksum;
        data.swap(blob);
        return true;
    }

    const char * write(const std::vector<uint8_t> & data) {
        const uint64_t hash = checksum(data.data(), data.size());
        if (previous == hash) return "unchanged";
        fs::create_directories(path.parent_path());
        const writer_lock lock(fs::path(path).concat(".lock"));
        if (!lock.acquired()) return "busy";
        std::error_code ec;
        if (fs::last_write_time(path, ec) != revision) return "superseded";
        const fs::path tmp = fs::path(path).concat(".tmp");
        // Only the lock holder can stage a snapshot. Exclusive creation
        // prevents following a leftover link, even if it races creation.
        if (fs::is_regular_file(fs::symlink_status(tmp))) fs::remove(tmp);
        const file_header h{schema, uint32_t(data.size()), key, hash};
#ifdef _WIN32
        auto * output = _wfopen(tmp.c_str(), L"wbx");
#else
        auto * output = std::fopen(tmp.c_str(), "wbx");
#endif
        if (!output) return "busy";
        const bool written = std::fwrite(&h, sizeof(h), 1, output) == 1 &&
                             std::fwrite(data.data(), data.size(), 1, output) == 1;
        const bool closed = std::fclose(output) == 0;
        if (written && closed) fs::rename(tmp, path, ec);
        if (!written || !closed || ec) {
            fs::remove(tmp, ec);
            return "write_failed";
        }
        revision = fs::last_write_time(path, ec);
        previous = hash;
        return "saved";
    }
};

struct cache {
    bool timing = enabled("GGML_VK_PIPELINE_TIMING");
    bool feedback = false;
    // The default Vulkan cache is internally synchronized for parallel
    // pipeline creation. Only snapshotting needs exclusive access.
    std::shared_mutex gate;
    VkPipelineCache handle = VK_NULL_HANDLE;
    std::once_flag initialized;
    store disk;
    std::atomic<bool> dirty{false};
    std::atomic<bool> rejected{false};
    std::atomic<uint32_t> count{0}, hits{0}, valid{0};
    std::atomic<int64_t> create_us{0}, module_us{0}, stats_us{0};

    void initialize(VkDevice device, const VkPhysicalDeviceProperties & props, const char * build,
                    unsigned int options) noexcept {
        const int64_t start = timing ? now_us() : 0;
        const char * status = "disabled";
        if (enabled("GGML_VK_PIPELINE_CACHE", true)) {
            std::vector<uint8_t> data;
            try {
                disk.locate(props, build, options);
                status = disk.read(data, props) ? "loaded" : "empty";
            } catch (...) {
                status = "read_failed";
            }
            VkPipelineCacheCreateInfo info{};
            info.sType = VK_STRUCTURE_TYPE_PIPELINE_CACHE_CREATE_INFO;
            info.initialDataSize = data.size();
            info.pInitialData = data.empty() ? nullptr : data.data();
            VkResult result = vkCreatePipelineCache(device, &info, nullptr, &handle);
            if (result != VK_SUCCESS && !data.empty()) {
                status = "discarded";
                info.initialDataSize = 0;
                info.pInitialData = nullptr;
                result = vkCreatePipelineCache(device, &info, nullptr, &handle);
            }
            if (result != VK_SUCCESS) {
                status = "unavailable";
                handle = VK_NULL_HANDLE;
            }
        }
        if (timing) std::fprintf(stderr, "GGML_VK_CACHE load=%s key=%llu elapsed_us=%lld feedback=%d\n",
                status, (unsigned long long)disk.key, (long long)(now_us() - start), int(feedback));
    }

    const char * snapshot(VkDevice device, const VkPhysicalDeviceProperties & props, size_t & bytes) {
        if (rejected) return "rejected";
        if (!handle || disk.path.empty()) return "disabled";
        if (vkGetPipelineCacheData(device, handle, &bytes, nullptr) != VK_SUCCESS) return "size_failed";
        if (bytes <= header_size || bytes > limit) return "empty_or_oversized";
        std::vector<uint8_t> data(bytes);
        if (vkGetPipelineCacheData(device, handle, &bytes, data.data()) != VK_SUCCESS) return "incomplete";
        data.resize(bytes);
        if (!compatible(data, props)) return "invalid";
        return disk.write(data);
    }

    void flush(VkDevice device, const VkPhysicalDeviceProperties & props) noexcept {
        std::unique_lock<std::shared_mutex> lock(gate);
        if (!dirty.exchange(false)) return;
        const int64_t start = timing ? now_us() : 0;
        size_t bytes = 0;
        const char * status;
        try { status = snapshot(device, props, bytes); }
        catch (...) { status = "write_failed"; }
        if (timing) std::fprintf(stderr,
                "GGML_VK_CACHE save=%s bytes=%zu elapsed_us=%lld pipelines=%u feedback_valid=%u app_hits=%u module_us=%lld create_us=%lld stats_us=%lld\n",
                status, bytes, (long long)(now_us() - start), count.load(), valid.load(), hits.load(),
                (long long)module_us.load(), (long long)create_us.load(), (long long)stats_us.load());
    }
};

} // namespace ggml_vk_cache
