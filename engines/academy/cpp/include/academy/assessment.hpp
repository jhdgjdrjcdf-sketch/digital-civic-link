
#pragma once

#include <cstddef>

extern "C" {

double dcl_mastery_mean_score(
    const double* scores,
    std::size_t count
) noexcept;

int dcl_mastery_level(
    double score
) noexcept;

}
