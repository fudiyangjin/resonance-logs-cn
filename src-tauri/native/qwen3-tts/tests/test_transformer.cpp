#include "regression.h"
#include "tts_transformer.h"
#include "ggml-cpp.h"
#ifdef GGML_USE_VULKAN
#include "ggml-vulkan.h"
#endif

#include <algorithm>
#include <cstdlib>
#include <cstring>

namespace qwen3_tts {

using namespace regression;

struct TransformerRegression {
    // Isolate the affine projection from errors in the Talker and codebooks.
    // Run the actual two-row prefill and one-row continuation shapes.
    static void check_projection(const Fixtures & f, TTSTransformer & model) {
        const int width = f.talker_width();
        const int pred = model.get_config().code_pred_hidden_size;
        if (width == pred) {
            check(!model.model_.mtp_proj && !model.model_.mtp_bias, "unexpected 0.6B projection");
            return;
        }
        const auto input = f.read<float>("mtp_input.f32", 16 * width);
        const auto expected = f.read<float>("mtp_output.f32", 16 * pred);
        std::vector<float> actual(expected.size());
        auto * sched = model.state_.sched;
        for (int i = 0; i < 16;) {
            const int n = i == 0 ? 2 : 1;
            ggml_context_ptr ctx(ggml_init({ggml_graph_overhead() + 32 * ggml_tensor_overhead(), nullptr, true}));
            check(bool(ctx), "cannot allocate projection metadata");
            auto * graph = ggml_new_graph(ctx.get());
            auto * x = ggml_new_tensor_2d(ctx.get(), GGML_TYPE_F32, width, n);
            ggml_set_input(x);
            auto * y = model.project_predictor_input(ctx.get(), x);
            ggml_set_output(y);
            ggml_build_forward_expand(graph, y);
            check(ggml_backend_sched_alloc_graph(sched, graph), "cannot allocate projection graph");
            ggml_backend_tensor_set(x, input.data() + i * width, 0, ggml_nbytes(x));
            check(ggml_backend_sched_graph_compute(sched, graph) == GGML_STATUS_SUCCESS, "projection failed");
            ggml_backend_tensor_get(y, actual.data() + i * pred, 0, ggml_nbytes(y));
            ggml_backend_sched_reset(sched);
            i += n;
        }
        f.match("mtp projection", "prompt", actual, expected);
    }

