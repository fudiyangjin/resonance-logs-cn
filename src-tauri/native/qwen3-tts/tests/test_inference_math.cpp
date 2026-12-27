#include "audio_tokenizer_decoder.h"
#include "test_require.h"
#include "inference_math.h"
#include "qwen3_tts.h"
#include "real_fft.h"
#include "tts_transformer.h"
#include "ggml-cpp.h"

#include <algorithm>
#include <cmath>
#include <vector>

using namespace qwen3_tts;

namespace qwen3_tts {
struct TransformerRegression {
    static bool accepts(gguf_context * gguf) {
        TTSTransformer model;
        return model.parse_config(gguf);
    }
};
}

int main() {
    // Independent release contract, even if both sampler implementations change.
    const tts_params defaults;
    REQUIRE(defaults.temperature == 0.9f && defaults.top_k == 50);
    REQUIRE(is_default_sampling(defaults.temperature, defaults.top_k));
    REQUIRE(!is_default_sampling(0.0f, defaults.top_k));
    REQUIRE(!is_default_sampling(std::nextafter(defaults.temperature, 1.0f), defaults.top_k));
    REQUIRE(!is_default_sampling(defaults.temperature, 0));
    REQUIRE(!is_default_sampling(defaults.temperature, defaults.top_k - 1));

    // The 0.6B release predates the explicit predictor width fields.
    gguf_context_ptr file(gguf_init_empty());
    gguf_set_val_str(file.get(), "general.architecture", "qwen3-tts");
    gguf_set_val_u32(file.get(), "qwen3-tts.embedding_length", 1024);
    REQUIRE(TransformerRegression::accepts(file.get()));
    gguf_set_val_u32(file.get(), "qwen3-tts.embedding_length", 2048);
    gguf_set_val_u32(file.get(), "qwen3-tts.feed_forward_length", 6144);
    gguf_set_val_u32(file.get(), "qwen3-tts.speaker_encoder.embedding_length", 2048);
    REQUIRE(!TransformerRegression::accepts(file.get()));
    gguf_set_val_u32(file.get(), "qwen3-tts.code_predictor.embedding_length", 1024);
    gguf_set_val_u32(file.get(), "qwen3-tts.code_predictor.feed_forward_length", 3072);
    REQUIRE(TransformerRegression::accepts(file.get()));
    gguf_set_val_u32(file.get(), "qwen3-tts.speaker_encoder.embedding_length", 1024);
    REQUIRE(!TransformerRegression::accepts(file.get()));
    gguf_set_val_u32(file.get(), "qwen3-tts.speaker_encoder.embedding_length", 2048);
    gguf_set_val_str(file.get(), "qwen3-tts.model_type", "custom_voice");
    REQUIRE(!TransformerRegression::accepts(file.get()));
    gguf_set_val_str(file.get(), "qwen3-tts.model_type", "base");
    gguf_set_val_str(file.get(), "qwen3-tts.embedding_length", "2048");
    REQUIRE(!TransformerRegression::accepts(file.get()));

    SpeakerFFT fft;
    std::array<float, 1024> input{};
    std::array<float, 513> bins{};
    fft.magnitudes(input.data(), bins.data());
    for (float bin : bins) REQUIRE(std::abs(bin - std::sqrt(1e-9f)) < 1e-9f);
    for (int i = 0; i < 1024; ++i) input[i] = float((i * 347 % 1733) - 800) / 1024;
    fft.magnitudes(input.data(), bins.data());
    for (int k = 0; k <= 512; ++k) {
        std::complex<double> expected{};
        for (int i = 0; i < 1024; ++i) {
            expected += double(input[i]) * std::polar(1.0, -2 * std::acos(-1.0) * k * i / 1024);
        }
        REQUIRE(std::abs(bins[k] - std::sqrt(std::norm(expected) + 1e-9)) < 0.0001);
    }
    std::mt19937 rng(42);
    std::vector<float> work;
    REQUIRE(sample_logits({0, 1, 5, 5}, 0, 50, work, rng) == 2);
    REQUIRE(sample_logits({0, 1, 5, 2}, 1, 1, work, rng) == 2);
    sample_logits({0, 1, 5, 5}, 1, 1, work, rng);
    REQUIRE(work == std::vector<float>({0, 0, 1, 1}));
    // An inclusive top-50 may have more than 50 candidates.
    std::vector<float> tied(2048, -3.0f);
    std::fill_n(tied.begin(), 48, 1.8f);
    std::fill_n(tied.begin() + 48, 4, 0.9f);
    std::mt19937 replay = rng;
    const auto id = sample_logits(tied, 0.9f, 50, work, rng);
    REQUIRE(id >= 0 && id < 52);
    REQUIRE(work[47] == 1.0f && std::abs(work[51] - std::exp(-1.0f)) < 1e-6f);
    REQUIRE(work[52] == 0.0f && work.back() == 0.0f);
    REQUIRE(id == sample_logits(tied, 0.9f, 50, work, replay));
    REQUIRE(rng == replay);
    REQUIRE(sample_logits(tied, 0.0f, 50, work, rng) == 0 && rng == replay);
    for (int generated = 0; generated < 3; ++generated) {
        std::vector<float> scores(3072, 1.0f);
        suppress_special_tokens(scores, 2150, generated);
        REQUIRE(scores[2047] == 1.0f && scores[2048] == -INFINITY && scores.back() == -INFINITY);
        REQUIRE(scores[2150] == (generated < 2 ? -INFINITY : 1.0f));
    }
    const auto mask = window_mask(73);
    for (int q = 0; q < 73; ++q) {
        for (int k = 0; k < 73; ++k) {
            const float score = mask[q * 73 + k];
            REQUIRE((k <= q && q - k < 72) ? score == 0.0f : score == -INFINITY);
        }
    }
    for (int total : {1, 2, 72, 73, 300, 301, 600, 601}) {
        int next = 0;
        for (int start = 0; start < total; start += kChunkFrames) {
            const auto chunk = decode_chunk_at(start, total);
            REQUIRE(chunk.offset + chunk.discard == next);
            REQUIRE(chunk.discard == (start ? 25 : 0));
            REQUIRE(chunk.frames > chunk.discard && chunk.frames <= 325);
            next += chunk.frames - chunk.discard;
        }
        REQUIRE(next == total);
    }
    for (int frame : {0, 1, 2}) {
        std::vector<float> logits(3072, 1.0f);
        suppress_special_tokens(logits, 2150, frame);
        REQUIRE(logits[2047] == 1 && logits[2048] == -INFINITY);
        REQUIRE(logits[2150] == (frame >= 2 ? 1.0f : -INFINITY));
    }
    AudioTokenizerDecoder decoder;
    std::vector<float> samples;
    REQUIRE(!decoder.decode(nullptr, 0, samples));
    return 0;
}
