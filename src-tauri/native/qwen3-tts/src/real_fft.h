#pragma once

#include <array>
#include <cmath>
#include <complex>

namespace qwen3_tts {

// Pack even and odd samples into a half-size radix-2 complex FFT.
// The speaker encoder always uses 1024 real samples and 513 output bins.
class SpeakerFFT {
public:
    static constexpr int size = 1024;
    static constexpr int half = size / 2;

    SpeakerFFT() {
        for (int i = 0; i <= half; ++i) {
            const double angle = -6.283185307179586 * i / size;
            roots_[i] = {float(std::cos(angle)), float(std::sin(angle))};
        }
        for (int i = 1; i < half; ++i) {
            reversed_[i] = (reversed_[i / 2] >> 1) | ((i & 1) * (half / 2));
        }
    }

    void magnitudes(const float * frame, float * bins) {
        for (int i = 0; i < half; ++i) {
            data_[reversed_[i]] = {frame[2 * i], frame[2 * i + 1]};
        }
        for (int width = 2; width <= half; width *= 2) {
            const int step = size / width;
            for (int i = 0; i < half; i += width) {
                for (int j = 0; j < width / 2; ++j) {
                    const auto even = data_[i + j];
                    const auto odd = roots_[j * step] * data_[i + j + width / 2];
                    data_[i + j] = even + odd;
                    data_[i + j + width / 2] = even - odd;
                }
            }
        }
        for (int k = 0; k <= half; ++k) {
            const auto a = data_[k % half];
            const auto b = std::conj(data_[(half - k) % half]);
            const auto odd = (a - b) * std::complex<float>(0, -0.5f);
            const auto spectrum = (a + b) * 0.5f + roots_[k] * odd;
            bins[k] = std::sqrt(std::norm(spectrum) + 1e-9f);
        }
    }

private:
    std::array<std::complex<float>, half + 1> roots_;
    std::array<std::complex<float>, half> data_;
    std::array<int, half> reversed_{};
};

} // namespace qwen3_tts