    static void test(const Fixtures & f) {
        TTSTransformer model;
        require(model.load_model(f.model), model);
#ifdef GGML_USE_VULKAN
        require(model.validate_vulkan(""), model);
#endif
        const auto & cfg = model.get_config();
        const int width = f.talker_width();
        check(cfg.hidden_size == width && cfg.intermediate_size == 3 * width &&
              cfg.code_pred_hidden_size == 1024 && cfg.code_pred_intermediate_size == 3072 &&
              cfg.n_codebooks == 16 &&
              cfg.codec_vocab_size == 3072 && cfg.code_pred_vocab_size == 2048,
              "unexpected Base Talker or predictor shape");
        check_projection(f, model);
        const auto ids = f.ids("zh.ids", cfg.text_vocab_size);
        check(ids.size() > 8 && ids.size() < 512, "invalid token count");
        const auto speaker = f.read<float>("speaker.f32", width);
        std::vector<float> prefill, trailing, pad;
        require(model.build_prefill_graph(ids.data(), static_cast<int32_t>(ids.size()),
                                          speaker.data(), 2055, prefill, trailing, pad), model);
        constexpr int prefill_rows = 10;
        f.match("prefill", "prompt", prefill, f.read<float>("prefill.f32", prefill_rows * width));
        f.match("trailing", "prompt", trailing, f.read<float>("trailing.f32", (ids.size() - 8) * width));
        f.match("pad", "prompt", pad, f.read<float>("pad.f32", width));

        std::vector<float> hidden, logits;
        require(model.init_kv_cache(34), model);
        require(model.forward_prefill(prefill.data(), prefill_rows, 0, hidden, &logits), model);
        f.match("talker prefill", "talker", logits, f.read<float>("prefill_logits.f32", 3072));
        require(model.get_hidden_states(hidden), model);
        const auto reference_hidden = f.read<float>("hidden.f32", width);
        f.match("last hidden", "talker", hidden, reference_hidden);

        // Teacher force the same prefix at every head. A near tie in one
        // head must not change the inputs being tested at the next head.
        const auto codes = f.ids("frame.i32", 2048, 16);
        const auto expected = f.read<float>("predictor.f32", 15 * 2048);
#ifdef GGML_USE_VULKAN
        const bool device_sampling = model.device_sampling_;
        const char * fast = std::getenv("QWEN3_TTS_VK_FAST");
        const char * gpu = std::getenv("QWEN3_TTS_GPU_SAMPLING");
        if (ggml_backend_is_vk(model.state_.backend) && fast && std::strcmp(fast, "1") == 0 &&
            (!gpu || std::strcmp(gpu, "0") != 0)) {
            check(device_sampling, "explicitly requested Vulkan predictor is disabled");
        }
        std::printf("predictor_path=%s\n", device_sampling ? "vulkan-frame" : "per-head");
        const bool direct_talker = model.direct_talker_;
        const char * workspace = std::getenv("QWEN3_TTS_TALKER_WORKSPACE");
        if (ggml_backend_is_vk(model.state_.backend) && fast && std::strcmp(fast, "1") == 0 &&
            (!workspace || std::strcmp(workspace, "0") != 0)) {
            check(direct_talker, "explicitly requested Vulkan Talker is disabled");
        }
#endif
        const auto predict = [&](const std::vector<float> & state, const std::vector<int32_t> & frame) {
            std::vector<float> predicted;
            std::vector<int32_t> output;
            const auto before = model.rng_;
            require(model.predict_codes_autoregressive(state.data(), frame[0], output,
                                                        0.f, 0, frame.data() + 1, &predicted), model);
            check(model.rng_ == before, "forced prefix consumed a random draw");
#ifdef GGML_USE_VULKAN
            check(!device_sampling || (model.device_sampling_ && model.predictor_frame_),
                  "device predictor unexpectedly fell back");
#endif
            check(predicted.size() == expected.size(), "incomplete predictor logits");
            check(std::equal(output.begin(), output.end(), frame.begin() + 1, frame.end()),
                  "predictor did not follow the forced prefix");
            return predicted;
        };
        const auto match_heads = [&](const std::string & label, const std::vector<float> & predicted) {
            for (int head = 0; head < 15; ++head) {
                const int start = head * 2048;
                f.match(label + std::to_string(head + 1), "predictor",
                        {predicted.begin() + start, predicted.begin() + start + 2048},
                        {expected.begin() + start, expected.begin() + start + 2048});
            }
        };
        const auto first = predict(reference_hidden, codes);
        match_heads("predictor-", first);

        // Overwrite the predictor KV cache with a different state and prefix,
        // then replay A on the same model without a test-side reset.
        auto other_hidden = reference_hidden;
        for (float & value : other_hidden) value = -value;
        auto other_codes = codes;
        for (auto & code : other_codes) code = (code + 1) % cfg.code_pred_vocab_size;
        const auto other = predict(other_hidden, other_codes);
        check(other != first && std::all_of(other.begin(), other.end(), [](float x) { return std::isfinite(x); }),
              "invalid or stale predictor output for alternate prefix");
        match_heads("predictor-replay-", predict(reference_hidden, codes));

        // Replay free sampling on the same model, including an intervening
        // frame. Then use its actual prefix to check every dependent step.
        auto sample = [&](uint32_t seed, std::vector<float> * scores) {
            model.set_seed(seed);
            model.sampling_scratch_.clear();
            std::vector<int32_t> output;
            require(model.predict_codes_autoregressive(reference_hidden.data(), codes[0], output,
                                                       kDefaultTemperature, kDefaultTopK, nullptr, scores), model);
#ifdef GGML_USE_VULKAN
            check(!device_sampling || model.sampling_scratch_.empty(),
                  "default sampling unexpectedly used the CPU sampler");
#endif
            check(output.size() == 15 && std::all_of(output.begin(), output.end(),
                [](int32_t id) { return id >= 0 && id < 2048; }), "invalid predictor sample");
            return output;
        };
        std::vector<float> sampled_scores;
        const auto sampled = sample(42, &sampled_scores);
        check(sample(123, nullptr) != sampled, "predictor ignored random input");
        // A per-item override must bypass the frame shader without disabling it
        // for subsequent items. Greedy sampling must not advance the RNG.
        std::vector<float> custom_scores;
        std::vector<int32_t> custom_codes;
        const auto before_greedy = model.rng_;
        require(model.predict_codes_autoregressive(reference_hidden.data(), codes[0], custom_codes,
                                                    0.0f, kDefaultTopK, nullptr, &custom_scores), model);
        check(before_greedy == model.rng_, "greedy sampling consumed a random draw");
        check(custom_codes.size() == 15 && custom_scores.size() == expected.size(), "incomplete greedy scores");
        for (int i = 0; i < 15; ++i) {
            const auto start = custom_scores.begin() + i * cfg.code_pred_vocab_size;
            check(custom_codes[i] == std::max_element(start, start + cfg.code_pred_vocab_size) - start,
                  "greedy predictor did not select the highest logit");
        }
        model.sampling_scratch_.clear();
        require(model.predict_codes_autoregressive(reference_hidden.data(), codes[0], custom_codes,
                                                    kDefaultTemperature, 0, nullptr, &custom_scores), model);
        check(model.sampling_scratch_.size() == size_t(cfg.code_pred_vocab_size) &&
              std::count_if(model.sampling_scratch_.begin(), model.sampling_scratch_.end(),
                            [](float weight) { return weight > 0; }) > kDefaultTopK,
              "unrestricted request reused the top-k sampler");
        check(sample(42, nullptr) == sampled, "non-reproducible predictor sample");
#ifdef GGML_USE_VULKAN
        check(model.device_sampling_ == device_sampling, "device sampling fell back during replay");
        // Independently evaluate the same prefix on the per-head graph.
        model.device_sampling_ = false;
#endif
        std::vector<float> replay_scores;
        std::vector<int32_t> replay_codes;
        require(model.predict_codes_autoregressive(reference_hidden.data(), codes[0], replay_codes,
                                                    0.f, 0, sampled.data(), &replay_scores), model);
        check(sampled_scores.size() == expected.size() && replay_scores.size() == expected.size(),
              "incomplete free sampling scores");
        for (int i = 0; i < 15; ++i) {
            const auto start = 2048 * i;
            f.match("sampled-prefix-" + std::to_string(i + 1), "predictor",
                    {sampled_scores.begin()+start, sampled_scores.begin()+start+2048},
                    {replay_scores.begin()+start, replay_scores.begin()+start+2048});
        }

        require(model.forward_step_fused(codes.data(), trailing.data(), prefill_rows, logits), model);
#ifdef GGML_USE_VULKAN
        check(!direct_talker || (model.direct_talker_ && model.step_workspace_),
              "Vulkan Talker unexpectedly fell back");
        std::printf("talker_path=%s\n", model.step_workspace_ ? "workspace" : "scheduler");
#endif
        f.match("talker step", "talker", logits, f.read<float>("step_logits.f32", 3072));
#ifdef GGML_USE_VULKAN
        if (direct_talker) {
            // Compare both allocation paths around the 32-position boundary.
            // Re-prefill before the second pass so neither uses stale KV state.
            auto steps = [&] {
                std::vector<float> result;
                for (int position = prefill_rows + 1; position <= 33; ++position) {
                    require(model.forward_step_fused(codes.data(), pad.data(), position, logits), model);
                    if (position >= 31) result.insert(result.end(), logits.begin(), logits.end());
                }
                return result;
            };
            const auto direct = steps();
            check(model.direct_talker_, "Talker workspace fell back at the KV boundary");
            model.direct_talker_ = false;
            require(model.init_kv_cache(34), model);
            require(model.forward_prefill(prefill.data(), prefill_rows, 0, hidden, &logits), model);
            require(model.forward_step_fused(codes.data(), trailing.data(), prefill_rows, logits), model);
            check(!model.step_workspace_, "expected scheduler for reference pass");
            f.match("talker KV 31-33", "talker", direct, steps());
        }
#endif
    }
};

} // namespace qwen3_tts

int QWEN_REGRESSION_MAIN(int argc, std::filesystem::path::value_type ** argv) {
    return regression::run(argc, argv, qwen3_tts::TransformerRegression::test);
}
