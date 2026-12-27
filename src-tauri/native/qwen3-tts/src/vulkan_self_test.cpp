#include "vulkan_self_test.h"
#include "sampling_defaults.h"

#include "ggml-cpp.h"
#include "ggml-vulkan.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <limits>

namespace qwen3_tts {
namespace {

// Isolate scratch buffers from the model's allocator, scheduler and KV caches.
struct CheckGraph {
    static constexpr int capacity = 128;
    ggml_context_ptr context;
    ggml_cgraph * graph = nullptr;
    ggml_gallocr_ptr allocator;

    explicit CheckGraph(ggml_backend_t backend) {
        if (!backend || !ggml_backend_is_vk(backend)) return;
        const size_t size = ggml_graph_overhead_custom(capacity, false) + capacity * ggml_tensor_overhead();
        context.reset(ggml_init({size, nullptr, true}));
        if (context) graph = ggml_new_graph_custom(context.get(), capacity, false);
    }

    bool prepare(ggml_backend_t backend, ggml_tensor * output) {
        ggml_set_output(output);
        ggml_build_forward_expand(graph, output);
        for (int i = 0; i < ggml_graph_n_nodes(graph); ++i) {
            if (!ggml_backend_supports_op(backend, ggml_graph_node(graph, i))) return false;
        }
        allocator.reset(ggml_gallocr_new(ggml_backend_get_default_buffer_type(backend)));
        return allocator && ggml_gallocr_alloc_graph(allocator.get(), graph);
    }

