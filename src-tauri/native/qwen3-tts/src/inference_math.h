#pragma once

#include <algorithm>
#include <cstdint>
#include <limits>
#include <vector>
#include <cmath>
#include <functional>
#include <random>

namespace qwen3_tts {

// Qwen3-TTS-Tokenizer-12Hz, 24 kHz, 12.5 frames per second.
constexpr int kSamplesPerFrame = 1920;
constexpr int kAttentionWindow = 72;
constexpr int kChunkFrames = 300;
constexpr int kLeftContext = 25;

struct DecodeChunk {
    int offset;
    int frames;
    int discard;
};

inline DecodeChunk decode_chunk_at(int start, int total) {
    const int context = std::min(start, kLeftContext);
    return {start - context, std::min(total - start, kChunkFrames) + context, context};
}

// GGML stores the key dimension contiguously.
inline std::vector<float> window_mask(int frames) {
    std::vector<float> mask(frames * frames, -std::numeric_limits<float>::infinity());
    for (int query = 0; query < frames; ++query) {
        auto row = mask.begin() + query * frames;
        std::fill(row + std::max(0, query + 1 - kAttentionWindow), row + query + 1, 0.0f);
    }
    return mask;
}

inline void suppress_special_tokens(std::vector<float> & logits, int eos, int generated) {
    const float end_score = logits[eos];
    std::fill(logits.end() - 1024, logits.end(), -std::numeric_limits<float>::infinity());
    // The reference generator sets min_new_tokens=2 for codebook zero.
    if (generated >= 2) logits[eos] = end_score;
}

// Reuse the workspace between all 16 heads. Inclusive top-k keeps ties
// at the cutoff, matching the reference logits processor.
inline int32_t sample_logits(const std::vector<float> & logits, float temperature,
                             int32_t top_k, std::vector<float> & work, std::mt19937 & rng) {
    const auto best = std::max_element(logits.begin(), logits.end());
    if (temperature <= 0.0f) return int32_t(best - logits.begin());

    float cutoff = -std::numeric_limits<float>::infinity();
    work.resize(logits.size());
    if (top_k > 0 && size_t(top_k) < logits.size()) {
        std::copy(logits.begin(), logits.end(), work.begin());
        auto kth = work.begin() + top_k - 1;
        std::nth_element(work.begin(), kth, work.end(), std::greater<float>());
        cutoff = *kth;
    }
    const float max_score = *best / temperature;
    for (size_t i = 0; i < logits.size(); ++i) {
        work[i] = logits[i] < cutoff ? 0.0f : std::exp(logits[i] / temperature - max_score);
    }
    // discrete_distribution performs its own normalization.
    return std::discrete_distribution<int32_t>(work.begin(), work.end())(rng);
}

} // namespace qwen3_tts
