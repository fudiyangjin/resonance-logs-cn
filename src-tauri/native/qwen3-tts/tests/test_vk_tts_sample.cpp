#include "ggml-cpp.h"
#include "ggml-vulkan.h"
#include "gguf_loader.h"
#include "sampling_defaults.h"
#include "test_require.h"
#include "vulkan_self_test.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <functional>
#include <limits>

namespace {
using qwen3_tts::kDefaultTemperature;
using qwen3_tts::kDefaultTopK;
constexpr int vocab = 2048;
constexpr int heads = 15;
using Scores = std::array<float, vocab>;
using Draws = std::array<float, heads>;
using Result = std::array<int32_t, heads * 2>;

// Same input/output signatures as the sampler, without its private marker.
void unrelated(ggml_tensor *, int, int, void *) {}

// The reference uses a full sort and double precision, independent of the
// shader's radix selection and tree reduction. Ties can expand the support.
std::array<double, vocab> probabilities(const Scores & logits) {
    auto sorted = logits;
    std::sort(sorted.begin(), sorted.end(), std::greater<float>());
    std::array<double, vocab> p{};
    double sum = 0;
    for (int i = 0; i < vocab; ++i) {
        if (logits[i] >= sorted[kDefaultTopK - 1]) {
            p[i] = std::exp((double(logits[i]) - sorted[0]) / kDefaultTemperature);
            sum += p[i];
        }
    }
    for (auto & x : p) x /= sum;
    return p;
}
} // namespace