    template<class T, size_t N>
    VulkanCheck compare(ggml_backend_t backend, ggml_tensor * output, const std::array<T, N> & expected) {
        if (ggml_nbytes(output) != sizeof(T) * N) return VulkanCheck::Unavailable;
        // Synchronous even on error. Never attempt a second submit after failure.
        if (ggml_backend_graph_compute(backend, graph) != GGML_STATUS_SUCCESS) return VulkanCheck::BackendError;
        std::array<T, N> actual;
        ggml_backend_tensor_get(output, actual.data(), 0, sizeof(T) * N);
        return actual == expected ? VulkanCheck::Pass : VulkanCheck::Mismatch;
    }
};

} // namespace

VulkanCheck check_vk_sampling(ggml_backend_t backend) {
    CheckGraph check(backend);
    auto * ctx = check.context.get();
    if (!ctx) return VulkanCheck::Unavailable;
    constexpr int vocab = 2048, heads = 15;
    auto * scores = ggml_new_tensor_1d(ctx, GGML_TYPE_F32, vocab);
    auto * draws = ggml_new_tensor_1d(ctx, GGML_TYPE_F32, heads);
    auto * table = ggml_new_tensor_2d(ctx, GGML_TYPE_F16, heads, vocab);
    ggml_set_input(scores);
    ggml_set_input(draws);
    ggml_set_input(table);
    ggml_set_output(table); // Constant across executions of this graph.

    // The sampled token selects the next head's draw directly on the GPU.
    auto * first = ggml_backend_vk_tts_sample(ctx, scores, draws, 0);
    if (!first) return VulkanCheck::Unavailable;
    auto * next = ggml_get_rows(ctx, table, ggml_view_1d(ctx, first, 1, 0));
    auto * last = ggml_backend_vk_tts_sample(ctx, scores, next, heads - 1);
    if (!last) return VulkanCheck::Unavailable;
    auto * output = ggml_concat(ctx, first, last, 0);
    if (!check.prepare(backend, output)) return VulkanCheck::Unavailable;

    std::array<ggml_fp16_t, vocab * heads> lookup{};
    lookup.back() = ggml_fp32_to_fp16(0.25f);
    ggml_backend_tensor_set(table, lookup.data(), 0, sizeof(lookup));
    std::array<float, vocab> logits;
    std::array<float, heads> uniforms{};
    auto run = [&](float draw, const std::array<int32_t, 4> & expected) {
        uniforms[0] = draw;
        ggml_backend_tensor_set(scores, logits.data(), 0, sizeof(logits));
        ggml_backend_tensor_set(draws, uniforms.data(), 0, sizeof(uniforms));
        return check.compare(backend, output, expected);
    };
    // K-1 double weights followed by a tie at the cutoff, including the last
    // ID. Draw halfway through that last weight. Its lookup draws at 1/4.
    constexpr int high = kDefaultTopK - 1;
    constexpr int tied = std::min(heads, vocab - high);
    constexpr int mass = 2 * high + tied;
    constexpr int quarter = mass / 4;
    constexpr int second = quarter < 2 * high ? quarter / 2 : quarter - high;
    logits.fill(-1.0f);
    std::fill_n(logits.begin(), high, kDefaultTemperature * std::log(2.0f));
    std::fill_n(logits.begin() + high, tied - 1, 0.0f);
    logits.back() = -0.0f;
    auto valid = [&] { return run(1.0f - 0.5f / mass, {vocab - 1, 0, second, 0}); };
    auto result = valid();
    if (result != VulkanCheck::Pass) return result;
    result = run(1.0f, {0, 1, 0, 0});
    if (result != VulkanCheck::Pass) return result;
    const float saved = logits[123];
    logits[123] = std::numeric_limits<float>::quiet_NaN();
    result = run(0.5f, {0, 1, 0, 1});
    if (result != VulkanCheck::Pass) return result;
    logits[123] = saved;
    result = valid();
    if (result != VulkanCheck::Pass) return result;
    logits.fill(0.0f);
    result = run(1024.5f / vocab, {1024, 0, 0, 0});
    if (result != VulkanCheck::Pass) return result;
    logits[77] = 100.0f;
    return run(0.75f, {77, 0, 77, 0});
}

VulkanCheck check_vk_talker(ggml_backend_t backend) {
    CheckGraph check(backend);
    auto * ctx = check.context.get();
    if (!ctx) return VulkanCheck::Unavailable;
    constexpr size_t books = 16;
    const size_t stride = std::max<size_t>(1, ggml_backend_get_alignment(backend) / sizeof(int32_t));
    // Vulkan's minStorageBufferOffsetAlignment is at most 256 bytes.
    std::array<int32_t, books * 64> ids{};
    if (stride > ids.size() / books) return VulkanCheck::Unavailable;
    auto * codes = ggml_new_tensor_1d(ctx, GGML_TYPE_I32, books * stride);
    auto * table = ggml_new_tensor_2d(ctx, GGML_TYPE_F16, books, books + 1);
    ggml_set_input(codes);
    ggml_set_input(table);
    // Each aligned index contributes to one distinct output component.
    // Unaligned or stale reads of zero padding would select the silent row.
    std::array<ggml_fp16_t, books * (books + 1)> rows{};
    std::array<float, books> expected{};
    ggml_tensor * sum = nullptr;
    for (size_t i = 0; i < books; ++i) {
        ids[i * stride] = int32_t(i + 1);
        expected[i] = float(i + 1);
        rows[(i + 1) * books + i] = ggml_fp32_to_fp16(expected[i]);
        auto * id = ggml_view_1d(ctx, codes, 1, i * stride * sizeof(int32_t));
        auto * row = ggml_get_rows(ctx, table, id);
        sum = sum ? ggml_add(ctx, sum, row) : row;
    }
    if (!check.prepare(backend, sum)) return VulkanCheck::Unavailable;
    ggml_backend_tensor_set(codes, ids.data(), 0, ggml_nbytes(codes));
    ggml_backend_tensor_set(table, rows.data(), 0, sizeof(rows));
    return check.compare(backend, sum, expected);
}

static VulkanCheck check_matrix_precision(ggml_backend_t backend, ggml_prec precision) {
    CheckGraph check(backend);
    auto * ctx = check.context.get();
    if (!ctx) return VulkanCheck::Unavailable;
    // More than eight columns exercises matrix multiplication instead of
    // GGML's matrix-vector path. Small integers keep both accumulator types exact.
    constexpr int n = 32;
    auto * weights = ggml_new_tensor_2d(ctx, GGML_TYPE_F16, n, n);
    auto * input = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, n, n);
    ggml_set_input(weights);
    ggml_set_input(input);
    auto * output = ggml_mul_mat(ctx, weights, input);
    ggml_mul_mat_set_prec(output, precision);
    if (!check.prepare(backend, output)) return VulkanCheck::Unavailable;
    std::array<ggml_fp16_t, n * n> a;
    std::array<float, n * n> b, expected{};
    for (int i = 0; i < n * n; ++i) {
        a[i] = ggml_fp32_to_fp16(float(i % 7 - 3));
        b[i] = float(i % 11 - 5);
    }
    for (int j = 0; j < n; ++j) {
        for (int i = 0; i < n; ++i) {
            for (int k = 0; k < n; ++k) {
                expected[j * n + i] += ggml_fp16_to_fp32(a[i * n + k]) * b[j * n + k];
            }
        }
    }
    ggml_backend_tensor_set(weights, a.data(), 0, sizeof(a));
    ggml_backend_tensor_set(input, b.data(), 0, sizeof(b));
    return check.compare(backend, output, expected);
}

VulkanCheck check_vk_matrix(ggml_backend_t backend) {
    auto result = check_matrix_precision(backend, GGML_PREC_DEFAULT);
    return result == VulkanCheck::Pass ? check_matrix_precision(backend, GGML_PREC_F32) : result;
}

} // namespace qwen3_tts
