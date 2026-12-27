#ifndef QWEN3_TTS_SAMPLING_DEFAULTS_H
#define QWEN3_TTS_SAMPLING_DEFAULTS_H

// Shared by the host and tts_sample.comp. Keep the shader specialized for
// exactly this pair. Requests with other settings use the per-head sampler.
#define QWEN3_TTS_TEMPERATURE 0.9
#define QWEN3_TTS_TOP_K 50

#ifdef __cplusplus
namespace qwen3_tts {
inline constexpr float kDefaultTemperature = float(QWEN3_TTS_TEMPERATURE);
inline constexpr int kDefaultTopK = QWEN3_TTS_TOP_K;
static_assert(kDefaultTemperature > 0 && kDefaultTopK > 0 && kDefaultTopK <= 2048,
              "Invalid Predictor shader specialization");

inline constexpr bool is_default_sampling(float temperature, int top_k) {
    return temperature == kDefaultTemperature && top_k == kDefaultTopK;
}
} // namespace qwen3_tts

#undef QWEN3_TTS_TEMPERATURE
#undef QWEN3_TTS_TOP_K
#endif
#endif
