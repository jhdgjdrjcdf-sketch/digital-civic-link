
#include "academy/assessment.hpp"

#include <cassert>
#include <cmath>

int main() {
    const double scores[] = {
        80.0,
        90.0,
        100.0
    };

    const double average =
        dcl_mastery_mean_score(scores, 3);

    assert(std::abs(average - 90.0) < 0.001);

    assert(dcl_mastery_level(90.0) == 3);
    assert(dcl_mastery_level(70.0) == 2);
    assert(dcl_mastery_level(55.0) == 1);
    assert(dcl_mastery_level(30.0) == 0);
    assert(dcl_mastery_level(120.0) == -1);

    return 0;
}
