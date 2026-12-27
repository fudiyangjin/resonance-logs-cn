#pragma once

#include <cmath>
#include <cstdio>
#include <stdexcept>
#include <string>
#include <vector>

namespace regression {

inline void check(bool ok, const std::string & message) {
    if (!ok) throw std::runtime_error(message);
}

// Bound both direction and amplitude. Cosine alone accepts arbitrary gain;
// comparing only the common prefix hides truncated decoder output.
inline void compare(const std::string & name, const std::vector<float> & actual,
                    const std::vector<float> & expected, double min_cos, double max_relative_rms) {
    check(!actual.empty() && actual.size() == expected.size(),
          name + " length " + std::to_string(actual.size()) + ", expected " + std::to_string(expected.size()));
    check(min_cos > 0 && min_cos <= 1 && max_relative_rms > 0 && max_relative_rms <= 1,
          name + " invalid tolerance");
    double aa = 0, bb = 0, ab = 0, error = 0;
    for (size_t i = 0; i < actual.size(); ++i) {
        const double a = actual[i], b = expected[i];
        aa += a * a;
        bb += b * b;
        ab += a * b;
        error += (a - b) * (a - b);
    }
    check(std::isfinite(aa) && std::isfinite(bb) && aa > 0 && bb > 0,
          name + " non-finite or zero signal");
    const double cosine = ab / std::sqrt(aa * bb);
    const double relative_rms = std::sqrt(error / bb);
    std::printf("%s n=%zu cosine=%.8f (>=%.8f) relative_rms=%.8f (<=%.8f)\n",
                name.c_str(), actual.size(), cosine, min_cos, relative_rms, max_relative_rms);
    check(cosine >= min_cos && relative_rms <= max_relative_rms, name + " outside tolerance");
}

} // namespace regression