int main() {
    using namespace qwen3_tts;
    REQUIRE(check_vk_sampling(nullptr) == VulkanCheck::Unavailable);
    REQUIRE(check_vk_talker(nullptr) == VulkanCheck::Unavailable);
    REQUIRE(check_vk_matrix(nullptr) == VulkanCheck::Unavailable);
    std::string device, backend_error;
    if (!configure_backend(BackendKind::Vulkan, device, backend_error)) {
        std::fprintf(stderr, "Failed to select Vulkan device: %s\n", backend_error.c_str());
        return 1;
    }
    std::unique_ptr<ggml_backend, decltype(&release_preferred_backend)> vk(
        init_preferred_backend("Vulkan self-test", &backend_error), release_preferred_backend);
    REQUIRE(vk && ggml_backend_is_vk(vk.get()));
    ggml_vk_tts_caps caps{};
    REQUIRE(ggml_backend_vk_tts_caps(vk.get(), &caps));
    std::printf("backend=vulkan device=%s identity=%016llx matrix=%s\n", device.c_str(),
                (unsigned long long)caps.identity, caps.matrix);
    REQUIRE(check_vk_matrix(vk.get()) == VulkanCheck::Pass);
    if (caps.talker) REQUIRE(check_vk_talker(vk.get()) == VulkanCheck::Pass);
    if (!caps.sampling) {
        std::puts("Skipping Vulkan Predictor sampling: device limits do not permit the frame graph");
        return 0; // The forced Transformer test still requires actual execution.
    }
    REQUIRE(check_vk_sampling(vk.get()) == VulkanCheck::Pass);
    std::puts("Vulkan matrix, Talker and Predictor self-tests passed");

    ggml_context_ptr ctx(ggml_init({ggml_graph_overhead_custom(128, false) + 128 * ggml_tensor_overhead(), nullptr, true}));
    REQUIRE(ctx);
    auto * graph = ggml_new_graph_custom(ctx.get(), 128, false);
    auto * scores = ggml_new_tensor_1d(ctx.get(), GGML_TYPE_F32, vocab);
    auto * draws = ggml_new_tensor_1d(ctx.get(), GGML_TYPE_F32, heads);
    REQUIRE(!ggml_backend_vk_tts_sample(ctx.get(), scores, draws, -1));
    REQUIRE(!ggml_backend_vk_tts_sample(ctx.get(), scores, draws, heads));
    REQUIRE(!ggml_backend_vk_tts_sample(ctx.get(), draws, scores, 0));
    ggml_tensor * args[] = {scores, draws};
    auto * other = ggml_custom_4d(ctx.get(), GGML_TYPE_I32, 2, 1, 1, 1, args, 2, unrelated, 1, nullptr);
    REQUIRE(!ggml_backend_supports_op(vk.get(), other));

    // Exercise every head index, a single packed readback and a dependent
    // embedding lookup. Invalid samples must still be safe to use as indices.
    ggml_tensor * packed = nullptr;
    ggml_tensor * last = nullptr;
    for (int step = 0; step < heads; ++step) {
        last = ggml_backend_vk_tts_sample(ctx.get(), scores, draws, step);
        REQUIRE(last && ggml_backend_supports_op(vk.get(), last));
        packed = packed ? ggml_concat(ctx.get(), packed, last, 0) : last;
    }
    auto * index = ggml_view_1d(ctx.get(), last, 1, 0);
    auto * lookup = ggml_get_rows(ctx.get(), ggml_reshape_2d(ctx.get(), scores, 1, vocab), index);
    ggml_build_forward_expand(graph, packed);
    ggml_build_forward_expand(graph, lookup);
    ggml_backend_buffer_ptr buffer(ggml_backend_alloc_ctx_tensors(ctx.get(), vk.get()));
    REQUIRE(buffer);
    Scores logits{};
    Draws uniforms{};
    Result result{};
    auto run = [&]() {
        ggml_backend_tensor_set(scores, logits.data(), 0, sizeof(logits));
        ggml_backend_tensor_set(draws, uniforms.data(), 0, sizeof(uniforms));
        if (ggml_backend_graph_compute(vk.get(), graph) != GGML_STATUS_SUCCESS) return false;
        ggml_backend_tensor_get(packed, result.data(), 0, sizeof(result));
        float value;
        ggml_backend_tensor_get(lookup, &value, 0, sizeof(value));
        const int id = result[2 * (heads - 1)];
        return id >= 0 && id < vocab && value == logits[id];
    };

    // Tying all 2048 entries must cover the full vocabulary, including both
    // ends and the exact midpoint of the CDF.
    uniforms[1] = 0.5f;
    uniforms[heads - 1] = std::nextafter(1.0f, 0.0f);
    REQUIRE(run());
    REQUIRE(result[0] == 0 && result[2] == 1024 && result[2 * (heads - 1)] == 2047);
    const Result initial = result;
    const float inf = std::numeric_limits<float>::infinity();
    const float nan = std::numeric_limits<float>::quiet_NaN();
    for (float bad : {inf, -inf, nan}) {
        logits[123] = bad;
        REQUIRE(run());
        for (int i = 0; i < heads; ++i) REQUIRE(result[2 * i] == 0 && result[2 * i + 1] == 1);
    }
    logits[123] = 0.0f;
    REQUIRE(run() && result == initial);
    for (float bad : {inf, -inf, nan, -0.1f, 1.0f}) {
        uniforms[heads - 1] = bad;
        REQUIRE(run());
        REQUIRE(result[2 * (heads - 1)] == 0 && result.back() == 1);
        for (int i = 0; i < heads - 1; ++i) REQUIRE(result[2 * i + 1] == 0);
    }

    for (int test = 0; test < 3; ++test) {
        // Shuffle token positions to expose accidental sampling in score order.
        for (int i = 0; i < vocab; ++i) {
            const int id = (i * 137 + 17) % vocab;
            if (test == 0) logits[id] = -7.0f - i * 0.055f;
            if (test == 1) logits[id] = i < kDefaultTopK - 1 ? 0.125f :
                                        i < kDefaultTopK + 30 ? (i % 2 ? -0.0f : 0.0f) : -0.001f;
            if (test == 2) logits[id] = i < kDefaultTopK ? -1.0f : std::nextafter(-1.0f, -inf);
        }
        const auto expected = probabilities(logits);
        std::array<int, vocab> counts{};
        constexpr int samples = 256 * heads;
        int previous = -1;
        for (int n = 0; n < samples; n += heads) {
            for (int i = 0; i < heads; ++i) uniforms[i] = (n + i + 0.5f) / samples;
            REQUIRE(run());
            for (int i = 0; i < heads; ++i) {
                const int id = result[2 * i];
                REQUIRE(!result[2 * i + 1] && id >= 0 && id < vocab && expected[id] > 0);
                REQUIRE(id >= previous);
                ++counts[id];
                previous = id;
            }
        }
        // Stratified uniforms make this deterministic, with one-count CDF
        // discretization error plus a count of margin for F32 rounding.
        double error = 0.0, max_error = 0.0;
        for (int id = 0; id < vocab; ++id) {
            REQUIRE(std::abs(counts[id] - samples * expected[id]) <= 2);
            error += double(counts[id]) / samples - expected[id];
            max_error = std::max(max_error, std::abs(error));
        }
        std::printf("distribution=%d draws=%d max_cdf_error=%.8f\n", test, samples, max_error);
        REQUIRE(max_error <= 0.001);
    }
    std::puts("Vulkan Predictor sampling passed");
    return 0;
}
