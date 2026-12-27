#include "regression_checks.h"
#include "test_require.h"
#include <limits>

static bool rejected(const std::vector<float> & actual, const std::vector<float> & expected) {
    try {
        regression::compare("negative control", actual, expected, 0.99, 0.02);
        return false;
    } catch (const std::runtime_error &) {
        return true;
    }
}

int main() {
    regression::compare("positive control", {1, 2}, {1, 2}, 0.99, 0.02);
    REQUIRE(rejected({}, {}));
    REQUIRE(rejected({1}, {1, 2}));
    REQUIRE(rejected({1, 2}, {1}));
    REQUIRE(rejected({1, 2}, {2, 1}));
    REQUIRE(rejected({1, 2}, {2, 4}));
    REQUIRE(rejected({0}, {0}));
    REQUIRE(rejected({std::numeric_limits<float>::quiet_NaN()}, {1}));
    REQUIRE(rejected({1}, {std::numeric_limits<float>::infinity()}));
    REQUIRE(rejected(std::vector<float>(18645, 1), std::vector<float>(19200, 1)));
    return 0;
}
