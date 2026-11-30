
#include <charconv>
#include <iostream>
#include <string_view>
#include <system_error>

namespace dcl::security {

enum class RiskLevel {
    Low,
    Medium,
    High,
    Critical
};

RiskLevel evaluate(
    std::string_view event_type,
    long long recent_count
) noexcept {

    if (recent_count < 0) {
        return RiskLevel::Medium;
    }

    if (event_type == "honeypot_probe") {
        if (recent_count >= 20) return RiskLevel::Critical;
        if (recent_count >= 8)  return RiskLevel::High;
        if (recent_count >= 3)  return RiskLevel::Medium;
        return RiskLevel::Low;
    }

    if (event_type == "auth_failure") {
        if (recent_count >= 20) return RiskLevel::Critical;
        if (recent_count >= 10) return RiskLevel::High;
        if (recent_count >= 5)  return RiskLevel::Medium;
        return RiskLevel::Low;
    }

    if (event_type == "admin_access_denied") {
        if (recent_count >= 12) return RiskLevel::Critical;
        if (recent_count >= 5)  return RiskLevel::High;
        if (recent_count >= 2)  return RiskLevel::Medium;
        return RiskLevel::Low;
    }

    if (event_type == "rate_limit_triggered") {
        if (recent_count >= 25) return RiskLevel::Critical;
        if (recent_count >= 10) return RiskLevel::High;
        if (recent_count >= 3)  return RiskLevel::Medium;
        return RiskLevel::Low;
    }

    return RiskLevel::Medium;
}

const char* to_string(RiskLevel level) noexcept {
    switch (level) {
        case RiskLevel::Low:
            return "low";

        case RiskLevel::Medium:
            return "medium";

        case RiskLevel::High:
            return "high";

        case RiskLevel::Critical:
            return "critical";
    }

    return "medium";
}

} // namespace dcl::security

int main(int argc, char* argv[]) {

    if (argc != 3) {
        return 2;
    }

    const std::string_view event_type(argv[1]);
    const std::string_view count_text(argv[2]);

    long long count = 0;

    const auto result = std::from_chars(
        count_text.data(),
        count_text.data() + count_text.size(),
        count
    );

    if (
        result.ec != std::errc{} ||
        result.ptr != count_text.data() + count_text.size()
    ) {
        return 2;
    }

    const auto risk = dcl::security::evaluate(
        event_type,
        count
    );

    std::cout << dcl::security::to_string(risk) << '\n';

    return 0;
}
