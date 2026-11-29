
#include "academy/assessment.hpp"

#include <cmath>
#include <cstddef>

extern "C" {

double dcl_mastery_mean_score(
    const double* scores,
    std::size_t count
) noexcept {
    if (scores == nullptr || count == 0) {
        return 0.0;
    }

    double total = 0.0;
    std::size_t valid_count = 0;

    for (std::size_t i = 0; i < count; ++i) {
        const double score = scores[i];

        if (!std::isfinite(score)) {
            continue;
        }

        if (score < 0.0 || score > 100.0) {
            continue;
        }

        total += score;
        ++valid_count;
    }

    if (valid_count == 0) {
        return 0.0;
    }

    return total / static_cast<double>(valid_count);
}

int dcl_mastery_level(double score) noexcept {
    if (!std::isfinite(score) || score < 0.0 || score > 100.0) {
        return -1;
    }

    if (score >= 80.0) return 3;
    if (score >= 65.0) return 2;
    if (score >= 50.0) return 1;

    return 0;
}

}
